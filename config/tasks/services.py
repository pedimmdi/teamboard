from datetime import date, datetime
from itertools import count
from uuid import UUID

from django.db import models, transaction
from django.db.models import Max, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from notifications.events import (
    notify_task_assigned,
    notify_task_updated,
)
from projects.access import get_project_membership_or_404
from projects.models import Project, ProjectMembership
from tasks.models import BoardList, ChecklistItem, Task, TaskDependency
from workspaces.models import Workspace


TASK_MANAGER_ROLES = {ProjectMembership.Role.MANAGER}


def _lock_project(*, project_id):
    """
    Lock the workspace first, then the project.

    This follows the locking order used by project services.
    """
    project_workspace_id = get_object_or_404(
        Project.objects.only("workspace_id"),
        pk=project_id,
    ).workspace_id

    workspace = get_object_or_404(
        Workspace.objects.select_for_update(),
        pk=project_workspace_id,
    )

    project = get_object_or_404(
        Project.objects.select_for_update(),
        pk=project_id,
        workspace=workspace,
    )

    return project


def _validate_assignee(*, project, assignee):
    """
    An assignee must be an active member of the project
    and its workspace.
    """
    if assignee is None:
        raise ValidationError({"assignee": "Assignee is required."})

    is_project_member = ProjectMembership.objects.filter(
        project=project,
        user=assignee,
        project__workspace__memberships__user=assignee,
    ).exists()

    if not is_project_member:
        raise ValidationError({
            "assignee": (
                "Assignee must be a member of this project "
                "and its workspace."
            )
        })


def _lock_board_for_manager(project, actor):
    project = _lock_project(project_id=project.pk)
    get_project_membership_or_404(
        project_id=project.pk, user=actor, roles=TASK_MANAGER_ROLES,
    )
    return project


def _append_board_list(*, project, name, is_default=False):
    last = project.board_lists.aggregate(last=Max("position"))["last"]
    return BoardList.objects.create(
        project=project, name=name, is_default=is_default,
        position=0 if last is None else last + 1,
    )


@transaction.atomic
def create_board_list(*, project, actor, name):
    project = _lock_board_for_manager(project, actor)
    return _append_board_list(project=project, name=name)


@transaction.atomic
def create_board_lists(*, project, actor, names):
    project = _lock_board_for_manager(project, actor)
    last = project.board_lists.aggregate(last=Max("position"))["last"]
    start = 0 if last is None else last + 1
    return BoardList.objects.bulk_create([
        BoardList(project=project, name=name, position=position)
        for position, name in enumerate(names, start)
    ])


@transaction.atomic
def rename_board_list(*, project, actor, list_id, name):
    project = _lock_board_for_manager(project, actor)
    column = get_object_or_404(project.board_lists, pk=list_id)
    column.name = name
    column.is_default = False
    column.save(update_fields=["name", "is_default"])
    return column


@transaction.atomic
def move_board_list(*, project, actor, list_id, before_list, name=None):
    """Resolve the drop against the current order, under the lock used for all board writes."""
    project = _lock_board_for_manager(project, actor)
    columns = list(project.board_lists.select_for_update())
    by_id = {column.pk: column for column in columns}
    if list_id not in by_id or (before_list is not None and before_list not in by_id):
        raise Http404
    if list_id == before_list:
        raise ValidationError({"before_list": "A list cannot be placed before itself."})

    moved = by_id[list_id]
    if name is not None:
        moved.name = name
        moved.is_default = False
        moved.save(update_fields=["name", "is_default"])
    columns.remove(moved)
    target = len(columns) if before_list is None else columns.index(by_id[before_list])
    columns.insert(target, moved)
    changes = [(index, column) for index, column in enumerate(columns) if column.position != index]
    if changes:
        # The project/position constraint is checked per row. Reserve unused
        # positions outside the final range first, even if deletions left gaps.
        occupied = {column.position for column in columns}
        spare = (position for position in count(len(columns)) if position not in occupied)
        changed = [column for _, column in changes]
        for column in changed:
            column.position = next(spare)
        BoardList.objects.bulk_update(changed, ["position"])
        for index, column in changes:
            column.position = index
        BoardList.objects.bulk_update(changed, ["position"])
    return columns


