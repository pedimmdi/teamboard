from django.contrib.auth import get_user_model
from django.db.models import Case, When, Value, IntegerField, F, Window, Count
from django.db.models.functions import RowNumber
from accounts.dates import account_day
from django.shortcuts import get_object_or_404
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import generics, permissions, status, serializers
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError
from rest_framework.throttling import ScopedRateThrottle
from drf_spectacular.utils import (
    OpenApiExample,
    OpenApiParameter,
    OpenApiResponse,
    OpenApiTypes,
    extend_schema,
    extend_schema_view,
)
from projects.models import Project
from tasks.access import (
    get_task_project_access_or_404,
    get_accessible_project_tasks,
    get_task_or_404,
)
from tasks.services import (
    TASK_MANAGER_ROLES,
    create_board_list,
    create_board_lists,
    move_board_list,
    rename_board_list,
    delete_board_list,
    create_task,
    update_task,
    delete_task,
    move_task,
)
from tasks.models import BoardList, Task
from tasks.queries import filter_tasks
from .serializers import (
    BoardListSerializer,
    BoardListCreateSerializer,
    BoardListBatchSerializer,
    BoardListMoveSerializer,
    BoardListRenameSerializer,
    TaskSerializer,
    TaskCardSerializer,
    TaskCreateSerializer,
    TaskUpdateSerializer,
    TaskMoveSerializer,
)
from .pagination import TaskPageNumberPagination


class BoardListBaseView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = BoardListSerializer
    pagination_class = None

    def get_project(self):
        access = get_task_project_access_or_404(
            workspace_slug=self.kwargs["slug"],
            project_id=self.kwargs["project_id"],
            user=self.request.user,
            roles=None if self.request.method in permissions.SAFE_METHODS else TASK_MANAGER_ROLES,
        )
        return access.project


@extend_schema_view(
    get=extend_schema(
        tags=["Tasks"], summary="List project board columns", operation_id="board_lists_list",
        responses={200: BoardListSerializer(many=True)},
    ),
    post=extend_schema(
        tags=["Tasks"], summary="Add a board list", operation_id="board_lists_create",
        request=BoardListCreateSerializer, responses={201: BoardListSerializer},
    ),
)
class BoardListCreateView(BoardListBaseView):
    throttle_scope = "task_create"

    def get_throttles(self):
        return [ScopedRateThrottle()] if self.request.method == "POST" else []

    def get(self, request, *args, **kwargs):
        return Response(BoardListSerializer(self.get_project().board_lists.all(), many=True).data)

    def post(self, request, *args, **kwargs):
        project = self.get_project()
        serializer = BoardListCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        column = create_board_list(project=project, actor=request.user, **serializer.validated_data)
        return Response(BoardListSerializer(column).data, status=status.HTTP_201_CREATED)


class BoardListBatchView(BoardListBaseView):
    @extend_schema(
        request=BoardListBatchSerializer, responses={201: BoardListSerializer(many=True)},
        summary="Create a group of board lists in the supplied order",
    )
    def post(self, request, *args, **kwargs):
        project = self.get_project()
        serializer = BoardListBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        columns = create_board_lists(project=project, actor=request.user, **serializer.validated_data)
        return Response(BoardListSerializer(columns, many=True).data, status=status.HTTP_201_CREATED)


