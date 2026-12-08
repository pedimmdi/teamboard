from urllib.parse import urlsplit

from django.conf import settings
from django.template.loader import render_to_string

from .services import enqueue_email


def enqueue_branded_email(subject, from_email, recipient_list, *, en, fa, guard=None,
                          code=None, action_url=None, reply_body=None):
    title_en, text_en = en
    title_fa, text_fa = fa
    paragraphs = [title_en, title_fa]
    if code:
        paragraphs.append(code)
    paragraphs.extend(part for part in (text_en, text_fa, reply_body, action_url) if part)
    return enqueue_email(
        subject, "\n\n".join(paragraphs), from_email, recipient_list, guard=guard,
        presentation={
            "title_en": title_en,
            "title_fa": title_fa,
            "text_en": text_en,
            "text_fa": text_fa,
            "code": code,
            "action_url": action_url,
            "reply_body": reply_body,
        },
    )


def render_html_email(presentation):
    origin = settings.FRONTEND_URL.rstrip("/")
    logo_url = f"{origin}/email/teamboard-mark.png" if urlsplit(origin).scheme == "https" else None
    return render_to_string("background/email/base.html", {**presentation, "logo_url": logo_url})