@transaction.atomic
def delete_board_list(*, project, actor, list_id):
    project = _lock_board_for_manager(project, actor)
    column = get_object_or_404(project.board_lists, pk=list_id)
    if column.tasks.exists():
        raise ValidationError({"board_list": "Move the tasks out of this list before deleting it."})
    column.delete()


def _resolve_board_list(*, project, board_list, status, task=None):
    if board_list is not None:
        column = get_object_or_404(project.board_lists, pk=board_list)
    elif task is not None:
        column = task.board_list
    else:
        column = project.board_lists.first() or _append_board_list(
            project=project, name="Tasks", is_default=True,
        )
    if status is None:
        status = task.status if task else Task.Status.TODO
    return column.pk, status


def _next_task_position(board_list_id):
    last = Task.objects.filter(board_list_id=board_list_id).aggregate(last=Max("position"))["last"]
    return 0 if last is None else last + 1


def _compact_task_positions(board_list_id):
    """
    Reassign consecutive positions within a board list.

    Caller must hold the project lock inside a transaction.
    """
    tasks = Task.objects.filter(board_list_id=board_list_id).only("position").order_by("position", "pk")

    _save_task_positions(tasks)


def _save_task_positions(tasks):
    changed_tasks = []

    for index, task in enumerate(tasks):
        if task.position != index:
            task.position = index
            changed_tasks.append(task)

    if changed_tasks:
        Task.objects.bulk_update(
            changed_tasks,
            ["position"],
        )


def _validate_schedule(start_date, due_date):
    for field, value in (("start_date", start_date), ("due_date", due_date)):
        if value is not None and (isinstance(value, datetime) or not isinstance(value, date)):
            label = "Start" if field == "start_date" else "Due"
            raise ValidationError({field: f"{label} date must be a valid date."})
    if start_date and due_date and start_date > due_date:
        raise ValidationError({"start_date": "Start date must be on or before the due date."})


def _validate_task_fields(
    *,
    title,
    description,
    status,
    priority,
):
    if not isinstance(title, str):
        raise ValidationError({
            "title": "Title must be a string."
        })

    title = title.strip()

    if not title:
        raise ValidationError({
            "title": "Task title cannot be empty."
        })

    if len(title) > 200:
        raise ValidationError({
            "title": "Task title cannot exceed 200 characters."
        })

    if not isinstance(description, str):
        raise ValidationError({
            "description": "Description must be a string."
        })

    if len(description) > 10000:
        raise ValidationError({
            "description": (
                "Description cannot exceed 10000 characters."
            )
        })

    if status not in Task.Status.values:
        raise ValidationError({
            "status": "Invalid task status."
        })

    if priority not in Task.Priority.values:
        raise ValidationError({
            "priority": "Invalid task priority."
        })

    return title


def _set_collaborators(task, collaborators):
    ids = {user.pk for user in collaborators}
    if task.assignee_id in ids or len(ids) != len(collaborators):
        raise ValidationError({"collaborators": "Choose distinct members other than the assignee."})
    eligible = ProjectMembership.objects.filter(
        project_id=task.project_id, user_id__in=ids,
        project__workspace__memberships__user_id=models.F("user_id"),
    ).values_list("user_id", flat=True)
    if set(eligible) != ids:
        raise ValidationError({"collaborators": "Choose project members."})
    previous = set(task.collaborators.values_list("pk", flat=True))
    task.collaborators.set(collaborators)
    task.followers.remove(*ids)
    return [member for member in collaborators if member.pk not in previous]


def _set_dependencies(task, dependencies):
    """Replace the incident edges while the caller holds the project write lock."""
    incoming, outgoing = set(), set()
    proposed = []
    for item in dependencies:
        other = item["task_id"]
        if other == task.pk:
            raise ValidationError({"dependencies": "A task cannot depend on itself."})
        if other in incoming or other in outgoing:
            raise ValidationError({"dependencies": "This task is already linked."})
        if item["direction"] == "blocked_by":
            incoming.add(other)
            source, target = other, task.pk
        else:
            outgoing.add(other)
            source, target = task.pk, other
        proposed.append(TaskDependency(
            predecessor_id=source, successor_id=target, kind=item.get("kind", TaskDependency.Kind.FS),
        ))
    related = incoming | outgoing
    if Task.objects.filter(project_id=task.project_id, pk__in=related).count() != len(related):
        raise ValidationError({"dependencies": "Choose tasks from this project."})

    incident = Q(predecessor=task) | Q(successor=task)
    if incoming and outgoing:
        # A new cycle must pass through this task. Search from its successors
        # to its predecessors, ignoring the edges being replaced.
        graph = {}
        edges = TaskDependency.objects.filter(predecessor__project_id=task.project_id).exclude(incident)
        for source, target in edges.values_list("predecessor_id", "successor_id"):
            graph.setdefault(source, []).append(target)
        pending = list(outgoing)
        visited = set()
        while pending:
            node = pending.pop()
            if node in incoming:
                raise ValidationError({"dependencies": "This dependency would create a cycle."})
            if node not in visited:
                visited.add(node)
                pending.extend(graph.get(node, ()))

    TaskDependency.objects.filter(incident).delete()
    TaskDependency.objects.bulk_create(proposed)


