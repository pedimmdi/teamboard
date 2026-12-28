from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.http import FileResponse, Http404
from rest_framework.exceptions import ValidationError

from config.attachment_validation import validate_attachment_content


def attachment_storage():
    return FileSystemStorage(location=settings.COMMENT_ATTACHMENT_ROOT, file_permissions_mode=0o600)


def validate_attachment(file):
    if not 0 < file.size <= 5 * 1024 * 1024:
        raise ValidationError({"attachment": "Choose a nonempty file up to 5 MB."})
    validate_attachment_content(file, "attachment")


def attachment_is_referenced(key):
    from comments.models import CommentAttachment
    from tasks.models import TaskAttachment

    return (CommentAttachment.objects.filter(storage_key=key).exists()
            or TaskAttachment.objects.filter(storage_key=key).exists())


def download_attachment(attachment):
    try:
        file = attachment_storage().open(attachment.storage_key, "rb")
    except FileNotFoundError as exc:
        raise Http404 from exc
    response = FileResponse(
        file, as_attachment=True, filename=attachment.filename, content_type="application/octet-stream",
    )
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response
