
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied, ValidationError

from notifications.events import (
    notify_project_member_added,
    notify_project_role_changed,
)
from projects.access import (
    get_project_membership_or_404,
    get_workspace_project_membership_or_404,
)
from projects.models import (
    AIIdentity,
    Project,
    ProjectAIMembership,
    ProjectMembership,
)
from workspaces.models import Workspace, WorkspaceMembership


def has_other_project_manager(*, project, excluded_membership_id):
    eligible_user_ids = WorkspaceMembership.objects.filter(
        workspace_id=project.workspace_id,
    ).values("user_id")

    return (
        ProjectMembership.objects.filter(
            project=project,
            role=ProjectMembership.Role.MANAGER,
            user_id__in=eligible_user_ids,
        )
        .exclude(pk=excluded_membership_id)
        .exists()
    )


@transaction.atomic
def create_project(*, workspace, created_by, name, description=""):
    # Serialize project creation against workspace membership changes.
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        pk=workspace.pk,
    )

    if not WorkspaceMembership.objects.filter(
        workspace=workspace,
        user=created_by,
        role__in=[
            WorkspaceMembership.Role.OWNER,
            WorkspaceMembership.Role.ADMIN,
        ],
    ).exists():
        raise PermissionDenied(
            "Only workspace owners and admins can create projects."
        )

    name = name.strip()

    if not name:
        raise ValidationError({
            "name": "Project name cannot be empty."
        })

    if len(name) > 150:
        raise ValidationError({
            "name": "Project name cannot exceed 150 characters."
        })

    if len(description) > 5000:
        raise ValidationError({
            "description": "Description cannot exceed 5000 characters."
        })

    if Project.objects.filter(
        workspace=workspace,
        name__iexact=name,
    ).exists():
        raise ValidationError({
            "name": "A project with this name already exists."
        })

    project = Project.objects.create(
        workspace=workspace,
        name=name,
        description=description,
        created_by=created_by,
    )

    ProjectMembership.objects.create(
        project=project,
        user=created_by,
        role=ProjectMembership.Role.MANAGER,
    )

    return project


def update_project(*, workspace_slug, project_id, actor, changes):
    manager = {ProjectMembership.Role.MANAGER}
    duplicate = {
        "name": "A project with this name already exists."
    }

    try:
        with transaction.atomic():
            workspace = get_object_or_404(
                Workspace.objects.select_for_update(),
                slug=workspace_slug,
            )

            get_workspace_project_membership_or_404(
                workspace_slug=workspace_slug,
                project_id=project_id,
                user=actor,
                roles=manager,
            )

            project = get_object_or_404(
                Project.objects.select_for_update(),
                pk=project_id,
                workspace=workspace,
            )

            # Revalidate access after acquiring the project lock.
            get_workspace_project_membership_or_404(
                workspace_slug=workspace_slug,
                project_id=project_id,
                user=actor,
                roles=manager,
            )

            if "name" in changes and Project.objects.filter(
                workspace=workspace,
                name__iexact=changes["name"],
            ).exclude(pk=project.pk).exists():
                raise ValidationError(duplicate)

            for field in ("name", "description", "avatar"):
                if field in changes:
                    setattr(project, field, changes[field])

            project.save()
            return project

    except IntegrityError as error:
        constraint_name = getattr(
            getattr(error.__cause__, "diag", None),
            "constraint_name",
            None,
        )

        if constraint_name != "unique_project_name_per_workspace":
            raise

        raise ValidationError(duplicate) from error


@transaction.atomic
def add_project_member(
    *,
    project,
    actor,
    user,
    role=ProjectMembership.Role.MEMBER,
):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        pk=project.workspace_id,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project.pk,
        workspace=workspace,
    )

    get_project_membership_or_404(
        project_id=project.pk,
        user=actor,
        roles={ProjectMembership.Role.MANAGER},
    )

    if not WorkspaceMembership.objects.filter(
        workspace=workspace,
        user=user,
    ).exists():
        raise ValidationError({
            "user": "User must belong to the project's workspace."
        })

    if role not in ProjectMembership.Role.values:
        raise ValidationError({
            "role": "Invalid project role."
        })

    if role == ProjectMembership.Role.MANAGER:
        if not WorkspaceMembership.objects.filter(
            workspace=workspace,
            user=actor,
            role__in=[
                WorkspaceMembership.Role.OWNER,
                WorkspaceMembership.Role.ADMIN,
            ],
        ).exists():
            raise PermissionDenied(
                "Only workspace owners and admins can assign managers."
            )

    if ProjectMembership.objects.filter(
        project=project,
        user=user,
    ).exists():
        raise ValidationError({
            "user": "User is already a project member."
        })

    membership = ProjectMembership.objects.create(
        project=project,
        user=user,
        role=role,
    )

    notify_project_member_added(
        membership=membership,
        actor=actor,
    )

    return membership


@transaction.atomic
def change_project_member_role(
    *,
    project,
    actor,
    membership_id,
    role,
):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        pk=project.workspace_id,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project.pk,
        workspace=workspace,
    )

    if not WorkspaceMembership.objects.filter(
        workspace=workspace,
        user=actor,
        role__in=[
            WorkspaceMembership.Role.OWNER,
            WorkspaceMembership.Role.ADMIN,
        ],
    ).exists():
        raise PermissionDenied(
            "Only workspace owners and admins can change project roles."
        )

    if role not in ProjectMembership.Role.values:
        raise ValidationError({
            "role": "Invalid project role."
        })

    membership = get_object_or_404(
        ProjectMembership.objects.select_for_update(),
        pk=membership_id,
        project=project,
    )

    if membership.role == role:
        return membership

    if (
        membership.role == ProjectMembership.Role.MANAGER
        and role == ProjectMembership.Role.MEMBER
        and not has_other_project_manager(
            project=project,
            excluded_membership_id=membership.pk,
        )
    ):
        raise ValidationError({
            "role": "A project must have at least one manager."
        })

    old_role = membership.role

    membership.role = role
    membership.save(update_fields=["role"])

    notify_project_role_changed(
        membership=membership,
        actor=actor,
        old_role=old_role,
    )

    return membership