@transaction.atomic
def create_task(
    *,
    project,
    actor,
    title,
    description="",
    status=None,
    board_list=None,
    priority=Task.Priority.MEDIUM,
    assignee=None,
    start_date=None,
    due_date=None,
    collaborators=(),
    checklist=(),
    dependencies=(),
):
    project = _lock_project(project_id=project.pk)

    get_project_membership_or_404(
        project_id=project.pk,
        user=actor,
    )

    board_list_id, status = _resolve_board_list(
        project=project, board_list=board_list, status=status,
    )
    title = _validate_task_fields(
        title=title,
        description=description,
        status=status,
        priority=priority,
    )

    if assignee is None:
        membership = (ProjectMembership.objects.filter(
            project=project, role=ProjectMembership.Role.MANAGER,
            project__workspace__memberships__user_id=models.F("user_id"),
        ).select_related("user").order_by("user_id").first())
        assignee = membership.user if membership else None

    _validate_assignee(
        project=project,
        assignee=assignee,
    )

    _validate_schedule(start_date, due_date)

    task = Task.objects.create(
        project=project,
        board_list_id=board_list_id,
        title=title,
        description=description,
        status=status,
        priority=priority,
        assignee=assignee,
        created_by=actor,
        start_date=start_date,
        due_date=due_date,
        position=_next_task_position(board_list_id),
    )

    if collaborators:
        _set_collaborators(task, collaborators)
    ChecklistItem.objects.bulk_create([ChecklistItem(task=task, title=title) for title in checklist])
    if dependencies:
        _set_dependencies(task, dependencies)

    if collaborators:
        notify_task_assigned(task=task, actor=actor, collaborators=collaborators)
    if task.assignee_id is not None:
        notify_task_assigned(
            task=task,
            actor=actor,
        )

    task.refresh_from_db(fields=["completed_at"])
    return task


@transaction.atomic
def update_task(
    *,
    task,
    actor,
    title=None,
    description=None,
    status=None,
    board_list=None,
    priority=None,
    start_date=None,
    update_start_date=False,
    due_date=None,
    update_due_date=False,
    assignee=None,
    update_assignee=False,
    collaborators=None,
    dependencies=None,
):
    project = _lock_project(project_id=task.project_id)

    get_project_membership_or_404(
        project_id=project.pk,
        user=actor,
    )

    task = get_object_or_404(
        Task.objects.select_for_update(),
        pk=task.pk,
        project=project,
    )

    new_title = task.title if title is None else title
    new_description = (
        task.description
        if description is None
        else description
    )
    destination_id, new_status = _resolve_board_list(
        project=project, board_list=board_list, status=status, task=task,
    )
    new_priority = (
        task.priority
        if priority is None
        else priority
    )

    new_title = _validate_task_fields(
        title=new_title,
        description=new_description,
        status=new_status,
        priority=new_priority,
    )

    changed_fields = []

    for field_name, new_value in (
        ("title", new_title),
        ("description", new_description),
        ("status", new_status),
        ("priority", new_priority),
    ):
        if getattr(task, field_name) != new_value:
            changed_fields.append(field_name)

    if update_start_date or update_due_date:
        _validate_schedule(
            start_date if update_start_date else task.start_date,
            due_date if update_due_date else task.due_date,
        )
        if update_start_date and task.start_date != start_date:
            changed_fields.append("start_date")
            task.start_date = start_date
        if update_due_date and task.due_date != due_date:
            changed_fields.append("due_date")
            task.due_date = due_date

    old_assignee_id = task.assignee_id

    if update_assignee:
        _validate_assignee(
            project=project,
            assignee=assignee,
        )
        task.assignee = assignee

    assignee_changed = (
        update_assignee
        and task.assignee_id != old_assignee_id
    )

    source_id = task.board_list_id
    if destination_id != source_id:
        task.board_list_id = destination_id
        task.position = _next_task_position(destination_id)

    task.title = new_title
    task.description = new_description
    task.status = new_status
    task.priority = new_priority

    task.save()
    if dependencies is not None:
        _set_dependencies(task, dependencies)
        changed_fields.append("dependencies")
    if collaborators is not None:
        added = _set_collaborators(task, collaborators)
        if added:
            notify_task_assigned(task=task, actor=actor, collaborators=added)
    from tasks.reminders import sync_task_reminders
    sync_task_reminders(task)

    if destination_id != source_id:
        _compact_task_positions(source_id)

    if assignee_changed and task.assignee_id is not None:
        notify_task_assigned(
            task=task,
            actor=actor,
        )

    if destination_id != source_id:
        changed_fields.append("board_list")
    if changed_fields:
        notify_task_updated(
            task=task,
            actor=actor,
            changed_fields=changed_fields,
            include_assignee=not assignee_changed,
        )

    task.refresh_from_db(fields=["completed_at"])
    return task


