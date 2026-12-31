from django.db.models import Count, F, Q
from django.db.models.functions import Coalesce
from drf_spectacular.utils import extend_schema
from rest_framework import generics, permissions, serializers
from rest_framework.response import Response

from tasks.access import get_task_project_access_or_404
from tasks.models import Task, TaskDependency


class GanttQuery(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()
    page = serializers.IntegerField(min_value=1, max_value=100000, default=1)
    status = serializers.ChoiceField(choices=Task.Status.choices, required=False)
    search = serializers.CharField(max_length=200, required=False, allow_blank=True)

    def validate(self, attrs):
        days = (attrs["end"] - attrs["start"]).days
        if not 0 <= days <= 92:
            raise serializers.ValidationError("Choose a period of up to 93 days.")
        return attrs


class GanttTask(serializers.ModelSerializer):
    checklist_count = serializers.IntegerField(read_only=True)
    checklist_completed = serializers.IntegerField(read_only=True)
    assignee_email = serializers.EmailField(source="assignee.email", read_only=True)
    list_name = serializers.CharField(source="board_list.name", read_only=True)
    is_default = serializers.BooleanField(source="board_list.is_default", read_only=True)

    class Meta:
        model = Task
        fields = ("id", "title", "status", "priority", "start_date", "due_date", "assignee_email",
                  "list_name", "is_default", "checklist_count", "checklist_completed")
        read_only_fields = fields


class GanttDependency(serializers.ModelSerializer):
    class Meta:
        model = TaskDependency
        fields = ("predecessor", "successor", "kind")
        read_only_fields = fields


class GanttResult(serializers.Serializer):
    dependencies = GanttDependency(many=True)
    total = serializers.IntegerField()
    completed = serializers.IntegerField()
    count = serializers.IntegerField()
    results = GanttTask(many=True)


class GanttView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = GanttResult
    pagination_class = None
    page_size = 50

    @extend_schema(parameters=[GanttQuery], responses=GanttResult, tags=["Tasks"])
    def get(self, request, **kwargs):
        access = get_task_project_access_or_404(
            workspace_slug=kwargs["slug"], project_id=kwargs["project_id"], user=request.user,
        )
        query = GanttQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        tasks = Task.objects.filter(project_id=access.project_id)
        stats = tasks.aggregate(
            total=Count("pk"), completed=Count("pk", filter=Q(status=Task.Status.DONE)),
        )
        if params.get("status"):
            tasks = tasks.filter(status=params["status"])
        if params.get("search"):
            tasks = tasks.filter(title__icontains=params["search"])
        tasks = tasks.alias(
            first=Coalesce("start_date", "due_date"), last=Coalesce("due_date", "start_date"),
        ).filter(first__lte=params["end"], last__gte=params["start"])
        offset = (params["page"] - 1) * self.page_size
        rows = tasks.select_related("board_list", "assignee").only(
            "title", "status", "priority", "start_date", "due_date", "board_list__name",
            "board_list__is_default", "assignee__email",
        ).order_by("board_list__position", F("start_date").asc(nulls_last=True), "due_date", "position", "pk")
        rows = list(rows.annotate(
            checklist_count=Count("checklist"),
            checklist_completed=Count("checklist", filter=Q(checklist__completed=True)),
        )[offset:offset + self.page_size])
        ids = [task.pk for task in rows]
        dependencies = TaskDependency.objects.filter(predecessor_id__in=ids, successor_id__in=ids)
        data = {**stats, "count": tasks.count(), "results": rows, "dependencies": dependencies}
        return Response(self.get_serializer(data).data, headers={"Cache-Control": "private, no-store"})
