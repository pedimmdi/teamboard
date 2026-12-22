from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase
from rest_framework.test import APITestCase

from projects.models import ProjectMembership
from projects.services import create_project
from tasks.models import BoardList, Task, TaskStatusHistory
from tasks.services import create_task
from workspaces.models import Workspace, WorkspaceMembership


class BoardListTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.owner = get_user_model().objects.create_user(email="board-owner@example.com")
        self.workspace = Workspace.objects.create(name="Boards")
        WorkspaceMembership.objects.create(workspace=self.workspace, user=self.owner, role="owner")
        self.project = create_project(workspace=self.workspace, created_by=self.owner, name="Design")
        self.client.force_authenticate(self.owner)
        self.tasks = f"/api/v1/workspaces/{self.workspace.slug}/projects/{self.project.pk}/tasks/"
        self.lists = self.tasks + "lists/"

    def add_list(self, name, **values):
        response = self.client.post(self.lists, {"name": name, **values}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.json()["id"]

    def add_task(self, title, column):
        response = self.client.post(self.tasks, {
            "title": title, "board_list": column, "assignee": self.owner.pk,
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.json()["board_list"], column)
        return response.json()["id"]

    def positions(self, column):
        return list(Task.objects.filter(board_list_id=column).order_by("position").values_list("title", "position"))

    def test_empty_board_arbitrary_lists_and_rename(self):
        self.assertEqual(self.client.get(self.lists).json(), [])
        for invalid in ("   ", "a" * 101):
            self.assertEqual(self.client.post(self.lists, {"name": invalid}).status_code, 400)
        self.assertEqual(self.client.post(self.lists, {"name": "A", "status": "invalid"}).status_code, 400)
        columns = [self.add_list(f"  فهرست {n}  ") for n in range(6)]
        self.assertEqual(self.client.get(self.lists).json(), [
            {"id": column, "name": f"فهرست {n}", "status": "todo", "position": n, "is_default": False}
            for n, column in enumerate(columns)
        ])
        url = f"{self.lists}{columns[2]}/"
        self.assertEqual(self.client.patch(url, {"name": "QA"}).json()["name"], "QA")
        self.assertEqual(self.client.delete(url).status_code, 204)
        last = self.add_list("Release", status="done")
        self.assertEqual(self.client.get(self.lists).json()[-1]["id"], last)

    def test_permissions_for_members_managers_and_workspace_administrators(self):
        column = self.add_list("Review", status="in_review")
        url = f"{self.lists}{column}/"
        user = get_user_model().objects.create_user(email="board-user@example.com")
        membership = WorkspaceMembership.objects.create(workspace=self.workspace, user=user, role="member")
        self.client.force_authenticate(user)
        self.assertEqual(self.client.get(self.lists).status_code, 404)
        self.assertEqual(self.client.post(self.lists, {"name": "New"}).status_code, 404)
        project_member = ProjectMembership.objects.create(project=self.project, user=user, role="member")
        self.assertEqual(self.client.get(self.lists).status_code, 200)
        self.assertEqual(self.client.post(self.lists, {"name": "New"}).status_code, 403)
        self.assertEqual(self.client.patch(url, {"name": "New"}).status_code, 403)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.add_task("Member task", column)
        project_member.role = "manager"
        project_member.save()
        self.assertEqual(self.client.patch(url, {"name": "New"}).status_code, 200)
        project_member.delete()
        membership.role = "admin"
        membership.save()
        self.add_list("Approved", status="done")
        self.assertEqual(self.client.get(self.lists.replace(self.workspace.slug, "wrong")).status_code, 404)

    def test_list_and_task_writes_cannot_cross_projects(self):
        other = create_project(workspace=self.workspace, created_by=self.owner, name="Other")
        foreign = create_task(project=other, actor=self.owner, title="Private").board_list_id
        url = f"{self.lists}{foreign}/"
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.assertEqual(self.client.patch(url, {"name": "New"}).status_code, 404)
        payload = {"board_list": str(foreign)}
        self.assertEqual(self.client.post(self.tasks, {
            **payload, "title": "Invalid", "assignee": self.owner.pk,
        }, format="json").status_code, 404)
        task = create_task(project=self.project, actor=self.owner, title="Local")
        detail = f"{self.tasks}{task.pk}/"
        self.assertEqual(self.client.patch(detail, payload).status_code, 404)
        self.assertEqual(self.client.post(detail + "move/", {**payload, "placement": "last"}).status_code, 404)
        self.assertEqual(self.client.get(self.tasks, payload).json()["count"], 0)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Task.objects.filter(pk=task.pk).update(board_list_id=foreign)

    def test_moves_and_positions_are_per_list_even_when_status_matches(self):
        left, right = self.add_list("Backlog"), self.add_list("Ready")
        a = self.add_task("A", left)
        b = self.add_task("B", left)
        c = self.add_task("C", right)
        url = f"{self.tasks}{a}/"
        self.assertEqual(self.client.delete(f"{self.lists}{left}/").status_code, 400)
        self.assertEqual(self.client.post(url + "move/", {
            "board_list": left, "before_task": c,
        }).status_code, 400)
        self.assertEqual(self.client.post(url + "move/", {
            "board_list": right, "before_task": c,
        }).status_code, 200)
        self.assertEqual(self.positions(left), [("B", 0)])
        self.assertEqual(self.positions(right), [("A", 0), ("C", 1)])
        self.assertEqual(self.client.patch(url, {"status": "todo"}).json()["board_list"], right)
        self.assertEqual(self.client.get(self.tasks, {"board_list": "invalid"}).status_code, 400)
        results = self.client.get(self.tasks, {"board_list": right, "ordering": "position"}).json()["results"]
        self.assertEqual([task["id"] for task in results], [a, c])
        self.assertEqual(self.client.patch(f"{self.tasks}{b}/", {"board_list": right}).status_code, 200)
        self.assertEqual(self.client.delete(f"{self.lists}{left}/").status_code, 204)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(self.positions(right), [("C", 0), ("B", 1)])
        self.assertEqual(TaskStatusHistory.objects.filter(task_id=b).count(), 1)

    def test_workflow_status_and_completion_follow_the_list(self):
        active = self.add_list("Working", status="in_progress")
        completed = self.add_list("Shipped", status="done")
        archived = self.add_list("Archived", status="done")
        task = self.add_task("Draft", active)
        url = f"{self.tasks}{task}/"
        self.assertEqual(self.client.get(url).json()["status"], "in_progress")
        self.assertEqual(self.client.patch(url, {"board_list": active, "status": "done"}).status_code, 400)
        moved = self.client.post(url + "move/", {"board_list": completed, "position": 0}).json()
        self.assertEqual(moved["status"], "done")
        self.assertIsNotNone(moved["completed_at"])
        self.assertEqual(self.client.patch(url, {"board_list": archived}).json()["completed_at"], moved["completed_at"])
        self.assertEqual(TaskStatusHistory.objects.filter(task_id=task, status="done").count(), 1)
        reopened = self.client.patch(url, {"status": "in_progress"}).json()
        self.assertIsNone(reopened["completed_at"])
        self.assertEqual(reopened["board_list"], active)

    def test_legacy_bulk_writes_reuse_lists_and_allow_project_cascade(self):
        custom = self.add_list("Custom")
        Task.objects.bulk_create([Task(project=self.project, title=name) for name in ("A", "B")])
        self.assertEqual(Task.objects.filter(board_list_id=custom).count(), 2)
        Task.objects.filter(project=self.project).update(status="in_review")
        generated = self.project.board_lists.get(status="in_review")
        self.assertTrue(generated.is_default)
        self.assertEqual(generated.tasks.count(), 2)
        changed = self.client.patch(f"{self.lists}{generated.pk}/", {"name": "In Review"}).json()
        self.assertFalse(changed["is_default"])
        self.project.delete()
        self.assertFalse(BoardList.objects.exists())


class BoardListMigrationTests(TransactionTestCase):
    def test_existing_tasks_keep_order_history_and_completion_in_occupied_lists_only(self):
        owner = get_user_model().objects.create_user(email="board-migration@example.com")
        workspace = Workspace.objects.create(name="Migration")
        WorkspaceMembership.objects.create(workspace=workspace, user=owner, role="owner")
        project = create_project(workspace=workspace, created_by=owner, name="Populated")
        empty = create_project(workspace=workspace, created_by=owner, name="Empty")
        previous = [("tasks", "0009_reminder_due_changes")]
        executor = MigrationExecutor(connection)
        latest = executor.loader.graph.leaf_nodes()
        fields = ("id", "status", "position", "completed_at", "updated_at")
        try:
            executor.migrate(previous)
            legacy = executor.loader.project_state(previous).apps.get_model("tasks", "Task")
            for name, status, position in (("A", "done", 0), ("B", "todo", 1), ("C", "todo", 0)):
                legacy.objects.create(project_id=project.pk, title=name, status=status, position=position)
            before = list(legacy.objects.order_by("pk").values_list(*fields))
            history = list(TaskStatusHistory.objects.order_by("pk").values())
        finally:
            MigrationExecutor(connection).migrate(latest)

        self.assertFalse(empty.board_lists.exists())
        self.assertEqual(list(project.board_lists.values_list("name", "status", "position", "is_default")), [
            ("To Do", "todo", 0, True), ("Done", "done", 1, True),
        ])
        self.assertEqual(list(Task.objects.order_by("pk").values_list(*fields)), before)
        self.assertEqual(list(TaskStatusHistory.objects.order_by("pk").values()), history)
        self.assertEqual(list(project.board_lists.first().tasks.order_by("position").values_list("title", flat=True)),
                         ["C", "B"])
