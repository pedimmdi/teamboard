"""HTTPS production policy. Requires operator-supplied deployment values."""

import re
from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured

from . import settings as base
from .production_logging import PRODUCTION_LOGGING
from .settings import *  # noqa: F403

DEBUG = False
STRICT_BACKEND_CSP = True
ALLOWED_HOSTS = base.env.list("ALLOWED_HOSTS")
if not ALLOWED_HOSTS or any(
    not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]+", host)
    for host in ALLOWED_HOSTS
):
    raise ImproperlyConfigured("Set exact DNS hostnames in ALLOWED_HOSTS.")
if len(base.SECRET_KEY) < 50 or len(set(base.SECRET_KEY)) < 5 or base.SECRET_KEY.startswith("django-insecure-"):
    raise ImproperlyConfigured("Set a strong deployment SECRET_KEY.")
origin = urlsplit(base.FRONTEND_URL)
if origin.scheme != "https" or not origin.hostname or origin.netloc != origin.hostname or origin.path or origin.query or origin.fragment:
    raise ImproperlyConfigured("Set FRONTEND_URL to the exact HTTPS frontend origin.")

CORS_ALLOWED_ORIGINS = [base.FRONTEND_URL]
CSRF_TRUSTED_ORIGINS = [base.FRONTEND_URL]
EMAIL_BACKEND = base.env("EMAIL_BACKEND", default="django.core.mail.backends.smtp.EmailBackend")
if EMAIL_BACKEND == "django.core.mail.backends.console.EmailBackend":
    raise ImproperlyConfigured("Use an SMTP backend in production instead of logging private emails.")
SECURE_SSL_REDIRECT = True
SECURE_REDIRECT_EXEMPT = [r"^health/(live|ready)/$"]
SECURE_HSTS_SECONDS = base.env.int("SECURE_HSTS_SECONDS", default=31536000)
SECURE_HSTS_INCLUDE_SUBDOMAINS = base.env.bool("SECURE_HSTS_INCLUDE_SUBDOMAINS", default=False)
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
REFRESH_TOKEN_COOKIE_SECURE = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
LOGGING = PRODUCTION_LOGGING
SECURE_PROXY_SSL_HEADER = (
    ("HTTP_X_FORWARDED_PROTO", "https")
    if base.env.bool("TRUST_REVERSE_PROXY", default=False) else None
)
