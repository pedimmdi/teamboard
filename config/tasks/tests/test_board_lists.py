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

    def move_list(self, column, before):
        return self.client.post(f"{self.lists}{column}/move/", {"before_list": before}, format="json")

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
            {"id": column, "name": f"فهرست {n}", "position": n, "is_default": False}
            for n, column in enumerate(columns)
        ])
        url = f"{self.lists}{columns[2]}/"
        self.assertEqual(self.client.patch(url, {"name": "QA"}).json()["name"], "QA")
        self.assertEqual(self.client.delete(url).status_code, 204)
        last = self.add_list("Release")
        self.assertEqual(self.client.get(self.lists).json()[-1]["id"], last)

    def test_group_creation_is_ordered_and_rejects_the_entire_invalid_group(self):
        self.add_list("Existing")
        endpoint = self.lists + "batch/"
        names = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنج‌شنبه", "جمعه"]
        response = self.client.post(endpoint, {"names": names}, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual([item["name"] for item in response.json()], names)
        self.assertEqual([item["position"] for item in response.json()], list(range(1, 8)))
        before = self.client.get(self.lists).json()
        for invalid in [[], ["A", " "], ["A", "a"], ["A", "B" * 101], names + ["Extra"]]:
            self.assertEqual(self.client.post(endpoint, {"names": invalid}, format="json").status_code, 400)
            self.assertEqual(self.client.get(self.lists).json(), before)

    def test_permissions_for_members_managers_and_workspace_administrators(self):
        column = self.add_list("Review")
        other = self.add_list("Preparing")
        url = f"{self.lists}{column}/"
        user = get_user_model().objects.create_user(email="board-user@example.com")
        membership = WorkspaceMembership.objects.create(workspace=self.workspace, user=user, role="member")
        self.client.force_authenticate(user)
        self.assertEqual(self.client.get(self.lists).status_code, 404)
        self.assertEqual(self.client.post(self.lists, {"name": "New"}).status_code, 404)
        self.assertEqual(self.move_list(other, column).status_code, 404)
        project_member = ProjectMembership.objects.create(project=self.project, user=user, role="member")
        self.assertEqual(self.client.get(self.lists).status_code, 200)
        self.assertEqual(self.client.post(self.lists, {"name": "New"}).status_code, 403)
        self.assertEqual(self.client.post(self.lists + "batch/", {"names": ["A", "B"]}, format="json").status_code, 403)
        self.assertEqual(self.client.patch(url, {"name": "New"}).status_code, 403)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.assertEqual(self.move_list(other, column).status_code, 403)
        self.assertEqual(self.client.get(self.lists).json()[0]["id"], column)
        self.add_task("Member task", column)
        project_member.role = "manager"
        project_member.save()
        self.assertEqual(self.client.patch(url, {"name": "New"}).status_code, 200)
        self.assertEqual(self.move_list(other, column).json()[0]["id"], other)
        project_member.delete()
        membership.role = "admin"
        membership.save()
        self.assertEqual(self.move_list(other, None).json()[0]["id"], column)
        self.add_list("Approved")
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
        self.assertEqual(self.move_list(foreign, None).status_code, 404)
        self.assertEqual(self.move_list(task.board_list_id, str(foreign)).status_code, 404)
        detail = f"{self.tasks}{task.pk}/"
        self.assertEqual(self.client.patch(detail, payload).status_code, 404)
        self.assertEqual(self.client.post(detail + "move/", {**payload, "placement": "last"}).status_code, 404)
        self.assertEqual(self.client.get(self.tasks, payload).json()["count"], 0)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Task.objects.filter(pk=task.pk).update(board_list_id=foreign)

    def test_reorder_lists_before_an_anchor_or_at_the_end_without_changing_tasks(self):
        a = self.add_list("A")
        gap = self.add_list("Removed")
        b = self.add_list("B")
        c = self.add_list("C")
        self.assertEqual(self.client.delete(f"{self.lists}{gap}/").status_code, 204)
        self.add_task("Finished", a)
        self.add_task("First", c)
        self.add_task("Second", c)
        tasks = Task.objects.filter(project=self.project).order_by("pk")
        before = list(tasks.values())
        history = list(TaskStatusHistory.objects.order_by("pk").values())

        for source, anchor, order in [
            (c, a, [c, a, b]),     # last to first, compacting a gap
            (c, a, [c, a, b]),     # repeating the same request
            (c, b, [a, c, b]),     # forward in the middle
            (a, None, [c, b, a]),  # append after every list
        ]:
            with self.subTest(source=source, anchor=anchor):
                response = self.move_list(source, anchor)
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual([entry["id"] for entry in response.json()], order)
                self.assertEqual([entry["position"] for entry in response.json()], [0, 1, 2])
                self.assertEqual(self.client.get(self.lists).json(), response.json())
        self.assertEqual(list(tasks.values()), before)
        self.assertEqual(list(TaskStatusHistory.objects.order_by("pk").values()), history)
        last = self.add_list("New")
        self.assertEqual(self.client.get(self.lists).json()[-1]["id"], last)

    def test_rename_and_reorder_list_in_one_request(self):
        a, b = (self.add_list(name) for name in ("A", "B"))
        url = f"{self.lists}{b}/move/"
        original = self.client.get(self.lists).json()
        for payload in [{"before_list": b, "name": "New"}, {"before_list": a, "name": " "}]:
            self.assertEqual(self.client.post(url, payload, format="json").status_code, 400)
            self.assertEqual(self.client.get(self.lists).json(), original)
        result = self.client.post(url, {"before_list": a, "name": "New"}, format="json")
        self.assertEqual(result.status_code, 200)
        self.assertEqual([(row["id"], row["name"]) for row in result.json()], [(b, "New"), (a, "A")])
        self.assertEqual(self.client.get(self.lists).json(), result.json())

    def test_invalid_or_deleted_anchor_does_not_reorder_lists(self):
        a, b, c = (self.add_list(name) for name in ("A", "B", "C"))
        self.assertEqual(self.client.delete(f"{self.lists}{b}/").status_code, 204)
        before = self.client.get(self.lists).json()
        self.assertEqual(self.client.post(f"{self.lists}{a}/move/", {}, format="json").status_code, 400)
        self.assertEqual(self.move_list(c, "not-a-uuid").status_code, 400)
        self.assertEqual(self.move_list(c, c).status_code, 400)
        self.assertEqual(self.move_list(c, b).status_code, 404)
        self.assertEqual(self.move_list(b, a).status_code, 404)
        self.assertEqual(self.client.get(self.lists).json(), before)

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

    def test_checklist_and_roles_are_scoped_to_the_project(self):
        from dashboard.services import get_workspace_dashboard
        from notifications.models import Notification

        teammate, watcher, outsider = [
            get_user_model().objects.create_user(email=f"{role}@example.com")
            for role in ("teammate", "watcher", "outsider")
        ]
        for user in (teammate, watcher):
            WorkspaceMembership.objects.create(workspace=self.workspace, user=user, role="member")
            ProjectMembership.objects.create(project=self.project, user=user, role="member")
        data = {"title": "Launch", "assignee": self.owner.pk, "checklist": ["QA", "Review"]}
        for invalid in ([outsider.pk], [self.owner.pk], [teammate.pk, teammate.pk]):
            self.assertEqual(self.client.post(self.tasks, {**data, "collaborators": invalid}, format="json").status_code, 400)
        self.assertFalse(self.project.tasks.exists())
        response = self.client.post(self.tasks, {**data, "collaborators": [teammate.pk]}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        task = response.json()
        self.assertEqual(task["collaborators"], [teammate.pk])
        self.assertEqual([item["title"] for item in task["checklist"]], data["checklist"])
        path = f"{self.tasks}{task['id']}/"
        for user in (self.owner, teammate):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.put(path + "follow/").status_code, 400)
        self.client.force_authenticate(outsider)
        self.assertEqual(self.client.put(path + "follow/").status_code, 404)
        self.assertEqual(self.client.post(path + "checklist/", {"title": "Hidden"}).status_code, 404)
        self.client.force_authenticate(watcher)
        for _ in range(2):
            self.assertEqual(self.client.put(path + "follow/").json()["followers"], [watcher.pk])
        self.assertEqual(get_workspace_dashboard(workspace=self.workspace, user=watcher)["follow_up"]["count"], 1)
        self.assertEqual(get_workspace_dashboard(workspace=self.workspace, user=teammate)["my_tasks"]["count"], 1)
        self.client.force_authenticate(self.owner)
        item = path + "checklist/" + task["checklist"][0]["id"] + "/"
        self.assertEqual(self.client.patch(item, {"title": " "}).status_code, 400)
        result = self.client.patch(item, {"title": "Test", "completed": True}, format="json").json()
        self.assertEqual(result["status"], "todo")
        self.assertTrue(result["checklist"][0]["completed"])
        self.assertEqual(result["checklist"][0]["title"], "Test")
        self.assertTrue(Notification.objects.filter(recipient=watcher, task_id=task["id"]).exists())
        self.assertEqual(len(self.client.delete(item).json()["checklist"]), 1)
        self.assertEqual(self.client.delete(item).status_code, 404)
        self.client.force_authenticate(watcher)
        self.assertEqual(self.client.delete(path + "follow/").status_code, 204)
        self.assertEqual(self.client.get(path).json()["followers"], [])
        ProjectMembership.objects.filter(project=self.project, user=teammate).delete()
        self.assertEqual(self.client.get(path).json()["collaborators"], [])

    def test_completion_and_moves_are_independent(self):
        active = self.add_list("Working")
        archived = self.add_list("Archived")
        task = self.add_task("Draft", active)
        url = f"{self.tasks}{task}/"
        self.assertEqual(self.client.post(url + "move/", {"board_list": archived, "status": "done", "position": 0}).status_code, 400)
        completed = self.client.patch(url, {"status": "done"}).json()
        self.assertEqual(completed["board_list"], active)
        self.assertIsNotNone(completed["completed_at"])
        moved = self.client.post(url + "move/", {"board_list": archived, "position": 0}).json()
        self.assertEqual(moved["status"], "done")
        self.assertEqual(moved["completed_at"], completed["completed_at"])
        self.assertEqual(TaskStatusHistory.objects.filter(task_id=task, status="done").count(), 1)
        reopened = self.client.patch(url, {"status": "todo"}).json()
        self.assertIsNone(reopened["completed_at"])
        self.assertEqual(reopened["board_list"], archived)

    def test_legacy_bulk_writes_reuse_lists_and_allow_project_cascade(self):
        custom = self.add_list("Custom")
        Task.objects.bulk_create([Task(project=self.project, title=name) for name in ("A", "B")])
        self.assertEqual(Task.objects.filter(board_list_id=custom).count(), 2)
        Task.objects.filter(project=self.project).update(status="done")
        self.assertEqual(Task.objects.filter(board_list_id=custom, status="done").count(), 2)
        self.assertEqual(self.project.board_lists.count(), 1)
        self.project.delete()
        self.assertFalse(BoardList.objects.exists())


class BoardListMigrationTests(TransactionTestCase):
    def test_intermediate_states_become_open_without_moving_tasks_or_adding_history(self):
        user = get_user_model().objects.create_user(email="old-board@example.com")
        workspace = Workspace.objects.create(name="Legacy workflow")
        WorkspaceMembership.objects.create(workspace=workspace, user=user, role="owner")
        project = create_project(workspace=workspace, created_by=user, name="Legacy")
        previous = [("tasks", "0010_project_board_lists")]
        executor = MigrationExecutor(connection)
        latest = executor.loader.graph.leaf_nodes()
        try:
            executor.migrate(previous)
            models = executor.loader.project_state(previous).apps
            legacy = models.get_model("tasks", "Task")
            with connection.cursor() as cursor:
                cursor.execute(
                    "ALTER TRIGGER tasks_assign_board_list_trigger ON tasks_task "
                    "RENAME TO task_assign_board_list"
                )
            for index, state in enumerate(("in_progress", "in_review", "done")):
                legacy.objects.create(project_id=project.pk, assignee_id=user.pk, title=state,
                                      status=state, position=index)
            fields = ("id", "board_list_id", "position", "completed_at", "updated_at")
            before = list(legacy.objects.order_by("pk").values_list(*fields))
            history = list(TaskStatusHistory.objects.order_by("pk").values_list("pk", "changed_at"))
        finally:
            MigrationExecutor(connection).migrate(latest)
        self.assertEqual(list(Task.objects.order_by("pk").values_list(*fields)), before)
        self.assertEqual(list(TaskStatusHistory.objects.order_by("pk").values_list("pk", "changed_at")), history)
        self.assertEqual(Task.objects.filter(status="todo").count(), 2)
        self.assertEqual(Task.objects.filter(status="done").count(), 1)
        self.assertEqual(project.board_lists.count(), 3)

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
        self.assertEqual(list(project.board_lists.values_list("name", "position", "is_default")), [
            ("To Do", 0, True), ("Done", 1, True),
        ])
        self.assertEqual(list(Task.objects.order_by("pk").values_list(*fields)), before)
        self.assertEqual(list(TaskStatusHistory.objects.order_by("pk").values()), history)
        self.assertEqual(list(project.board_lists.first().tasks.order_by("position").values_list("title", flat=True)),
                         ["C", "B"])
