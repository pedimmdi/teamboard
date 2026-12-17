import uuid
from pathlib import Path

from django.conf import settings
from django.db import models

from django.db.models.functions import Lower

from accounts.avatar_cleanup import AvatarCleanupMixin
from accounts.validators import validate_avatar


def projects_avatar_path(instance, filename):
    return f"projects/{instance.pk}/{uuid.uuid4().hex}{Path(filename).suffix.lower()}"


class Project(AvatarCleanupMixin, models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    workspace = models.ForeignKey(
        "workspaces.Workspace",
        on_delete=models.CASCADE,
        related_name="projects",
    )
    name = models.CharField(max_length=150)
    avatar = models.ImageField(
        upload_to=projects_avatar_path, blank=True, null=True, validators=[validate_avatar],
    )
    description = models.TextField(blank=True, max_length=5000)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_projects",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                "workspace",
                name="unique_project_name_per_workspace",
            ),
        ]
        indexes = [
            models.Index(
                fields=["workspace", "created_at"],
                name="project_ws_created_idx",
            ),
        ]

    def __str__(self):
        return self.name


class ProjectMembership(models.Model):
    class Role(models.TextChoices):
        MANAGER = "manager", "Manager"
        MEMBER = "member", "Member"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="project_memberships",
    )
    role = models.CharField(
        max_length=10,
        choices=Role.choices,
        default=Role.MEMBER,
    )
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["joined_at"]
        constraints = [
            models.CheckConstraint(condition=models.Q(role__in=["manager", "member"]), name="valid_project_membership_role"),
            models.UniqueConstraint(
                fields=["project", "user"],
                name="unique_project_membership",
            ),
        ]
        indexes = [
            models.Index(
                fields=["user", "role"],
                name="project_user_role_idx",
            ),
        ]

    def __str__(self):
        return (
            f"{self.user.email} - "
            f"{self.project.name} ({self.role})"
        )


class AIIdentity(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    workspace = models.ForeignKey(
        "workspaces.Workspace",
        on_delete=models.CASCADE,
        related_name="ai_identities",
    )
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True, max_length=5000)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_ai_identities",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["workspace", "created_at"],
                name="ai_identity_ws_created_idx",
            ),
        ]

    def __str__(self):
        return f"{self.name} (AI)"


class ProjectAIMembership(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name="ai_memberships",
    )
    ai_identity = models.ForeignKey(
        AIIdentity,
        on_delete=models.CASCADE,
        related_name="project_memberships",
    )
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["joined_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["project", "ai_identity"],
                name="unique_project_ai_membership",
            ),
        ]

    def __str__(self):
        return f"{self.ai_identity.name} - {self.project.name}"