@transaction.atomic
def remove_project_member(
    *,
    project,
    actor,
    membership_id,
):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        pk=project.workspace_id,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project.pk,
        workspace=workspace,
    )

    get_project_membership_or_404(
        project_id=project.pk,
        user=actor,
        roles={ProjectMembership.Role.MANAGER},
    )

    membership = get_object_or_404(
        ProjectMembership.objects.select_for_update(),
        pk=membership_id,
        project=project,
    )

    privileged = WorkspaceMembership.objects.filter(
        workspace=workspace,
        user=actor,
        role__in=[
            WorkspaceMembership.Role.OWNER,
            WorkspaceMembership.Role.ADMIN,
        ],
    ).exists()

    if (
        membership.role == ProjectMembership.Role.MANAGER
        and not privileged
    ):
        raise PermissionDenied(
            "Managers cannot remove other project managers. "
            "Workspace owners and admins must manage manager roles."
        )

    if (
        membership.role == ProjectMembership.Role.MANAGER
        and not has_other_project_manager(
            project=project,
            excluded_membership_id=membership.pk,
        )
    ):
        raise ValidationError({
            "detail": (
                "Assign another manager before removing "
                "this project manager."
            )
        })

    membership.delete()


@transaction.atomic
def delete_project(*, project, actor):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        pk=project.workspace_id,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project.pk,
        workspace=workspace,
    )

    workspace_permission = WorkspaceMembership.objects.filter(
        workspace=workspace,
        user=actor,
        role__in=[
            WorkspaceMembership.Role.OWNER,
            WorkspaceMembership.Role.ADMIN,
        ],
    ).exists()

    if not workspace_permission:
        raise PermissionDenied(
            "Only workspace owners and admins can delete projects."
        )

    project.delete()


@transaction.atomic
def leave_project(*, project, actor):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        pk=project.workspace_id,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project.pk,
        workspace=workspace,
    )

    membership = get_object_or_404(
        ProjectMembership.objects.select_for_update(),
        project=project,
        user=actor,
        project__workspace__memberships__user=actor,
    )

    if membership.role == ProjectMembership.Role.MANAGER:
        if not has_other_project_manager(
            project=project,
            excluded_membership_id=membership.pk,
        ):
            raise ValidationError({
                "detail": "A project must have at least one manager."
            })

    membership.delete()


# ---------------------------------------------------------------------
# AI Identity Services
# ---------------------------------------------------------------------


@transaction.atomic
def create_ai_identity(
    *,
    workspace_slug,
    actor,
    name,
    description="",
):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        slug=workspace_slug,
    )

    actor_membership = get_object_or_404(
        WorkspaceMembership.objects.select_for_update(),
        workspace=workspace,
        user=actor,
    )

    if actor_membership.role not in {
        WorkspaceMembership.Role.OWNER,
        WorkspaceMembership.Role.ADMIN,
    }:
        raise PermissionDenied(
            "Only workspace owners and admins can create AI identities."
        )

    name = name.strip()

    if not name:
        raise ValidationError({
            "name": "Name cannot be empty."
        })

    if len(name) > 150:
        raise ValidationError({
            "name": "Name cannot exceed 150 characters."
        })

    if len(description) > 5000:
        raise ValidationError({
            "description": "Description cannot exceed 5000 characters."
        })

    return AIIdentity.objects.create(
        workspace=workspace,
        name=name,
        description=description,
        created_by=actor,
    )


@transaction.atomic
def add_project_ai_member(
    *,
    workspace_slug,
    project_id,
    actor,
    ai_identity_id,
):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        slug=workspace_slug,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project_id,
        workspace=workspace,
    )

    # Revalidate project access inside the transaction.
    get_workspace_project_membership_or_404(
        workspace_slug=workspace_slug,
        project_id=project.pk,
        user=actor,
        roles={ProjectMembership.Role.MANAGER},
    )

    identity = get_object_or_404(
        AIIdentity.objects.select_for_update(),
        pk=ai_identity_id,
        workspace=workspace,
    )

    if ProjectAIMembership.objects.filter(
        project=project,
        ai_identity=identity,
    ).exists():
        raise ValidationError({
            "ai_identity_id": (
                "This AI identity is already assigned to the project."
            )
        })

    try:
        with transaction.atomic():
            return ProjectAIMembership.objects.create(
                project=project,
                ai_identity=identity,
            )

    except IntegrityError as error:
        constraint_name = getattr(
            getattr(error.__cause__, "diag", None),
            "constraint_name",
            None,
        )

        if constraint_name != "unique_project_ai_membership":
            raise

        raise ValidationError({
            "ai_identity_id": (
                "This AI identity is already assigned to the project."
            )
        }) from error


@transaction.atomic
def remove_project_ai_member(
    *,
    workspace_slug,
    project_id,
    actor,
    membership_id,
):
    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        slug=workspace_slug,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project_id,
        workspace=workspace,
    )

    # Revalidate project access inside the transaction.
    get_workspace_project_membership_or_404(
        workspace_slug=workspace_slug,
        project_id=project.pk,
        user=actor,
        roles={ProjectMembership.Role.MANAGER},
    )

    membership = get_object_or_404(
        ProjectAIMembership.objects.select_for_update(),
        pk=membership_id,
        project=project,
    )

    membership.delete()
