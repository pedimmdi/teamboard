"""Reproducible read benchmarks on disposable, rolled-back fixtures."""
import json
from collections import Counter
from datetime import timedelta
from math import isfinite
from statistics import median
from time import perf_counter
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from projects.models import Project, ProjectMembership
from tasks.models import Task
from workspaces.models import Workspace, WorkspaceMembership


class QueryTimings:
    def __init__(self, slow_ms, slow_selects):
        self.shapes = Counter()
        self.slow_count = 0
        self.max_ms = 0.0
        self.slow_ms = slow_ms
        self.slow_selects = slow_selects

    def __call__(self, execute, sql, params, many, context):
        start = perf_counter()
        result = execute(sql, params, many, context)
        elapsed = (perf_counter() - start) * 1000
        self.shapes[sql] += 1
        self.max_ms = max(self.max_ms, elapsed)
        if elapsed >= self.slow_ms:
            self.slow_count += 1
            if self.slow_selects is not None and not many and sql.lstrip().upper().startswith("SELECT"):
                previous = self.slow_selects.get(sql)
                if previous is None or elapsed > previous[0]:
                    self.slow_selects[sql] = (elapsed, params)
        return result


class Command(BaseCommand):
    help = "Benchmark unchanged authenticated read endpoints using temporary PostgreSQL fixtures; all fixture rows roll back."
    def add_arguments(self, parser):
        parser.add_argument("--explain", action="store_true")
        parser.add_argument("--slow-query-ms", type=float, default=100, help="Report SQL executions at or above this duration in milliseconds.")
        parser.add_argument("--extended", action="store_true", help="Include tasks, dashboard, comments, chat and notification reads.")
        parser.add_argument("--tasks", type=int, default=1000)
        parser.add_argument("--projects", type=int, default=10)
        parser.add_argument("--repeats", type=int, default=5)

    def handle(self, *args, **options):
        count, project_count, repeats = options["tasks"], options["projects"], options["repeats"]
        slow_ms = options["slow_query_ms"]
        if not 1 <= count <= 20000 or not 1 <= project_count <= 100 or not 1 <= repeats <= 20:
            raise CommandError("Use 1–20000 tasks, 1–100 projects and 1–20 repeats.")
        if not isfinite(slow_ms) or slow_ms < 0:
            raise CommandError("Use a finite, nonnegative --slow-query-ms value.")
        with transaction.atomic(), override_settings(ALLOWED_HOSTS=["testserver"]):
            actor = get_user_model().objects.create_user(email=f"benchmark-{uuid4().hex}@example.invalid")
            workspace = Workspace.objects.create(name="Temporary benchmark")
            WorkspaceMembership.objects.create(workspace=workspace, user=actor, role="owner")
            projects = []
            for index in range(project_count):
                project = Project.objects.create(workspace=workspace, name=f"Benchmark {index}", created_by=actor)
                ProjectMembership.objects.create(project=project, user=actor, role="manager")
                projects.append(project)
            today = timezone.now().date()
            Task.objects.bulk_create([
                Task(project=projects[index % project_count], assignee=actor, title=f"Task {index}",
                     status=Task.Status.values[index % len(Task.Status)], priority=Task.Priority.values[index % 4],
                     due_date=today + timedelta(days=index % 365))
                for index in range(count)
            ], batch_size=500)
            # Newly inserted, uncommitted fixtures otherwise inherit statistics
            # from the tiny live dataset and produce misleading nested-loop plans.
            benchmark_tables = ("tasks_task", "tasks_taskstatushistory", "projects_project", "projects_projectmembership", "workspaces_workspacemembership")
            with connection.cursor() as cursor:
                for table in benchmark_tables:
                    cursor.execute("ANALYZE " + table)
            client = APIClient()
            client.force_authenticate(actor)
            base = f"/api/v1/workspaces/{workspace.slug}/"
            extended_paths = {}
            if options.get("extended"):
                from comments.models import Comment
                from chats.models import ChatMessage
                from chats.services import get_or_create_project_chat
                from notifications.models import Notification
                from tasks.models import TaskReminder
                task = Task.objects.filter(project=projects[0]).first()
                Comment.objects.bulk_create([Comment(task=task, author=actor, body=f"Benchmark comment {index}") for index in range(100)])
                room = get_or_create_project_chat(workspace_slug=workspace.slug, project_id=projects[0].pk, actor=actor)
                ChatMessage.objects.bulk_create([ChatMessage(conversation=room, sender=actor, content=f"Benchmark message {index}") for index in range(100)])
                Notification.objects.bulk_create([Notification(recipient=actor, event_type="task_updated", workspace=workspace, project=projects[0], task=task, deduplication_key=f"benchmark:{uuid4().hex}") for _ in range(100)])
                TaskReminder.objects.bulk_create([TaskReminder(task=task, recipient=actor, kind="absolute", run_at=timezone.now()+timedelta(days=index+1)) for index in range(3)])
                task_path = base + f"projects/{projects[0].pk}/tasks/"
                extended_paths = {
                    "task_list": (task_path, {}),
                    "dashboard": (base + "dashboard/", {}),
                    "comments": (task_path + f"{task.pk}/comments/", {}),
                    "chat_messages": (base + f"chats/{room.pk}/messages/", {}),
                    "chat_unread": (base + "chats/unread/", {}),
                    "notifications": ("/api/v1/notifications/", {}),
                    "notification_count": ("/api/v1/notifications/unread-count/", {}),
                }
            start = timezone.now().replace(hour=0, minute=0, second=0, microsecond=0)
            paths = {
                "projects": (base + "projects/", {}),
                "report_history_90d": (base + "reports/history/", {"period": "90d", "granularity": "day"}),
                "report_workload": (base + "reports/workload/", {}),
                "project_ranking": (base + "reports/projects/", {}),
                "calendar_timeline_7d": (base + "calendar/timeline/", {"start": start.isoformat(), "end": (start + timedelta(days=7)).isoformat()}),
            }
            paths.update(extended_paths)
            result = {"fixture_tasks": count, "fixture_projects": project_count, "repeats": repeats,
                      "cache": "disabled", "slow_query_threshold_ms": slow_ms, "endpoints": {}}
            for name, (path, query) in paths.items():
                timings, samples = [], []
                slow_selects = {} if options["explain"] else None
                for _ in range(repeats):
                    sample = QueryTimings(slow_ms, slow_selects)
                    with connection.execute_wrapper(sample):
                        begin = perf_counter()
                        response = client.get(path, query)
                        timings.append((perf_counter() - begin) * 1000)
                    if response.status_code != 200:
                        raise CommandError(f"{name} returned {response.status_code}; benchmark aborted")
                    samples.append(sample)
                result["endpoints"][name] = {
                    "median_ms": round(median(timings), 2),
                    "max_ms": round(max(timings), 2),
                    "queries": max(sample.shapes.total() for sample in samples),
                    "max_repeated_query_shape": max(max(sample.shapes.values(), default=0) for sample in samples),
                    "max_query_ms": round(max(sample.max_ms for sample in samples), 2),
                    "slow_queries": sum(sample.slow_count for sample in samples),
                }
                if slow_selects is not None:
                    slow = []
                    for sql, (_, params) in slow_selects.items():
                        with connection.cursor() as cursor:
                            cursor.execute("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + sql, params)
                            plan = cursor.fetchone()[0][0]
                        nodes = []
                        def summarize(node):
                            nodes.append({key: node[key] for key in ("Node Type", "Actual Total Time", "Actual Rows", "Actual Loops", "Index Name", "Relation Name") if key in node})
                            for child in node.get("Plans", []):
                                summarize(child)
                        summarize(plan["Plan"])
                        slow.append(nodes)
                    result["endpoints"][name]["slow_plans"] = slow

            transaction.set_rollback(True)
        # Restore planner statistics for the real dataset after fixture rollback.
        with connection.cursor() as cursor:
            for table in benchmark_tables:
                cursor.execute("ANALYZE " + table)
        self.stdout.write(json.dumps(result, indent=2))
