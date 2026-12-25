from unittest.mock import patch
from django.core.cache import cache
from django.test import override_settings
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import AIIdentity, Project, ProjectAIMembership, ProjectMembership
from projects.services import create_project
from workspaces.models import Workspace, WorkspaceMembership


User = get_user_model()


class ProjectAPITests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="owner@example.com",
            password="Strong-password-2026!",
        )
        self.member = User.objects.create_user(
            email="member@example.com",
            password="Strong-password-2026!",
        )
        self.outsider = User.objects.create_user(
            email="outsider@example.com",
            password="Strong-password-2026!",
        )

        self.workspace = Workspace.objects.create(name="TeamBoard")

        WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.owner,
            role=WorkspaceMembership.Role.OWNER,
        )
        WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.member,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.url = reverse(
            "workspaces_api_v1:projects_api_v1:project-list-create",
            kwargs={"slug": self.workspace.slug},
        )

    def test_owner_can_create_project(self):
        self.client.force_authenticate(user=self.owner)

        response = self.client.post(
            self.url,
            {"name": "Website", "description": "New website"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        project = Project.objects.get(name="Website")
        self.assertTrue(
            ProjectMembership.objects.filter(
                project=project,
                user=self.owner,
                role=ProjectMembership.Role.MANAGER,
            ).exists()
        )

    def test_regular_workspace_member_cannot_create_project(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.post(
            self.url,
            {"name": "Unauthorized"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_outsider_cannot_list_projects(self):
        self.client.force_authenticate(user=self.outsider)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_project_list_is_private(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.owner,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 0)

    def test_owner_sees_own_project(self):
        self.client.force_authenticate(user=self.owner)

        self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["role"],
            ProjectMembership.Role.MANAGER,
        )

    def test_duplicate_name_is_rejected(self):
        self.client.force_authenticate(user=self.owner)

        self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        response = self.client.post(
            self.url,
            {"name": "website"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Project.objects.count(), 1)

    def test_anonymous_user_cannot_create_project(self):
        response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )

        self.assertIn(
            response.status_code,
            (
                status.HTTP_401_UNAUTHORIZED,
                status.HTTP_403_FORBIDDEN,
            ),
        )


    def test_project_member_can_view_details(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.owner,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Private Project")

    def test_workspace_member_cannot_view_private_project(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.owner,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_project_manager_can_update_project(self):
        self.client.force_authenticate(user=self.owner)

        create_response = self.client.post(
            self.url,
            {"name": "Original"},
            format="json",
        )
        project_id = create_response.data["id"]

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
            },
        )

        response = self.client.patch(
            url,
            {
                "name": "Updated",
                "description": "New description",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Updated")

        project = Project.objects.get(pk=project_id)
        self.assertEqual(project.description, "New description")

    def test_regular_project_member_cannot_update(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.owner,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.patch(
            url,
            {"name": "Unauthorized Update"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_project_update_rejects_duplicate_name(self):
        self.client.force_authenticate(user=self.owner)

        first = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        second = self.client.post(
            self.url,
            {"name": "Mobile App"},
            format="json",
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": second.data["id"],
            },
        )

        response = self.client.patch(
            url,
            {"name": "website"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            Project.objects.get(pk=second.data["id"]).name,
            "Mobile App",
        )


    def test_manager_can_add_project_member(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-list-create",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
            },
        )

        response = self.client.post(
            url,
            {"user_id": self.member.pk, "role": "member"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            ProjectMembership.objects.filter(
                project_id=project_id,
                user=self.member,
                role=ProjectMembership.Role.MEMBER,
            ).exists()
        )

    def test_regular_member_cannot_add_members(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        ProjectMembership.objects.create(
            project_id=project_id,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-list-create",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
            },
        )

        response = self.client.post(
            url,
            {"user_id": self.outsider.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_project_member_can_list_members(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        ProjectMembership.objects.create(
            project_id=project_id,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-list-create",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
            },
        )

        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 2)

    def test_outsider_cannot_list_project_members(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )

        self.client.force_authenticate(user=self.outsider)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-list-create",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_response.data["id"],
            },
        )

        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_manager_can_remove_regular_member(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        membership = ProjectMembership.objects.create(
            project_id=project_id,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-remove",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
                "membership_id": membership.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            ProjectMembership.objects.filter(pk=membership.pk).exists()
        )

    def test_last_manager_cannot_be_demoted(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        membership = ProjectMembership.objects.get(
            project_id=project_id,
            user=self.owner,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-role-update",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
                "membership_id": membership.pk,
            },
        )

        response = self.client.patch(
            url,
            {"role": "member"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        membership.refresh_from_db()
        self.assertEqual(
            membership.role,
            ProjectMembership.Role.MANAGER,
        )


    def test_cannot_add_user_outside_workspace(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-list-create",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_response.data["id"],
            },
        )

        response = self.client.post(
            url,
            {"user_id": self.outsider.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(
            ProjectMembership.objects.filter(user=self.outsider).exists()
        )

    def test_project_manager_cannot_remove_another_manager(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        membership = ProjectMembership.objects.get(
            project_id=project_id,
            user=self.owner,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-remove",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
                "membership_id": membership.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(
            ProjectMembership.objects.filter(pk=membership.pk).exists()
        )

    def test_member_cannot_change_project_roles(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        member_membership = ProjectMembership.objects.create(
            project_id=project_id,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-role-update",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
                "membership_id": member_membership.pk,
            },
        )

        response = self.client.patch(
            url,
            {"role": "manager"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_workspace_owner_can_promote_project_member(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )
        project_id = project_response.data["id"]

        member_membership = ProjectMembership.objects.create(
            project_id=project_id,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-role-update",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
                "membership_id": member_membership.pk,
            },
        )

        response = self.client.patch(
            url,
            {"role": "manager"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        member_membership.refresh_from_db()
        self.assertEqual(
            member_membership.role,
            ProjectMembership.Role.MANAGER,
        )

    def test_cannot_modify_membership_from_another_project(self):
        self.client.force_authenticate(user=self.owner)

        first_response = self.client.post(
            self.url,
            {"name": "First Project"},
            format="json",
        )
        second_response = self.client.post(
            self.url,
            {"name": "Second Project"},
            format="json",
        )

        membership = ProjectMembership.objects.create(
            project_id=second_response.data["id"],
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-remove",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": first_response.data["id"],
                "membership_id": membership.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(
            ProjectMembership.objects.filter(pk=membership.pk).exists()
        )

    def test_workspace_owner_without_project_membership_can_access(self):
        self.client.force_authenticate(user=self.owner)

        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.member,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MANAGER,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)


    def test_cannot_delete_using_role_update_endpoint(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )

        membership = ProjectMembership.objects.get(
            project_id=project_response.data["id"],
            user=self.owner,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-role-update",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_response.data["id"],
                "membership_id": membership.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    def test_cannot_patch_using_member_remove_endpoint(self):
        self.client.force_authenticate(user=self.owner)

        project_response = self.client.post(
            self.url,
            {"name": "Website"},
            format="json",
        )

        membership = ProjectMembership.objects.get(
            project_id=project_response.data["id"],
            user=self.owner,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-remove",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_response.data["id"],
                "membership_id": membership.pk,
            },
        )

        response = self.client.patch(
            url,
            {"role": "member"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )


    def test_project_creation_is_throttled(self):
        cache.clear()
        self.client.force_authenticate(user=self.owner)

        with patch(
            "rest_framework.throttling.ScopedRateThrottle.THROTTLE_RATES",
            {
                "project_create": "1/hour",
                "project_member_add": "1/hour",
            },
        ):
            first = self.client.post(
                self.url,
                {"name": "First Project"},
                format="json",
            )

            second = self.client.post(
                self.url,
                {"name": "Second Project"},
                format="json",
            )

        self.assertEqual(
            first.status_code,
            status.HTTP_201_CREATED,
        )
        self.assertEqual(
            second.status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )


    def test_project_member_add_is_throttled(self):
        cache.clear()

        project = Project.objects.create(
            workspace=self.workspace,
            name="Website",
            created_by=self.owner,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-member-list-create",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        self.client.force_authenticate(user=self.owner)

        with patch(
            "rest_framework.throttling.ScopedRateThrottle.THROTTLE_RATES",
            {
                "project_create": "1/hour",
                "project_member_add": "1/hour",
            },
        ):
            first = self.client.post(
                url,
                {"user_id": self.member.pk},
                format="json",
            )

            second = self.client.post(
                url,
                {"user_id": self.member.pk},
                format="json",
            )

        self.assertEqual(
            first.status_code,
            status.HTTP_201_CREATED,
        )
        self.assertEqual(
            second.status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )

        self.assertEqual(
            ProjectMembership.objects.filter(
                project=project,
            ).count(),
            2,
        )

    def test_workspace_owner_project_manager_can_delete_project(self):
        self.client.force_authenticate(user=self.owner)

        project = create_project(
            workspace=self.workspace,
            created_by=self.owner,
            name="Delete Me",
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(
            Project.objects.filter(pk=project.pk).exists()
        )

    def test_workspace_member_project_manager_cannot_delete_project(self):
        self.client.force_authenticate(user=self.member)

        project = create_project(
            workspace=self.workspace,
            created_by=self.owner,
            name="Protected Project",
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MANAGER,
        )

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertTrue(
            Project.objects.filter(pk=project.pk).exists()
        )

    def test_workspace_owner_without_project_membership_can_delete(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.member,
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=self.owner)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(
            Project.objects.filter(pk=project.pk).exists()
        )

    def test_regular_project_member_cannot_delete_project(self):
        project = create_project(
            workspace=self.workspace,
            created_by=self.owner,
            name="Protected Project",
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertTrue(
            Project.objects.filter(pk=project.pk).exists()
        )

    def test_workspace_admin_project_manager_can_delete_project(self):
        admin = self.member

        WorkspaceMembership.objects.filter(
            workspace=self.workspace,
            user=admin,
        ).update(role=WorkspaceMembership.Role.ADMIN)

        project = create_project(
            workspace=self.workspace,
            created_by=self.owner,
            name="Admin Managed Project",
        )

        ProjectMembership.objects.create(
            project=project,
            user=admin,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=admin)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(
            Project.objects.filter(pk=project.pk).exists()
        )

    def test_unauthenticated_user_cannot_delete_project(self):
        project = create_project(
            workspace=self.workspace,
            created_by=self.owner,
            name="Protected Project",
        )

        self.client.force_authenticate(user=None)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.delete(url)

        self.assertIn(
            response.status_code,
            (
                status.HTTP_401_UNAUTHORIZED,
                status.HTTP_403_FORBIDDEN,
            ),
        )
        self.assertTrue(
            Project.objects.filter(pk=project.pk).exists()
        )

    def test_cannot_delete_project_through_another_workspace(self):
        project = create_project(
            workspace=self.workspace,
            created_by=self.owner,
            name="Workspace One Project",
        )

        other_workspace = Workspace.objects.create(
            name="Other Workspace",
        )

        WorkspaceMembership.objects.create(
            workspace=other_workspace,
            user=self.owner,
            role=WorkspaceMembership.Role.OWNER,
        )

        self.client.force_authenticate(user=self.owner)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": other_workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertTrue(
            Project.objects.filter(pk=project.pk).exists()
        )

    def test_deleting_project_removes_its_memberships(self):
        project = create_project(
            workspace=self.workspace,
            created_by=self.owner,
            name="Project With Members",
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        project_id = project.pk

        self.client.force_authenticate(user=self.owner)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project_id,
            },
        )

        response = self.client.delete(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(
            ProjectMembership.objects.filter(
                project_id=project_id,
            ).exists()
        )

    def test_regular_member_can_leave_project(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Leave Test",
            created_by=self.owner,
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-leave",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.post(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(
            ProjectMembership.objects.filter(
                project=project,
                user=self.member,
            ).exists()
        )
        self.assertTrue(
            WorkspaceMembership.objects.filter(
                workspace=self.workspace,
                user=self.member,
            ).exists()
        )
        self.assertTrue(
            Project.objects.filter(pk=project.pk).exists()
        )

        detail_url = reverse(
            "workspaces_api_v1:projects_api_v1:project-detail",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_last_manager_cannot_leave_project(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Last Manager",
            created_by=self.owner,
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=self.owner)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-leave",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.post(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertTrue(
            ProjectMembership.objects.filter(
                project=project,
                user=self.owner,
            ).exists()
        )

    def test_manager_can_leave_when_another_manager_exists(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Two Managers",
            created_by=self.owner,
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )
        ProjectMembership.objects.create(
            project=project,
            user=self.member,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=self.owner)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-leave",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.post(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(
            ProjectMembership.objects.filter(
                project=project,
                user=self.owner,
            ).exists()
        )
        self.assertTrue(
            ProjectMembership.objects.filter(
                project=project,
                user=self.member,
                role=ProjectMembership.Role.MANAGER,
            ).exists()
        )

    def test_non_member_cannot_leave_project(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.owner,
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=self.member)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-leave",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.post(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_outsider_cannot_leave_project(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.owner,
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=self.outsider)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-leave",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.post(url)

        self.assertEqual(
            response.status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_unauthenticated_user_cannot_leave_project(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Private Project",
            created_by=self.owner,
        )

        ProjectMembership.objects.create(
            project=project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )

        self.client.force_authenticate(user=None)

        url = reverse(
            "workspaces_api_v1:projects_api_v1:project-leave",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": project.pk,
            },
        )

        response = self.client.post(url)

        self.assertIn(
            response.status_code,
            [
                status.HTTP_401_UNAUTHORIZED,
                status.HTTP_403_FORBIDDEN,
            ],
        )


class AIIdentityAPITests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="ai-owner@example.com",
            password="Strong-password-2026!",
        )
        self.admin = User.objects.create_user(
            email="ai-admin@example.com",
            password="Strong-password-2026!",
        )
        self.member = User.objects.create_user(
            email="ai-member@example.com",
            password="Strong-password-2026!",
        )
        self.outsider = User.objects.create_user(
            email="ai-outsider@example.com",
            password="Strong-password-2026!",
        )

        self.workspace = Workspace.objects.create(name="AI Workspace")

        for user, role in (
            (self.owner, WorkspaceMembership.Role.OWNER),
            (self.admin, WorkspaceMembership.Role.ADMIN),
            (self.member, WorkspaceMembership.Role.MEMBER),
        ):
            WorkspaceMembership.objects.create(
                workspace=self.workspace,
                user=user,
                role=role,
            )

        self.project = Project.objects.create(
            workspace=self.workspace,
            name="AI Project",
            created_by=self.owner,
        )
        ProjectMembership.objects.create(
            project=self.project,
            user=self.owner,
            role=ProjectMembership.Role.MANAGER,
        )
        ProjectMembership.objects.create(
            project=self.project,
            user=self.member,
            role=ProjectMembership.Role.MEMBER,
        )

        self.identity_url = reverse(
            "workspaces_api_v1:workspace-ai-identity-list-create",
            kwargs={"slug": self.workspace.slug},
        )

        self.project_ai_url = reverse(
            "workspaces_api_v1:projects_api_v1:project-ai-member-list-create",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": self.project.pk,
            },
        )

    def create_identity(self, name="Research Assistant"):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.identity_url,
            {
                "name": name,
                "description": "AI assistant for project research",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data

    def test_owner_can_create_ai_identity(self):
        self.client.force_authenticate(user=self.owner)

        response = self.client.post(
            self.identity_url,
            {"name": "Research AI"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            AIIdentity.objects.filter(
                workspace=self.workspace,
                name="Research AI",
                created_by=self.owner,
            ).exists()
        )

    def test_admin_can_create_ai_identity(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.post(
            self.identity_url,
            {"name": "Admin AI"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_regular_member_cannot_create_ai_identity(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.post(
            self.identity_url,
            {"name": "Unauthorized AI"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(AIIdentity.objects.count(), 0)

    def test_outsider_cannot_list_ai_identities(self):
        self.client.force_authenticate(user=self.outsider)

        response = self.client.get(self.identity_url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


    def test_ai_identity_list_supports_pagination(self):
        identities = [
            AIIdentity.objects.create(
                workspace=self.workspace,
                name=f"AI Assistant {index}",
                created_by=self.owner,
            )
            for index in range(3)
        ]

        self.client.force_authenticate(user=self.owner)

        first_page = self.client.get(
            self.identity_url,
            {"page": 1, "page_size": 2},
        )
        second_page = self.client.get(
            self.identity_url,
            {"page": 2, "page_size": 2},
        )

        self.assertEqual(first_page.status_code, status.HTTP_200_OK)
        self.assertEqual(second_page.status_code, status.HTTP_200_OK)

        self.assertEqual(first_page.data["count"], 3)
        self.assertEqual(len(first_page.data["results"]), 2)
        self.assertIsNotNone(first_page.data["next"])

        self.assertEqual(len(second_page.data["results"]), 1)
        self.assertIsNone(second_page.data["next"])

        returned_ids = {
            item["id"]
            for page in (first_page, second_page)
            for item in page.data["results"]
        }

        self.assertSetEqual(
            returned_ids,
            {str(identity.pk) for identity in identities},
        )


    def test_project_ai_member_list_supports_pagination(self):
        identities = [
            AIIdentity.objects.create(
                workspace=self.workspace,
                name=f"Project AI {index}",
                created_by=self.owner,
            )
            for index in range(3)
        ]

        for identity in identities:
            ProjectAIMembership.objects.create(
                project=self.project,
                ai_identity=identity,
            )

        self.client.force_authenticate(user=self.owner)

        first_page = self.client.get(
            self.project_ai_url,
            {"page": 1, "page_size": 2},
        )
        second_page = self.client.get(
            self.project_ai_url,
            {"page": 2, "page_size": 2},
        )

        self.assertEqual(first_page.status_code, status.HTTP_200_OK)
        self.assertEqual(second_page.status_code, status.HTTP_200_OK)

        self.assertEqual(first_page.data["count"], 3)
        self.assertEqual(len(first_page.data["results"]), 2)
        self.assertIsNotNone(first_page.data["next"])

        self.assertEqual(len(second_page.data["results"]), 1)
        self.assertIsNone(second_page.data["next"])

        returned_ids = {
            item["ai_identity_id"]
            for page in (first_page, second_page)
            for item in page.data["results"]
        }

        self.assertSetEqual(
            returned_ids,
            {str(identity.pk) for identity in identities},
        )
    def test_ai_pagination_enforces_max_page_size(self):
        identities = [
            AIIdentity.objects.create(
                workspace=self.workspace,
                name=f"AI Assistant {index}",
                created_by=self.owner,
            )
            for index in range(101)
        ]

        ProjectAIMembership.objects.bulk_create([
            ProjectAIMembership(
                project=self.project,
                ai_identity=identity,
            )
            for identity in identities
        ])

        self.client.force_authenticate(user=self.owner)

        identity_response = self.client.get(
            self.identity_url,
            {"page": 1, "page_size": 500},
        )
        project_ai_response = self.client.get(
            self.project_ai_url,
            {"page": 1, "page_size": 500},
        )

        self.assertEqual(identity_response.status_code, status.HTTP_200_OK)
        self.assertEqual(project_ai_response.status_code, status.HTTP_200_OK)

        self.assertEqual(identity_response.data["count"], 101)
        self.assertEqual(project_ai_response.data["count"], 101)

        self.assertEqual(len(identity_response.data["results"]), 100)
        self.assertEqual(len(project_ai_response.data["results"]), 100)

        self.assertIsNotNone(identity_response.data["next"])
        self.assertIsNotNone(project_ai_response.data["next"])

    def test_project_manager_can_add_ai_member(self):
        identity = self.create_identity()

        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.project_ai_url,
            {"ai_identity_id": identity["id"]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            ProjectAIMembership.objects.filter(
                project=self.project,
                ai_identity_id=identity["id"],
            ).exists()
        )

    def test_regular_project_member_cannot_add_ai_member(self):
        identity = self.create_identity()

        self.client.force_authenticate(user=self.member)
        response = self.client.post(
            self.project_ai_url,
            {"ai_identity_id": identity["id"]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(ProjectAIMembership.objects.count(), 0)

    def test_duplicate_ai_membership_is_rejected(self):
        identity = self.create_identity()

        self.client.force_authenticate(user=self.owner)

        first_response = self.client.post(
            self.project_ai_url,
            {"ai_identity_id": identity["id"]},
            format="json",
        )
        second_response = self.client.post(
            self.project_ai_url,
            {"ai_identity_id": identity["id"]},
            format="json",
        )

        self.assertEqual(first_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            second_response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(ProjectAIMembership.objects.count(), 1)

    def test_ai_identity_from_another_workspace_cannot_be_added(self):
        other_workspace = Workspace.objects.create(name="Other Workspace")
        identity = AIIdentity.objects.create(
            workspace=other_workspace,
            name="Foreign AI",
            created_by=self.owner,
        )

        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.project_ai_url,
            {"ai_identity_id": str(identity.pk)},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(ProjectAIMembership.objects.count(), 0)

    def test_project_manager_can_list_ai_members(self):
        identity = self.create_identity()
        ProjectAIMembership.objects.create(
            project=self.project,
            ai_identity_id=identity["id"],
        )

        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.project_ai_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["ai_name"],
            "Research Assistant",
        )

    def test_removing_ai_membership_preserves_ai_identity(self):
        identity = self.create_identity()
        membership = ProjectAIMembership.objects.create(
            project=self.project,
            ai_identity_id=identity["id"],
        )

        remove_url = reverse(
            "workspaces_api_v1:projects_api_v1:project-ai-member-remove",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": self.project.pk,
                "membership_id": membership.pk,
            },
        )

        self.client.force_authenticate(user=self.owner)
        response = self.client.delete(remove_url)

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            ProjectAIMembership.objects.filter(pk=membership.pk).exists()
        )
        self.assertTrue(
            AIIdentity.objects.filter(pk=identity["id"]).exists()
        )

    def test_regular_project_member_cannot_remove_ai_membership(self):
        identity = self.create_identity()
        membership = ProjectAIMembership.objects.create(
            project=self.project,
            ai_identity_id=identity["id"],
        )

        remove_url = reverse(
            "workspaces_api_v1:projects_api_v1:project-ai-member-remove",
            kwargs={
                "slug": self.workspace.slug,
                "project_id": self.project.pk,
                "membership_id": membership.pk,
            },
        )

        self.client.force_authenticate(user=self.member)
        response = self.client.delete(remove_url)

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(
            ProjectAIMembership.objects.filter(pk=membership.pk).exists()
        )
        self.assertTrue(
            AIIdentity.objects.filter(pk=identity["id"]).exists()
        )
