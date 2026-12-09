from django.conf import settings
from django.core.files.storage import FileSystemStorage
from rest_framework.exceptions import ValidationError

from config.attachment_validation import validate_attachment_content


def attachment_storage():
    return FileSystemStorage(location=settings.COMMENT_ATTACHMENT_ROOT, file_permissions_mode=0o600)


def validate_attachment(file):
    if not 0 < file.size <= 5 * 1024 * 1024:
        raise ValidationError({"attachment": "Choose a nonempty file up to 5 MB."})
    validate_attachment_content(file, "attachment")
