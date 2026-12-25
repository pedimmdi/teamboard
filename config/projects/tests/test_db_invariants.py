import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.contrib.auth import get_user_model
from django.db import IntegrityError, connections, transaction
from django.test import TransactionTestCase

from rest_framework.exceptions import ValidationError

from projects.models import (
    AIIdentity,
    Project,
    ProjectAIMembership,
    ProjectMembership,
)
from projects.services import add_project_ai_member
from workspaces.models import Workspace, WorkspaceMembership

User = get_user_model()


class ProjectDatabaseInvariantTests(TransactionTestCase):
    def test_direct_orm_delete_of_last_manager_is_blocked(self):
        user = User.objects.create_user(
            email="db-manager@example.com",
            password="StrongTestPassword123!",
        )

        workspace = Workspace.objects.create(
            name="Database Safety Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=user,
            role=WorkspaceMembership.Role.OWNER,
        )

        with transaction.atomic():
            project = Project.objects.create(
                workspace=workspace,
                name="Protected Project",
                created_by=user,
            )

            membership = ProjectMembership.objects.create(
                project=project,
                user=user,
                role=ProjectMembership.Role.MANAGER,
            )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectMembership.objects.filter(
                    pk=membership.pk,
                ).delete()

        self.assertTrue(
            ProjectMembership.objects.filter(
                pk=membership.pk,
                role=ProjectMembership.Role.MANAGER,
            ).exists()
        )

    def test_cannot_move_project_to_another_workspace(self):
        owner = User.objects.create_user(
            email="project-transfer-owner@example.com",
            password="StrongTestPassword123!",
        )

        first_workspace = Workspace.objects.create(
            name="First Workspace",
        )
        second_workspace = Workspace.objects.create(
            name="Second Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=first_workspace,
            user=owner,
            role=WorkspaceMembership.Role.OWNER,
        )

        with transaction.atomic():
            project = Project.objects.create(
                workspace=first_workspace,
                name="Protected Project",
                created_by=owner,
            )
            ProjectMembership.objects.create(
                project=project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Project.objects.filter(pk=project.pk).update(
                    workspace=second_workspace,
                )

        project.refresh_from_db()
        self.assertEqual(project.workspace_id, first_workspace.pk)

    def test_cannot_move_membership_to_another_project(self):
        owner = User.objects.create_user(
            email="membership-transfer-owner@example.com",
            password="StrongTestPassword123!",
        )

        workspace = Workspace.objects.create(
            name="Membership Safety Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=owner,
            role=WorkspaceMembership.Role.OWNER,
        )

        with transaction.atomic():
            first_project = Project.objects.create(
                workspace=workspace,
                name="First Project",
                created_by=owner,
            )
            first_membership = ProjectMembership.objects.create(
                project=first_project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

            second_project = Project.objects.create(
                workspace=workspace,
                name="Second Project",
                created_by=owner,
            )
            ProjectMembership.objects.create(
                project=second_project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectMembership.objects.filter(
                    pk=first_membership.pk,
                ).update(project=second_project)

        first_membership.refresh_from_db()
        self.assertEqual(
            first_membership.project_id,
            first_project.pk,
        )

    def test_concurrent_manager_deletions_preserve_one_manager(self):
        first_user = User.objects.create_user(
            email="concurrent-first@example.com",
            password="StrongTestPassword123!",
        )
        second_user = User.objects.create_user(
            email="concurrent-second@example.com",
            password="StrongTestPassword123!",
        )

        workspace = Workspace.objects.create(
            name="Concurrent Safety Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=first_user,
            role=WorkspaceMembership.Role.OWNER,
        )
        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=second_user,
            role=WorkspaceMembership.Role.MEMBER,
        )

        with transaction.atomic():
            project = Project.objects.create(
                workspace=workspace,
                name="Concurrent Project",
                created_by=first_user,
            )

            first_membership = ProjectMembership.objects.create(
                project=project,
                user=first_user,
                role=ProjectMembership.Role.MANAGER,
            )
            second_membership = ProjectMembership.objects.create(
                project=project,
                user=second_user,
                role=ProjectMembership.Role.MANAGER,
            )

        barrier = Barrier(2)

        def delete_manager(membership_id):
            connections.close_all()

            try:
                barrier.wait(timeout=10)
                with transaction.atomic():
                    ProjectMembership.objects.filter(
                        pk=membership_id,
                    ).delete()

                return "deleted"

            except IntegrityError:
                return "blocked"

            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as executor:
            first_future = executor.submit(
                delete_manager,
                first_membership.pk,
            )
            second_future = executor.submit(
                delete_manager,
                second_membership.pk,
            )

            results = [
                first_future.result(timeout=30),
                second_future.result(timeout=30),
            ]

        remaining_managers = ProjectMembership.objects.filter(
            project=project,
            role=ProjectMembership.Role.MANAGER,
        ).count()

        self.assertEqual(remaining_managers, 1)
        self.assertCountEqual(results, ["deleted", "blocked"])

    def test_direct_orm_demotion_of_last_manager_is_blocked(self):
        owner = User.objects.create_user(
            email="demotion-owner@example.com",
            password="StrongTestPassword123!",
        )

        workspace = Workspace.objects.create(
            name="Demotion Safety Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=owner,
            role=WorkspaceMembership.Role.OWNER,
        )

        with transaction.atomic():
            project = Project.objects.create(
                workspace=workspace,
                name="Demotion Protected Project",
                created_by=owner,
            )
            membership = ProjectMembership.objects.create(
                project=project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectMembership.objects.filter(
                    pk=membership.pk,
                ).update(
                    role=ProjectMembership.Role.MEMBER,
                )

        membership.refresh_from_db()
        self.assertEqual(
            membership.role,
            ProjectMembership.Role.MANAGER,
        )

    def test_removing_last_manager_from_workspace_is_blocked(self):
        from django.db.models.deletion import ProtectedError

        owner = User.objects.create_user(
            email="workspace-safety-owner@example.com",
            password="StrongTestPassword123!",
        )

        workspace = Workspace.objects.create(
            name="Workspace Membership Safety",
        )

        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=owner,
            role=WorkspaceMembership.Role.OWNER,
        )

        with transaction.atomic():
            project = Project.objects.create(
                workspace=workspace,
                name="Workspace Protected Project",
                created_by=owner,
            )
            ProjectMembership.objects.create(
                project=project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

        with self.assertRaises(ProtectedError):
            with transaction.atomic():
                WorkspaceMembership.objects.filter(
                    workspace=workspace,
                    user=owner,
                ).delete()

        self.assertTrue(
            WorkspaceMembership.objects.filter(
                workspace=workspace,
                user=owner,
            ).exists()
        )
        self.assertTrue(
            ProjectMembership.objects.filter(
                project=project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            ).exists()
        )

    def test_cannot_transfer_membership_to_another_user(self):
        owner = User.objects.create_user(
            email="immutable-owner@example.com",
            password="StrongTestPassword123!",
        )
        other_user = User.objects.create_user(
            email="immutable-other@example.com",
            password="StrongTestPassword123!",
        )

        workspace = Workspace.objects.create(
            name="Immutable Membership Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=owner,
            role=WorkspaceMembership.Role.OWNER,
        )
        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=other_user,
            role=WorkspaceMembership.Role.MEMBER,
        )

        with transaction.atomic():
            project = Project.objects.create(
                workspace=workspace,
                name="Immutable Membership Project",
                created_by=owner,
            )
            membership = ProjectMembership.objects.create(
                project=project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectMembership.objects.filter(
                    pk=membership.pk,
                ).update(user=other_user)

        membership.refresh_from_db()
        self.assertEqual(membership.user_id, owner.pk)

    def test_manager_can_leave_workspace_after_replacement(self):
        first_user = User.objects.create_user(
            email="replacement-first@example.com",
            password="StrongTestPassword123!",
        )
        second_user = User.objects.create_user(
            email="replacement-second@example.com",
            password="StrongTestPassword123!",
        )

        workspace = Workspace.objects.create(
            name="Replacement Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=first_user,
            role=WorkspaceMembership.Role.OWNER,
        )
        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=second_user,
            role=WorkspaceMembership.Role.ADMIN,
        )

        with transaction.atomic():
            project = Project.objects.create(
                workspace=workspace,
                name="Replacement Project",
                created_by=first_user,
            )
            ProjectMembership.objects.create(
                project=project,
                user=first_user,
                role=ProjectMembership.Role.MANAGER,
            )
            ProjectMembership.objects.create(
                project=project,
                user=second_user,
                role=ProjectMembership.Role.MANAGER,
            )

        with transaction.atomic():
            WorkspaceMembership.objects.filter(
                workspace=workspace,
                user=second_user,
            ).delete()

        self.assertFalse(
            WorkspaceMembership.objects.filter(
                workspace=workspace,
                user=second_user,
            ).exists()
        )
        self.assertFalse(
            ProjectMembership.objects.filter(
                project=project,
                user=second_user,
            ).exists()
        )
        self.assertEqual(
            ProjectMembership.objects.filter(
                project=project,
                role=ProjectMembership.Role.MANAGER,
            ).count(),
            1,
        )

    def create_ai_relationship_fixture(self):
        owner = User.objects.create_user(
            email=f"ai-invariant-{uuid.uuid4().hex}@example.com",
            password="StrongTestPassword123!",
        )
        foreign_owner = User.objects.create_user(
            email=f"ai-foreign-owner-{uuid.uuid4().hex}@example.com",
            password="StrongTestPassword123!",
        )
        first_workspace = Workspace.objects.create(name="AI First Workspace")
        second_workspace = Workspace.objects.create(name="AI Second Workspace")

        WorkspaceMembership.objects.create(
            workspace=first_workspace,
            user=owner,
            role=WorkspaceMembership.Role.OWNER,
        )
        WorkspaceMembership.objects.create(
            workspace=second_workspace,
            user=foreign_owner,
            role=WorkspaceMembership.Role.OWNER,
        )

        with transaction.atomic():
            first_project = Project.objects.create(
                workspace=first_workspace,
                name="AI First Project",
                created_by=owner,
            )
            ProjectMembership.objects.create(
                project=first_project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

            second_project = Project.objects.create(
                workspace=first_workspace,
                name="AI Second Project",
                created_by=owner,
            )
            ProjectMembership.objects.create(
                project=second_project,
                user=owner,
                role=ProjectMembership.Role.MANAGER,
            )

            foreign_project = Project.objects.create(
                workspace=second_workspace,
                name="AI Foreign Project",
                created_by=foreign_owner,
            )
            ProjectMembership.objects.create(
                project=foreign_project,
                user=foreign_owner,
                role=ProjectMembership.Role.MANAGER,
            )

        first_identity = AIIdentity.objects.create(
            workspace=first_workspace,
            name="First AI",
            created_by=owner,
        )
        second_identity = AIIdentity.objects.create(
            workspace=first_workspace,
            name="Second AI",
            created_by=owner,
        )
        foreign_identity = AIIdentity.objects.create(
            workspace=second_workspace,
            name="Foreign AI",
            created_by=foreign_owner,
        )

        membership = ProjectAIMembership.objects.create(
            project=first_project,
            ai_identity=first_identity,
        )

        return {
            "first_workspace": first_workspace,
            "second_workspace": second_workspace,
            "first_project": first_project,
            "second_project": second_project,
            "foreign_project": foreign_project,
            "first_identity": first_identity,
            "second_identity": second_identity,
            "foreign_identity": foreign_identity,
            "membership": membership,
        }

    def test_concurrent_ai_membership_creation_creates_only_one_membership(self):
        data = self.create_ai_relationship_fixture()

        barrier = Barrier(2)

        owner_id = data["membership"].project.created_by_id
        project_id = data["first_project"].pk
        workspace_slug = data["first_workspace"].slug
        identity_id = data["second_identity"].pk

        def add_membership():
            connections.close_all()
            try:
                actor = User.objects.get(pk=owner_id)
                barrier.wait(timeout=10)

                try:
                    add_project_ai_member(
                        workspace_slug=workspace_slug,
                        project_id=project_id,
                        actor=actor,
                        ai_identity_id=identity_id,
                    )
                    return "created"
                except ValidationError:
                    return "rejected"
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(executor.map(
                lambda _: add_membership(),
                range(2),
            ))

        self.assertCountEqual(results, ["created", "rejected"])

        self.assertEqual(
            ProjectAIMembership.objects.filter(
                project_id=project_id,
                ai_identity_id=identity_id,
            ).count(),
            1,
        )

    def test_cannot_move_ai_identity_to_another_workspace(self):
        data = self.create_ai_relationship_fixture()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                AIIdentity.objects.filter(
                    pk=data["first_identity"].pk,
                ).update(workspace=data["second_workspace"])

        data["first_identity"].refresh_from_db()
        self.assertEqual(
            data["first_identity"].workspace_id,
            data["first_workspace"].pk,
        )

    def test_cannot_move_ai_membership_to_another_project(self):
        data = self.create_ai_relationship_fixture()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectAIMembership.objects.filter(
                    pk=data["membership"].pk,
                ).update(project=data["second_project"])

        data["membership"].refresh_from_db()
        self.assertEqual(
            data["membership"].project_id,
            data["first_project"].pk,
        )

    def test_cannot_change_ai_identity_of_existing_membership(self):
        data = self.create_ai_relationship_fixture()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectAIMembership.objects.filter(
                    pk=data["membership"].pk,
                ).update(ai_identity=data["second_identity"])

        data["membership"].refresh_from_db()
        self.assertEqual(
            data["membership"].ai_identity_id,
            data["first_identity"].pk,
        )

    def test_database_rejects_ai_membership_across_workspaces(self):
        data = self.create_ai_relationship_fixture()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectAIMembership.objects.create(
                    project=data["first_project"],
                    ai_identity=data["foreign_identity"],
                )

        self.assertFalse(
            ProjectAIMembership.objects.filter(
                project=data["first_project"],
                ai_identity=data["foreign_identity"],
            ).exists()
        )

    def test_database_rejects_updating_ai_membership_across_workspaces(self):
        data = self.create_ai_relationship_fixture()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProjectAIMembership.objects.filter(
                    pk=data["membership"].pk,
                ).update(project=data["foreign_project"])

        data["membership"].refresh_from_db()
        self.assertEqual(
            data["membership"].project_id,
            data["first_project"].pk,
        )
    def test_deleting_project_cascades_ai_membership_but_preserves_identity(self):
        data = self.create_ai_relationship_fixture()

        identity = data["first_identity"]

        second_membership = ProjectAIMembership.objects.create(
            project=data["second_project"],
            ai_identity=identity,
        )

        first_membership_id = data["membership"].pk
        second_membership_id = second_membership.pk
        project_id = data["first_project"].pk
        identity_id = identity.pk

        Project.objects.filter(pk=project_id).delete()

        self.assertFalse(
            ProjectAIMembership.objects.filter(
                pk=first_membership_id,
            ).exists()
        )
        self.assertTrue(
            AIIdentity.objects.filter(pk=identity_id).exists()
        )
        self.assertTrue(
            ProjectAIMembership.objects.filter(
                pk=second_membership_id,
            ).exists()
        )
    def test_deleting_ai_identity_cascades_memberships(self):
        data = self.create_ai_relationship_fixture()

        identity_id = data["first_identity"].pk
        membership_id = data["membership"].pk

        AIIdentity.objects.filter(pk=identity_id).delete()

        self.assertFalse(
            AIIdentity.objects.filter(pk=identity_id).exists()
        )
        self.assertFalse(
            ProjectAIMembership.objects.filter(
                pk=membership_id,
            ).exists()
        )


    def test_deleting_workspace_cascades_ai_identities_and_memberships(self):
        data = self.create_ai_relationship_fixture()

        workspace_id = data["first_workspace"].pk
        identity_ids = [
            data["first_identity"].pk,
            data["second_identity"].pk,
        ]
        membership_id = data["membership"].pk

        Workspace.objects.filter(pk=workspace_id).delete()

        self.assertFalse(
            AIIdentity.objects.filter(
                workspace_id=workspace_id,
            ).exists()
        )
        self.assertFalse(
            ProjectAIMembership.objects.filter(
                pk=membership_id,
            ).exists()
        )
        self.assertFalse(
            AIIdentity.objects.filter(pk__in=identity_ids).exists()
        )

        # The foreign workspace and its AI identity must remain intact.
        self.assertTrue(
            AIIdentity.objects.filter(
                pk=data["foreign_identity"].pk,
            ).exists()
        )
