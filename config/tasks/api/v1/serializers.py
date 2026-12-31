from django.contrib.auth import get_user_model
from django.db import models
from rest_framework import serializers
from drf_spectacular.utils import extend_schema_field

from projects.models import ProjectMembership
from tasks.models import BoardList, ChecklistItem, Task, TaskDependency


User = get_user_model()


class ProjectAssigneeField(serializers.PrimaryKeyRelatedField):
    default_error_messages = {
        "does_not_exist": "Invalid assignee for this project.",
        "incorrect_type": "Invalid assignee for this project.",
    }

    def __init__(self, **kwargs):
        super().__init__(
            queryset=User.objects.none(),
            **kwargs,
        )

    def get_queryset(self):
        project_id = self.context.get("project_id")

        if project_id is None:
            return User.objects.none()

        eligible_user_ids = ProjectMembership.objects.filter(
            project_id=project_id,
            project__workspace__memberships__user_id=(
                models.F("user_id")
            ),
        ).values("user_id")

        return User.objects.filter(
            pk__in=eligible_user_ids,
        )


class BoardListSerializer(serializers.ModelSerializer):
    class Meta:
        model = BoardList
        fields = ("id", "name", "position", "is_default")
        read_only_fields = fields


class BoardListRenameSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)


class BoardListCreateSerializer(BoardListRenameSerializer):
    def validate(self, attrs):
        if "status" in self.initial_data:
            raise serializers.ValidationError({"status": "Lists have no status."})
        return attrs


class BoardListBatchSerializer(serializers.Serializer):
    names = serializers.ListField(
        child=serializers.CharField(max_length=100), min_length=2, max_length=7,
    )

    def validate_names(self, names):
        if len({name.casefold() for name in names}) != len(names):
            raise serializers.ValidationError("List names must be distinct within the group.")
        return names


class BoardListMoveSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, required=False)
    before_list = serializers.UUIDField(
        allow_null=True, help_text="Move before this project list, or use null to move to the end.",
    )


class ChecklistItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChecklistItem
        fields = ("id", "title", "completed")