@extend_schema_view(
    patch=extend_schema(
        tags=["Tasks"], summary="Rename a board list", operation_id="board_lists_rename",
        request=BoardListRenameSerializer, responses={200: BoardListSerializer},
    ),
    delete=extend_schema(
        tags=["Tasks"], summary="Delete an empty board list", operation_id="board_lists_delete",
        responses={204: None},
    ),
)
class BoardListDetailView(BoardListBaseView):
    def patch(self, request, *args, **kwargs):
        project = self.get_project()
        serializer = BoardListRenameSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        column = rename_board_list(
            project=project, actor=request.user, list_id=kwargs["list_id"], **serializer.validated_data,
        )
        return Response(BoardListSerializer(column).data)

    def delete(self, request, *args, **kwargs):
        delete_board_list(project=self.get_project(), actor=request.user, list_id=kwargs["list_id"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class BoardListMoveView(BoardListBaseView):
    @extend_schema(
        tags=["Tasks"], summary="Reorder a project board list", operation_id="board_lists_move",
        request=BoardListMoveSerializer, responses={200: BoardListSerializer(many=True)},
    )
    def post(self, request, *args, **kwargs):
        project = self.get_project()
        serializer = BoardListMoveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        columns = move_board_list(
            project=project, actor=request.user, list_id=kwargs["list_id"], **serializer.validated_data,
        )
        return Response(BoardListSerializer(columns, many=True).data)


@extend_schema_view(
    get=extend_schema(
        tags=["Tasks"],
        summary="List project tasks",
        operation_id="tasks_list",
        parameters=[
            OpenApiParameter(
                name="board_list", type=OpenApiTypes.UUID,
                location=OpenApiParameter.QUERY, description="Filter by a single project board list.",
            ),
            OpenApiParameter(
                name="status",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                description=(
                    "Filter tasks by one or more comma-separated "
                    "statuses. Allowed values: todo, done. Example: status=todo,done."
                ),
            ),
            OpenApiParameter(
                name="due_before",
                type=OpenApiTypes.DATE,
                location=OpenApiParameter.QUERY,
                description=(
                    "Filter tasks with a due date strictly before "
                    "the specified date (exclusive). "
                    "Format: YYYY-MM-DD. "
                    "Tasks without a due date are excluded. "
                    "Example: due_before=2027-03-20."
                ),
            ),
            OpenApiParameter(
                name="overdue",
                type=OpenApiTypes.BOOL,
                location=OpenApiParameter.QUERY,
                description=(
                    "Filter overdue tasks. "
                    "When true, return only tasks with a due date "
                    "strictly before today's date that are not done. "
                    "When false, do not apply the overdue filter. "
                    "Accepted values: true, false (case-insensitive). "
                    "Example: overdue=true."
                ),
            ),
            OpenApiParameter(
                name="priority",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                description="Filter tasks by priority.",
                enum=Task.Priority.values,
            ),
            OpenApiParameter(
                name="assignee",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                description=(
                    "Filter tasks by assignee. "
                    "Accepts a valid user ID or the special value "
                    "'me' to filter tasks assigned to the "
                    "authenticated user. "
                    "The value 'me' is case-sensitive. "
                ),
            ),
            OpenApiParameter(
                name="search",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                description=(
                    "Case-insensitive search in title and "
                    "description. Maximum 200 characters."
                ),
            ),
            OpenApiParameter(
                name="ordering",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                description=(
                    "Order by created_at, updated_at, due_date, "
                    "title, priority, status, or position. "
                    "Prefix with '-' "
                    "for descending order. Default: -created_at. "
                    "Priority ordering follows low, medium, high, urgent. "
                    "Status ordering follows todo, done. "
                    "Tasks without a due_date always appear last "
                    "when ordering by due_date."
                ),
            ),
        ],
        responses={200: TaskSerializer(many=True)},
    ),
    post=extend_schema(
        tags=["Tasks"],
        summary="Create project task",
        operation_id="tasks_create",
        request=TaskCreateSerializer,
        responses={201: TaskSerializer},
    ),
)
class TaskListCreateView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = TaskSerializer
    pagination_class = TaskPageNumberPagination
    throttle_scope = "task_create"

    def get_throttles(self):
        if self.request.method == "POST":
            return [ScopedRateThrottle()]

        return []

    def get_project(self):
        get_task_project_access_or_404(
            workspace_slug=self.kwargs["slug"],
            project_id=self.kwargs["project_id"],
            user=self.request.user,
        )

        return get_object_or_404(
            Project,
            pk=self.kwargs["project_id"],
            workspace__slug=self.kwargs["slug"],
        )

    @staticmethod
    def filtered_tasks(request, **kwargs):
        queryset = get_accessible_project_tasks(
            workspace_slug=kwargs["slug"],
            project_id=kwargs["project_id"],
            user=request.user,
        )

        task_status = request.query_params.get("status")
        if "board_list" in request.query_params:
            try:
                board_list = serializers.UUIDField().run_validation(request.query_params["board_list"])
            except serializers.ValidationError:
                raise ValidationError({"board_list": "Invalid board list ID."})
            queryset = queryset.filter(board_list_id=board_list)
        priority = request.query_params.get("priority")
        assignee = request.query_params.get("assignee")
        if "unassigned" in request.query_params:
            raise ValidationError({"unassigned": "This filter is no longer supported. Every task has an assignee."})
        due_before = request.query_params.get("due_before")
        overdue = request.query_params.get("overdue")

        statuses = None
        if task_status is not None:
            statuses = [
                value.strip()
                for value in task_status.split(",")
            ]

            if any(
                value not in Task.Status.values
                for value in statuses
            ):
                raise ValidationError({
                    "status": "Invalid task status."
                })

        if priority is not None:
            if priority not in Task.Priority.values:
                raise ValidationError({
                    "priority": "Invalid task priority."
                })

        assignee_id = None
        if assignee is not None:
            if assignee == "me":
                assignee_id = request.user.pk
            else:
                User = get_user_model()
                pk_field = User._meta.pk

                try:
                    assignee_id = pk_field.to_python(assignee)
                except (
                    DjangoValidationError,
                    ValueError,
                    TypeError,
                ):
                    raise ValidationError({
                        "assignee": "Invalid user ID."
                    })

        parsed_date = None
        if due_before is not None:
            date_field = serializers.DateField()

            try:
                parsed_date = date_field.run_validation(due_before)
            except serializers.ValidationError:
                raise ValidationError({
                    "due_before": (
                        "Enter a valid date in YYYY-MM-DD format."
                    )
                })

        is_overdue = False
        if overdue is not None:
            overdue_value = overdue.lower()

            if overdue_value not in ("true", "false"):
                raise ValidationError({
                    "overdue": "Must be 'true' or 'false'."
                })

            is_overdue = overdue_value == "true"

        # Searching
        search = request.query_params.get("search")

        if search is not None:
            search = search.strip()

            if len(search) > 200:
                raise ValidationError({
                    "search": "Search query cannot exceed 200 characters."
                })

        queryset = filter_tasks(
            queryset,
            statuses=statuses,
            priority=priority,
            assignee_id=assignee_id,
            due_before=parsed_date,
            overdue_before=account_day(request.user) if is_overdue else None,
            search=search,
        )
        return queryset

    def get(self, request, *args, **kwargs):
        queryset = self.filtered_tasks(request, **kwargs)
        # Ordering
        ordering = request.query_params.get(
            "ordering",
            "-created_at",
        )

        allowed_ordering_fields = {
            "created_at",
            "updated_at",
            "due_date",
            "title",
            "priority",
            "status",
            "position",
        }

        descending = ordering.startswith("-")
        ordering_field = (
            ordering[1:] if descending else ordering
        )

        if ordering_field not in allowed_ordering_fields:
            raise ValidationError({
                "ordering": "Invalid ordering field."
            })

        if ordering_field in ("priority", "status"):
            if ordering_field == "priority":
                rank_field = "priority_rank"
                rank_expression = Case(
                    When(priority=Task.Priority.LOW, then=Value(1)),
                    When(priority=Task.Priority.MEDIUM, then=Value(2)),
                    When(priority=Task.Priority.HIGH, then=Value(3)),
                    When(priority=Task.Priority.URGENT, then=Value(4)),
                    output_field=IntegerField(),
                )
            else:
                rank_field = "status_rank"
                rank_expression = Case(
                    When(status=Task.Status.TODO, then=Value(1)),
                    When(status=Task.Status.DONE, then=Value(2)),
                    output_field=IntegerField(),
                )

            queryset = queryset.annotate(
                **{rank_field: rank_expression}
            )

            ordering_expression = (
                F(rank_field).desc()
                if descending
                else F(rank_field).asc()
            )

        elif ordering_field == "due_date":
            ordering_expression = (
                F("due_date").desc(nulls_last=True)
                if descending
                else F("due_date").asc(nulls_last=True)
            )

        else:
            ordering_expression = ordering

        # Secondary ordering ensures stable pagination.
        queryset = queryset.order_by(
            ordering_expression,
            "-pk",
        )

        page = self.paginate_queryset(queryset)

        if page is not None:
            serializer = TaskSerializer(
                page,
                many=True,
                context={"request": request},
            )
            return self.get_paginated_response(
                serializer.data
            )

        serializer = TaskSerializer(
            queryset,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)

    def post(self, request, *args, **kwargs):
        project = self.get_project()

        serializer = TaskCreateSerializer(
            data=request.data,
            context={"project_id": project.pk},
        )
        serializer.is_valid(raise_exception=True)

        task = create_task(
            project=project,
            actor=request.user,
            **serializer.validated_data,
        )

        output = TaskSerializer(
            task,
            context={"request": request},
        )

        return Response(
            output.data,
            status=status.HTTP_201_CREATED,
        )


class BoardColumnSerializer(serializers.Serializer):
    board_list = BoardListSerializer()
    count = serializers.IntegerField()
    results = TaskCardSerializer(many=True)


class BoardSnapshotView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = BoardColumnSerializer
    pagination_class = None

    @extend_schema(
        tags=["Tasks"], summary="Load the first page of every board list in a single request",
        parameters=[
            OpenApiParameter(name=key, type=OpenApiTypes.STR)
            for key in ("status", "priority", "assignee", "search", "due_before", "overdue")
        ],
        responses=BoardColumnSerializer(many=True),
    )
    def get(self, request, **kwargs):
        queryset = TaskListCreateView.filtered_tasks(request, **kwargs)
        lists = BoardList.objects.filter(project_id=kwargs["project_id"])
        columns = {item.pk: {"board_list": item, "count": 0, "results": []} for item in lists}
        cards = queryset.prefetch_related(None).select_related(None).select_related("assignee__profile").only(
            "board_list_id", "title", "priority", "status", "assignee__email", "assignee__profile__avatar",
            "due_date", "position",
        )
        rows = cards.annotate(
            row=Window(RowNumber(), partition_by="board_list_id", order_by=[F("position").asc(), F("pk").desc()]),
            total=Window(Count("pk"), partition_by="board_list_id"),
        ).filter(row__lte=4).order_by("board_list_id", "row")
        for task in rows:
            column = columns.get(task.board_list_id)
            if column is not None:
                column["count"] = task.total
                column["results"].append(task)
        return Response(self.get_serializer(columns.values(), many=True).data,
                        headers={"Cache-Control": "private, no-store"})


@extend_schema_view(
    get=extend_schema(
        tags=["Tasks"],
        summary="Retrieve task details",
        operation_id="tasks_retrieve",
        responses={200: TaskSerializer},
    ),
    patch=extend_schema(
        tags=["Tasks"],
        summary="Update task",
        operation_id="tasks_update",
        request=TaskUpdateSerializer,
        responses={200: TaskSerializer},
    ),
    delete=extend_schema(
        tags=["Tasks"],
        summary="Delete task",
        operation_id="tasks_delete",
        responses={204: None},
    ),
)
class TaskDetailView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = TaskSerializer
    http_method_names = [
        "get",
        "patch",
        "delete",
        "head",
        "options",
    ]

    def get_task(self):
        return get_task_or_404(
            workspace_slug=self.kwargs["slug"],
            project_id=self.kwargs["project_id"],
            task_id=self.kwargs["task_id"],
            user=self.request.user,
        )

    def get(self, request, *args, **kwargs):
        task = self.get_task()

        serializer = TaskSerializer(
            task,
            context={"request": request},
        )

        return Response(serializer.data)

    def patch(self, request, *args, **kwargs):
        task = self.get_task()

        serializer = TaskUpdateSerializer(
            data=request.data,
            partial=True,
            context={"project_id": task.project_id},
        )
        serializer.is_valid(raise_exception=True)

        changes = serializer.validated_data

        task = update_task(
            task=task,
            actor=request.user,
            title=changes.get("title"),
            description=changes.get("description"),
            status=changes.get("status"),
            board_list=changes.get("board_list"),
            priority=changes.get("priority"),
            start_date=changes.get("start_date"),
            update_start_date="start_date" in changes,
            due_date=changes.get("due_date"),
            update_due_date="due_date" in changes,
            assignee=changes.get("assignee"),
            update_assignee="assignee" in changes,
            collaborators=changes.get("collaborators"),
        )

        output = TaskSerializer(
            task,
            context={"request": request},
        )

        return Response(output.data)

    def delete(self, request, *args, **kwargs):
        task = self.get_task()

        delete_task(
            task=task,
            actor=request.user,
        )

        return Response(
            status=status.HTTP_204_NO_CONTENT,
        )


@extend_schema_view(
    post=extend_schema(
        tags=["Tasks"],
        summary="Move a task within or between board lists",
        operation_id="tasks_move",
        description=(
            "Move the task identified by the workspace slug, project ID, and task ID. "
            "Set board_list to the destination list UUID. Completion is independent. "
            "Send exactly one selector: "
            "position (a zero-based index, excluding the moving task), "
            "before_task (the ID of a task in the destination column), or "
            "placement (first or last). Use the current board_list to reorder within "
            "the same column. The response is the updated task, not the whole column."
        ),
        request=TaskMoveSerializer,
        responses={
            200: TaskSerializer,
            400: OpenApiResponse(
                description=(
                    "Invalid list or selector: missing or multiple selectors, "
                    "an out-of-range position, an invalid placement, or an anchor "
                    "that is the moving task itself or in a different column."
                ),
            ),
            404: OpenApiResponse(description="The task or destination anchor was not found."),
        },
        examples=[
            OpenApiExample(
                "Move by index",
                value={"board_list": "00000000-0000-4000-8000-000000000004", "position": 0},
                request_only=True,
            ),
            OpenApiExample(
                "Move before a task",
                value={
                    "board_list": "00000000-0000-4000-8000-000000000004",
                    "before_task": "00000000-0000-4000-8000-000000000003",
                },
                request_only=True,
            ),
            OpenApiExample(
                "Move to the end",
                value={"board_list": "00000000-0000-4000-8000-000000000004", "placement": "last"},
                request_only=True,
            ),
            OpenApiExample(
                "Updated task",
                value={
                    "id": "00000000-0000-4000-8000-000000000001",
                    "project": "00000000-0000-4000-8000-000000000002",
                    "board_list": "00000000-0000-4000-8000-000000000004",
                    "title": "Review the draft",
                    "description": "",
                    "status": "todo",
                    "checklist": [],
                    "collaborators": [],
                    "followers": [],
                    "priority": "medium",
                    "assignee": 7,
                    "assignee_email": "reviewer@example.com",
                    "assignee_avatar": None,
                    "created_by": 5,
                    "created_by_email": "author@example.com",
                    "created_by_avatar": None,
                    "due_date": None,
                    "position": 0,
                    "comment_count": 0,
                    "created_at": "2026-12-01T09:00:00Z",
                    "completed_at": None,
                    "updated_at": "2026-12-01T10:00:00Z",
                },
                response_only=True,
                status_codes=["200"],
            ),
        ],
    ),
)
class TaskMoveView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = TaskMoveSerializer
    http_method_names = [
        "post",
        "options",
    ]

    def post(self, request, *args, **kwargs):
        task = get_task_or_404(
            workspace_slug=kwargs["slug"],
            project_id=kwargs["project_id"],
            task_id=kwargs["task_id"],
            user=request.user,
        )

        serializer = TaskMoveSerializer(
            data=request.data,
        )
        serializer.is_valid(raise_exception=True)

        task = move_task(
            task=task,
            actor=request.user,
            **serializer.validated_data,
        )

        output = TaskSerializer(
            task,
            context={"request": request},
        )

        return Response(
            output.data,
            status=status.HTTP_200_OK,
        )
