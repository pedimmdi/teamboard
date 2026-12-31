from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, permissions, serializers, status
from rest_framework.response import Response

from notifications.events import notify_task_updated
from projects.access import get_project_membership_or_404
from tasks.access import get_task_or_404
from tasks.models import Task
from tasks.services import _lock_project

from .serializers import ChecklistItemSerializer, TaskDetailSerializer


class ParticipationView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = "task_create"

    def lock_task(self):
        task = get_task_or_404(
            workspace_slug=self.kwargs["slug"], project_id=self.kwargs["project_id"],
            task_id=self.kwargs["task_id"], user=self.request.user,
        )
        project = _lock_project(project_id=task.project_id)
        get_project_membership_or_404(project_id=project.pk, user=self.request.user)
        return get_object_or_404(Task.objects.select_for_update(), pk=task.pk, project=project)

    def result(self, task):
        return Response(TaskDetailSerializer(task, context={"request": self.request}).data)


class TaskFollowView(ParticipationView):
    serializer_class = TaskDetailSerializer

    @extend_schema(request=None, responses=TaskDetailSerializer)
    @transaction.atomic
    def put(self, request, **kwargs):
        task = self.lock_task()
        if task.assignee_id == request.user.pk or task.collaborators.filter(pk=request.user.pk).exists():
            raise serializers.ValidationError({"followers": "You already participate in this task."})
        task.followers.add(request.user)
        return self.result(task)

    @extend_schema(responses={204: None})
    @transaction.atomic
    def delete(self, request, **kwargs):
        self.lock_task().followers.remove(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChecklistView(ParticipationView):
    serializer_class = ChecklistItemSerializer

    def changed(self, task):
        task.save(update_fields=["updated_at"])
        notify_task_updated(task=task, actor=self.request.user, changed_fields=["checklist"])
        return self.result(task)

    @extend_schema(responses=TaskDetailSerializer)
    @transaction.atomic
    def post(self, request, **kwargs):
        task = self.lock_task()
        if task.checklist.count() >= 100:
            raise serializers.ValidationError({"checklist": "Maximum 100 items."})
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(task=task)
        return self.changed(task)


class ChecklistItemView(ChecklistView):
    http_method_names = ["patch", "delete", "options"]

    @extend_schema(responses=TaskDetailSerializer)
    @transaction.atomic
    def patch(self, request, **kwargs):
        task = self.lock_task()
        item = get_object_or_404(task.checklist, pk=kwargs["item_id"])
        serializer = self.get_serializer(item, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if not serializer.validated_data:
            raise serializers.ValidationError("Provide a title or completion value.")
        if all(getattr(item, key) == value for key, value in serializer.validated_data.items()):
            return self.result(task)
        serializer.save()
        return self.changed(task)

    @extend_schema(responses=TaskDetailSerializer)
    @transaction.atomic
    def delete(self, request, **kwargs):
        task = self.lock_task()
        get_object_or_404(task.checklist, pk=kwargs["item_id"]).delete()
        return self.changed(task)
