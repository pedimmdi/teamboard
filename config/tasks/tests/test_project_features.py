from tempfile import TemporaryDirectory
from datetime import datetime, timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from rest_framework.test import APITestCase

from background.execution import perform
from background.models import BackgroundJob
from comments.storage import attachment_storage
from projects.models import ProjectMembership
from projects.services import create_project
from tasks.models import Task, TaskAttachment
from workspaces.models import Workspace, WorkspaceMembership


class ProjectFeaturesTests(APITestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user(email="feature-owner@example.com")
        self.member = get_user_model().objects.create_user(email="feature-member@example.com")
        self.workspace = Workspace.objects.create(name="Project features")
        WorkspaceMembership.objects.create(workspace=self.workspace, user=self.owner, role="owner")
        WorkspaceMembership.objects.create(workspace=self.workspace, user=self.member, role="member")
        self.project = create_project(workspace=self.workspace, created_by=self.owner, name="Project")
        self.client.force_authenticate(self.owner)
        self.tasks = f"/api/v1/workspaces/{self.workspace.slug}/projects/{self.project.pk}/tasks/"
        self.task = self.create_task("Initial")
        self.attachments = f"{self.tasks}{self.task}/attachments/"
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        settings = override_settings(COMMENT_ATTACHMENT_ROOT=directory.name)
        settings.enable()
        self.addCleanup(settings.disable)
        self.storage = attachment_storage()

    def create_task(self, title, **values):
        response = self.client.post(self.tasks, {"title": title, "assignee": self.owner.pk, **values}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.json()["id"]

    def upload(self, *files):
        return self.client.post(self.attachments, {"files": files}, format="multipart")

    def test_multiple_files_are_private_and_scoped_to_their_task(self):
        response = self.upload(SimpleUploadedFile("طرح.txt", b"private"), SimpleUploadedFile("budget.csv", b"a,b"))
        self.assertEqual(response.status_code, 201, response.data)
        items = response.json()
        self.assertEqual([item["filename"] for item in items], ["طرح.txt", "budget.csv"])
        self.assertNotIn("storage_key", items[0])
        self.assertTrue(items[0]["can_delete"])
        self.assertEqual(self.client.get(self.attachments).json(), items)
        url = self.attachments + items[0]["id"] + "/"
        download = self.client.get(url)
        self.assertEqual(b"".join(download.streaming_content), b"private")
        self.assertEqual(download["Cache-Control"], "private, no-store")
        self.assertEqual(download["X-Content-Type-Options"], "nosniff")
        self.assertIn("attachment", download["Content-Disposition"])
        other = self.create_task("Other")
        self.assertEqual(self.client.get(url.replace(self.task, other)).status_code, 404)
        self.assertEqual(self.client.delete(url.replace(self.task, other)).status_code, 404)
        self.client.force_authenticate(self.member)
        for path in (url, self.attachments, self.tasks + "board/", self.tasks + "gantt/"):
            self.assertEqual(self.client.get(path).status_code, 404)
        ProjectMembership.objects.create(project=self.project, user=self.member, role="member")
        self.assertFalse(self.client.get(self.attachments).json()[0]["can_delete"])
        self.assertEqual(self.client.delete(url).status_code, 403)
        own = self.upload(SimpleUploadedFile("own.txt", b"ok")).json()[0]
        self.assertEqual(self.client.delete(self.attachments + own["id"] + "/").status_code, 204)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_invalid_or_failed_batch_does_not_leave_partial_files(self):
        for invalid in [SimpleUploadedFile("bad.png", b"not png"), SimpleUploadedFile("bad.exe", b"ok"),
                        SimpleUploadedFile("bad.txt", b"\xff"), SimpleUploadedFile("bad.txt", b"x" * 5242881)]:
            response = self.upload(SimpleUploadedFile("valid.txt", b"ok"), invalid)
            self.assertEqual(response.status_code, 400)
        with patch("tasks.api.v1.attachments.TaskAttachment.objects.bulk_create", side_effect=OSError):
            with self.assertRaises(OSError):
                self.upload(SimpleUploadedFile("a.txt", b"1"), SimpleUploadedFile("b.txt", b"2"))
        self.assertFalse(TaskAttachment.objects.exists())
        self.assertEqual(self.storage.listdir("uploads")[1], [])

    def test_storage_permission_failure_returns_retryable_error_and_rolls_back_batch(self):
        save = self.storage.save
        with patch("tasks.api.v1.attachments.attachment_storage", return_value=self.storage), \
                patch.object(self.storage, "save", side_effect=[save("uploads/first", SimpleUploadedFile("first.txt", b"1")),
                                                              PermissionError("private path")]):
            response = self.upload(SimpleUploadedFile("a.txt", b"1"), SimpleUploadedFile("b.txt", b"2"))
        self.assertEqual(response.status_code, 503)
        self.assertIn("File storage is unavailable", response.json()["detail"])
        self.assertFalse(TaskAttachment.objects.exists())
        self.assertEqual(self.storage.listdir("uploads")[1], [])

    def test_task_deletion_queues_cleanup_and_protects_live_files(self):
        self.upload(SimpleUploadedFile("a.txt", b"1"))
        key = TaskAttachment.objects.get().storage_key
        job = BackgroundJob(kind=BackgroundJob.Kind.COMMENT_FILE, payload={"key": key})
        perform(job)
        self.assertTrue(self.storage.exists(key))
        self.client.delete(self.tasks + self.task + "/")
        perform(BackgroundJob.objects.get(kind=BackgroundJob.Kind.COMMENT_FILE, payload={"key": key}))
        self.assertFalse(self.storage.exists(key))

    def test_dependencies_are_bidirectional_editable_and_scoped_to_the_project(self):
        link = {"task_id": self.task, "direction": "blocked_by"}
        second = self.create_task("Second", dependencies=[link], due_date="2026-03-14")
        third = self.create_task("Third", due_date="2026-03-15")
        url = self.tasks + second + "/"
        first_url = self.tasks + self.task + "/"
        self.assertEqual(self.client.get(url).json()["dependencies"], [{**link, "kind": "FS", "title": "Initial"}])
        self.assertEqual(self.client.get(first_url).json()["dependencies"], [
            {"task_id": second, "title": "Second", "kind": "FS", "direction": "blocking"},
        ])
        other = {"task_id": third, "direction": "blocking", "kind": "SS"}
        response = self.client.patch(url, {"dependencies": [{**link, "kind": "FF"}, other]}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get(first_url).json()["dependencies"][0]["kind"], "FF")
        self.assertEqual(self.client.get(self.tasks + third + "/").json()["dependencies"][0]["direction"], "blocked_by")
        for invalid in [
            [link, link], [{**link, "task_id": second}], [{**link, "kind": "XX"}],
            [{"task_id": self.task}], [{"direction": "blocking"}],
        ]:
            with self.subTest(invalid=invalid):
                self.assertEqual(self.client.patch(url, {"dependencies": invalid}, format="json").status_code, 400)
        cycle = {"task_id": third, "direction": "blocked_by", "kind": "SF"}
        existing = {"task_id": second, "direction": "blocking"}
        response = self.client.patch(first_url, {"title": "Bad", "dependencies": [cycle, existing]}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get(first_url).json()["title"], "Initial")
        foreign = create_project(workspace=self.workspace, created_by=self.owner, name="Other")
        foreign_task = Task.objects.create(project=foreign, title="Other", assignee=self.owner)
        self.assertEqual(self.client.patch(url, {
            "dependencies": [{**link, "task_id": str(foreign_task.pk)}],
        }, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"dependencies": []}, format="json").status_code, 200)
        self.assertEqual(self.client.get(first_url).json()["dependencies"], [])
        self.assertEqual(self.client.get(self.tasks + third + "/").json()["dependencies"], [])

    def test_gantt_returns_only_visible_edges_and_checklist_counts(self):
        source = self.create_task("Source", due_date="2026-03-11", checklist=["one", "two"])
        task = Task.objects.get(pk=source)
        task.checklist.filter(title="one").update(completed=True)
        target = self.create_task("Target", due_date="2026-03-12", dependencies=[
            {"task_id": source, "direction": "blocked_by", "kind": "SF"},
            {"task_id": self.task, "direction": "blocking"},
        ])
        data = self.client.get(self.tasks + "gantt/", {"start": "2026-03-01", "end": "2026-03-30"}).json()
        self.assertEqual(data["dependencies"], [{"predecessor": source, "successor": target, "kind": "SF"}])
        row = next(row for row in data["results"] if row["id"] == source)
        self.assertEqual((row["checklist_count"], row["checklist_completed"]), (2, 1))
        self.client.delete(self.tasks + source + "/")
        self.assertEqual(len(self.client.get(self.tasks + target + "/").json()["dependencies"]), 1)

    def test_gantt_date_bounds_milestones_unscheduled_and_partial_updates(self):
        span = self.create_task("Span", start_date="2026-03-01", due_date="2026-04-02")
        milestone = self.create_task("Milestone", due_date="2026-03-30", status="done")
        start = self.create_task("Start", start_date="2026-03-12")
        self.create_task("Later", due_date="2026-04-01")
        endpoint = self.tasks + "gantt/"
        query = {"start": "2026-03-12", "end": "2026-03-30"}
        data = self.client.get(endpoint, query).json()
        self.assertEqual((data["total"], data["completed"]), (5, 1))
        self.assertEqual({row["id"] for row in data["results"]}, {span, milestone, start})
        self.assertNotIn("description", data["results"][0])
        self.assertNotIn("unscheduled", data)
        self.assertEqual(self.client.get(endpoint, {**query, "status": "done"}).json()["count"], 1)
        self.assertEqual(self.client.get(endpoint, {**query, "end": "2027-01-01"}).status_code, 400)
        url = self.tasks + span + "/"
        self.assertEqual(self.client.patch(url, {"due_date": "2026-02-28"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"start_date": "2026-04-03"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"start_date": None}, format="json").json()["due_date"], "2026-04-02")

    def test_overdue_filter_uses_account_midnight_in_list_and_board(self):
        self.create_task("Deadline", due_date="2026-03-20")
        instant = datetime(2026, 3, 20, 22, tzinfo=timezone.utc)
        with patch("accounts.dates.timezone.now", return_value=instant):
            for zone, expected in [("UTC", 0), ("Asia/Tehran", 1)]:
                self.owner.profile.time_zone = zone
                self.owner.profile.save(update_fields=["time_zone"])
                self.assertEqual(self.client.get(self.tasks, {"overdue": "true"}).json()["count"], expected)
                self.assertEqual(self.client.get(self.tasks + "board/", {"overdue": "true"}).json()[0]["count"], expected)

    def test_snapshot_matches_filtered_first_pages_and_includes_empty_lists(self):
        column = Task.objects.get(pk=self.task).board_list
        self.project.board_lists.create(name="Empty", position=1)
        for i in range(7):
            self.create_task(f"Visible {i}", board_list=str(column.pk))
        filters = {"search": "Visible", "status": "todo"}
        rows = self.client.get(self.tasks + "board/", filters).json()
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1]["count"], 0)
        self.assertEqual(rows[0]["count"], 7)
        page = self.client.get(self.tasks, {**filters, "board_list": column.pk, "page_size": 4, "ordering": "position"})
        cards = rows[0]["results"]
        self.assertEqual(len(cards), 4)
        self.assertNotIn("description", cards[0])
        self.assertNotIn("checklist", cards[0])
        self.assertEqual(cards, [{key: task[key] for key in cards[0]} for task in page.json()["results"]])
        self.assertEqual(self.client.get(self.tasks + "board/", {"status": "invalid"}).status_code, 400)

    def test_board_ordering_matches_paginated_tasks_and_keeps_manual_positions(self):
        column = Task.objects.get(pk=self.task).board_list
        for i, title in enumerate(["Zulu", "bravo", "Alpha", "delta", "Charlie", "echo"]):
            self.create_task(
                title, board_list=str(column.pk), priority="high" if i % 2 else "low",
                due_date=f"2026-03-0{6 - i}" if i < 5 else None,
                status="done" if i % 2 else "todo",
            )
        snapshot = self.tasks + "board/"
        manual = self.client.get(snapshot).json()[0]["results"]
        for ordering in ("position", "title", "-title", "due_date", "-due_date", "-priority", "status", "-updated_at"):
            with self.subTest(ordering=ordering):
                result = self.client.get(snapshot, {"ordering": ordering}).json()[0]
                page = self.client.get(self.tasks, {"ordering": ordering, "board_list": column.pk, "page_size": 4})
                self.assertEqual(result["count"], 7)
                self.assertEqual([task["id"] for task in result["results"]],
                                 [task["id"] for task in page.json()["results"]])
        self.assertEqual(self.client.get(snapshot).json()[0]["results"], manual)
        self.assertEqual(self.client.get(snapshot, {"ordering": "assignee__email"}).status_code, 400)
        titles = self.client.get(snapshot, {"ordering": "title"}).json()[0]["results"]
        self.assertEqual([task["title"] for task in titles], ["Alpha", "bravo", "Charlie", "delta"])