class TaskCardSerializer(serializers.ModelSerializer):
    comment_count = serializers.SerializerMethodField()

    @extend_schema_field(serializers.IntegerField(min_value=0))
    def get_comment_count(self, obj):
        if hasattr(obj, "comment_count"):
            return obj.comment_count
        return obj.comments.count()

    assignee_email = serializers.EmailField(
        source="assignee.email",
        read_only=True,
        allow_null=True,
    )
    assignee_avatar = serializers.ImageField(
        source="assignee.profile.avatar",
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = Task
        fields = (
            "id", "board_list", "title", "priority", "status", "assignee", "assignee_email",
            "assignee_avatar", "due_date", "position", "comment_count",
        )
        read_only_fields = fields


class TaskSerializer(TaskCardSerializer):
    collaborators = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    followers = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    checklist = ChecklistItemSerializer(many=True, read_only=True)
    created_by_email = serializers.EmailField(
        source="created_by.email",
        read_only=True,
        allow_null=True,
    )
    created_by_avatar = serializers.ImageField(
        source="created_by.profile.avatar",
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = Task
        fields = (
            "id",
            "project",
            "board_list",
            "title",
            "description",
            "status",
            "priority",
            "assignee",
            "collaborators",
            "followers",
            "checklist",
            "assignee_email",
            "assignee_avatar",
            "created_by",
            "created_by_email",
            "created_by_avatar",
            "start_date",
            "due_date",
            "position",
            "comment_count",
            "created_at",
            "completed_at",
            "updated_at",
        )
        read_only_fields = fields


class TaskDependencySerializer(serializers.Serializer):
    task_id = serializers.UUIDField()
    direction = serializers.ChoiceField(choices=["blocked_by", "blocking"])
    kind = serializers.ChoiceField(choices=TaskDependency.Kind.choices, default=TaskDependency.Kind.FS)
    title = serializers.CharField(read_only=True)

    def validate(self, attrs):
        # A PATCH can omit the entire array, but every submitted edge must be complete.
        missing = {key: self.fields[key].error_messages["required"] for key in ("task_id", "direction")
                   if key not in attrs}
        if missing:
            raise serializers.ValidationError(missing)
        return attrs


class TaskDetailSerializer(TaskSerializer):
    dependencies = serializers.SerializerMethodField()

    class Meta(TaskSerializer.Meta):
        fields = TaskSerializer.Meta.fields + ("dependencies",)
        read_only_fields = fields

    @extend_schema_field(TaskDependencySerializer(many=True))
    def get_dependencies(self, task):
        edges = TaskDependency.objects.filter(
            models.Q(predecessor=task) | models.Q(successor=task),
            predecessor__project_id=task.project_id, successor__project_id=task.project_id,
        ).select_related("predecessor", "successor").only(
            "predecessor__title", "successor__title", "kind",
        )
        result = []
        for edge in edges:
            incoming = edge.successor_id == task.pk
            other = edge.predecessor if incoming else edge.successor
            result.append({
                "task_id": str(other.pk), "title": other.title, "kind": edge.kind,
                "direction": "blocked_by" if incoming else "blocking",
            })
        return result


class TaskCreateSerializer(serializers.Serializer):
    dependencies = TaskDependencySerializer(many=True, required=False)
    checklist = serializers.ListField(
        child=serializers.CharField(max_length=200), required=False, max_length=100,
    )
    collaborators = serializers.ListField(child=ProjectAssigneeField(), required=False, max_length=50)
    board_list = serializers.UUIDField(required=False)

    title = serializers.CharField(
        max_length=200,
        trim_whitespace=True,
        allow_blank=False,
    )

    description = serializers.CharField(
        max_length=10000,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )

    status = serializers.ChoiceField(
        choices=Task.Status.choices,
        required=False,
    )

    priority = serializers.ChoiceField(
        choices=Task.Priority.choices,
        required=False,
        default=Task.Priority.MEDIUM,
    )

    assignee = ProjectAssigneeField(
        required=True,
        allow_null=False,
    )

    start_date = serializers.DateField(required=False, allow_null=True)
    due_date = serializers.DateField(
        required=False,
        allow_null=True,
    )


class TaskUpdateSerializer(serializers.Serializer):
    dependencies = TaskDependencySerializer(many=True, required=False)
    collaborators = serializers.ListField(child=ProjectAssigneeField(), required=False, max_length=50)
    board_list = serializers.UUIDField(required=False)

    title = serializers.CharField(
        max_length=200,
        required=False,
        trim_whitespace=True,
        allow_blank=False,
    )

    description = serializers.CharField(
        max_length=10000,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )

    status = serializers.ChoiceField(
        choices=Task.Status.choices,
        required=False,
    )

    priority = serializers.ChoiceField(
        choices=Task.Priority.choices,
        required=False,
    )

    assignee = ProjectAssigneeField(
        required=False,
        allow_null=False,
    )

    start_date = serializers.DateField(required=False, allow_null=True)
    due_date = serializers.DateField(
        required=False,
        allow_null=True,
    )

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                "At least one field must be provided."
            )

        return attrs


class TaskMoveSerializer(serializers.Serializer):
    board_list = serializers.UUIDField()
    position = serializers.IntegerField(
        min_value=0,
        required=False,
        help_text="Zero-based destination index. Send exactly one of position, before_task, or placement.",
    )

    before_task = serializers.UUIDField(
        required=False,
        help_text="Destination task in the requested list, resolved under the project lock.",
    )
    placement = serializers.ChoiceField(
        choices=("first", "last"),
        required=False,
        help_text="Place at the current start or end of the destination column.",
    )

    def validate(self, attrs):
        if "status" in self.initial_data:
            raise serializers.ValidationError({"status": "Update completion separately."})
        if sum(key in attrs for key in ("position", "before_task", "placement")) != 1:
            raise serializers.ValidationError(
                "Provide exactly one of position, before_task, or placement."
            )
        return attrs
