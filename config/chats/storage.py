
from django.conf import settings
from django.core.files.storage import FileSystemStorage
from rest_framework.exceptions import ValidationError

from config.attachment_validation import validate_attachment_content


MAX_FILES = 5
MAX_FILE_SIZE = 5 * 1024 * 1024
MAX_TOTAL_SIZE = 20 * 1024 * 1024


def chat_attachment_storage():
    return FileSystemStorage(
        location=settings.CHAT_ATTACHMENT_ROOT,
        file_permissions_mode=0o600,
    )


def validate_chat_attachments(files):
    files = list(files)

    if len(files) > MAX_FILES:
        raise ValidationError({
            "attachments": "Maximum 5 files per message.",
        })

    if sum(getattr(file, "size", 0) for file in files) > MAX_TOTAL_SIZE:
        raise ValidationError({
            "attachments": "Total attachment size cannot exceed 20 MB.",
        })

    for file in files:
        if not 0 < getattr(file, "size", 0) <= MAX_FILE_SIZE:
            raise ValidationError({
                "attachments": "Each file must be nonempty and at most 5 MB.",
            })

        validate_attachment_content(file, "attachments")

    return files