@transaction.atomic
def delete_task(*, task, actor):
    project = _lock_project(project_id=task.project_id)

    get_project_membership_or_404(
        project_id=project.pk,
        user=actor,
        roles=TASK_MANAGER_ROLES,
    )

    task = get_object_or_404(
        Task.objects.select_for_update(),
        pk=task.pk,
        project=project,
    )

    source_id = task.board_list_id

    task.delete()

    _compact_task_positions(source_id)


@transaction.atomic
def move_task(*, task, actor, board_list, position=None, before_task=None, placement=None):
    project = _lock_project(project_id=task.project_id)

    get_project_membership_or_404(
        project_id=project.pk,
        user=actor,
    )

    task = get_object_or_404(
        Task.objects.select_for_update(),
        pk=task.pk,
        project=project,
    )

    source_id = task.board_list_id
    if board_list is None:
        raise ValidationError({"board_list": "Provide a destination list."})

    if sum(value is not None for value in (position, before_task, placement)) != 1:
        raise ValidationError("Provide exactly one of position, before_task, or placement.")
    if position is not None:
        if isinstance(position, bool) or not isinstance(position, int):
            raise ValidationError({"position": "Position must be an integer."})
        if position < 0:
            raise ValidationError({"position": "Position must be non-negative."})
    if placement is not None and placement not in ("first", "last"):
        raise ValidationError({"placement": "Invalid placement."})

    # All task writes acquire this project's lock. Resolve the anchor here,
    # rather than trusting a position read by the browser before the move.
    anchor = None
    if before_task is not None:
        try:
            anchor_id = UUID(str(before_task))
        except (TypeError, ValueError, AttributeError):
            raise ValidationError({"before_task": "Invalid destination task."})
        if anchor_id == task.pk:
            raise ValidationError({"before_task": "A task cannot be placed before itself."})
        anchor = get_object_or_404(Task, pk=anchor_id, project=project)

    destination_id = get_object_or_404(project.board_lists, pk=board_list).pk
    if anchor is not None and anchor.board_list_id != destination_id:
        raise ValidationError({"before_task": "The destination task moved to another column. Refresh and try again."})

    siblings = list(
        Task.objects.filter(board_list_id=destination_id).exclude(pk=task.pk)
        .only("position").order_by("position", "pk")
    )
    if anchor is not None:
        position = next(i for i, sibling in enumerate(siblings) if sibling.pk == anchor.pk)
    elif placement is not None:
        position = 0 if placement == "first" else len(siblings)
    if position > len(siblings):
        raise ValidationError({"position": "Position is out of range."})

    task.board_list_id = destination_id
    task.position = position
    task.save(update_fields=["board_list", "position", "updated_at"])
    siblings.insert(position, task)
    _save_task_positions(siblings)
    if source_id != destination_id:
        _compact_task_positions(source_id)
    if destination_id != source_id:
        notify_task_updated(task=task, actor=actor, changed_fields=["board_list"])
    task.refresh_from_db()
    return task
