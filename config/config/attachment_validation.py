from pathlib import Path

from PIL import Image
from rest_framework.exceptions import ValidationError


FORMATS = {".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG"}
ATTACHMENT_FORMAT_MESSAGE = "Upload a valid PDF, CSV, PNG, JPEG or UTF-8 TXT file."


def validate_attachment_content(file, field):
    extension = Path(file.name).suffix.lower()
    try:
        file.seek(0)
        if extension in {".txt", ".csv"}:
            content = file.read().decode("utf-8-sig")
            if any(ord(char) < 32 and char not in "\t\n\r" for char in content):
                raise ValueError
        elif extension == ".pdf":
            if file.read(5) != b"%PDF-":
                raise ValueError
            file.seek(max(file.size - 1024, 0))
            if not file.read().rstrip().endswith(b"%%EOF"):
                raise ValueError
        elif extension in FORMATS:
            with Image.open(file, formats=(FORMATS[extension],)) as image:
                if image.format != FORMATS[extension] or max(image.size) > 4096:
                    raise ValueError
                image.verify()
        else:
            raise ValueError
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError) as error:
        raise ValidationError({field: ATTACHMENT_FORMAT_MESSAGE}) from error
    finally:
        file.seek(0)
