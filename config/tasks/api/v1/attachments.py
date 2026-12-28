import logging
from uuid import uuid4

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import generics, permissions, serializers, status
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from comments.storage import attachment_storage, download_attachment, validate_attachment
from projects.access import get_project_membership_or_404
from tasks.access import get_task_project_access_or_404
from tasks.models import Task, TaskAttachment
from tasks.services import TASK_MANAGER_ROLES, _lock_project

logger = logging.getLogger(__name__)


class AttachmentStorageUnavailable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "File storage is unavailable. Please try again later."


class TaskAttachmentSerializer(serializers.ModelSerializer):
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = TaskAttachment
        fields = ("id", "filename", "size", "created_at", "can_delete")
        read_only_fields = fields

    def get_can_delete(self, item) -> bool:
        return self.context["manager"] or item.uploaded_by_id == self.context["request"].user.pk


class TaskAttachmentUploadSerializer(serializers.Serializer):
    files = serializers.ListField(
        child=serializers.FileField(max_length=255), min_length=1, max_length=5,
    )

    def validate_files(self, files):
        if sum(file.size for file in files) > 20 * 1024 * 1024:
            raise serializers.ValidationError("Attachments must total at most 20 MB.")
        for file in files:
            validate_attachment(file)
        return files


class TaskAttachmentView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = TaskAttachmentSerializer
    pagination_class = None

    def access(self):
        access = get_task_project_access_or_404(
            workspace_slug=self.kwargs["slug"], project_id=self.kwargs["project_id"], user=self.request.user,
        )
        return access, get_object_or_404(Task, pk=self.kwargs["task_id"], project_id=access.project_id)

    def lock_task(self):
        access, task = self.access()
        project = _lock_project(project_id=access.project_id)
        access = get_project_membership_or_404(project_id=project.pk, user=self.request.user)
        return access, get_object_or_404(Task.objects.select_for_update(), pk=task.pk, project=project)

    def metadata(self, access, items):
        return TaskAttachmentSerializer(
            items, many=True, context={"request": self.request, "manager": access.role in TASK_MANAGER_ROLES},
        ).data


class TaskAttachmentListView(TaskAttachmentView):
    parser_classes = [MultiPartParser]
    throttle_scope = "comment_create"

    def get_throttles(self):
        return [ScopedRateThrottle()] if self.request.method == "POST" else []

    @extend_schema(responses=TaskAttachmentSerializer(many=True))
    def get(self, request, **kwargs):
        access, task = self.access()
        return Response(self.metadata(access, task.attachments.all()), headers={"Cache-Control": "private, no-store"})

    @extend_schema(request=TaskAttachmentUploadSerializer, responses={201: TaskAttachmentSerializer(many=True)})
    def post(self, request, **kwargs):
        self.access()
        serializer = TaskAttachmentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        files = serializer.validated_data["files"]
        storage = attachment_storage()
        keys = []
        try:
            with transaction.atomic():
                access, task = self.lock_task()
                if task.attachments.count() + len(files) > 20:
                    raise serializers.ValidationError({"files": "A task can have at most 20 files."})
                items = []
                for file in files:
                    try:
                        key = storage.save(f"uploads/{uuid4().hex}", file)
                    except OSError as exc:
                        logger.exception("Could not write a task attachment")
                        raise AttachmentStorageUnavailable() from exc
                    keys.append(key)
                    items.append(TaskAttachment(
                        task=task, uploaded_by=request.user, filename=file.name, size=file.size, storage_key=key,
                    ))
                TaskAttachment.objects.bulk_create(items)
                result = self.metadata(access, items)
        except Exception:
            for key in keys:
                try:
                    storage.delete(key)
                except OSError:
                    logger.exception("Failed to remove a rolled-back task attachment")
            raise
        return Response(result, status=status.HTTP_201_CREATED, headers={"Cache-Control": "private, no-store"})


class TaskAttachmentDetailView(TaskAttachmentView):
    @extend_schema(responses=OpenApiTypes.BINARY)
    def get(self, request, **kwargs):
        _, task = self.access()
        return download_attachment(get_object_or_404(task.attachments, pk=kwargs["attachment_id"]))

    @extend_schema(responses={204: None})
    @transaction.atomic
    def delete(self, request, **kwargs):
        access, task = self.lock_task()
        item = get_object_or_404(task.attachments, pk=kwargs["attachment_id"])
        if item.uploaded_by_id != request.user.pk and access.role not in TASK_MANAGER_ROLES:
            raise PermissionDenied()
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
