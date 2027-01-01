import hashlib
import re
import time
from ipaddress import ip_address
from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection

READ_SCOPE = "teamboard.read"
WRITE_SCOPE = "teamboard.write"
SENSITIVE_SCOPE = "teamboard.sensitive"
OFFLINE_SCOPE = "offline_access"
MCP_SCOPES = {
    READ_SCOPE: "Read TeamBoard records you can access",
    WRITE_SCOPE: "Create and edit TeamBoard records you can manage",
    SENSITIVE_SCOPE: "Request sensitive actions for manual approval in TeamBoard",
    OFFLINE_SCOPE: "Keep the connection active between conversations",
}
REFRESH_IDLE_SECONDS = 30 * 24 * 60 * 60
LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}
GEMINI_CALLBACK_HOSTS = {
    "oauth-redirect.googleusercontent.com": "production",
    "oauth-redirect-test.googleusercontent.com": "test",
    "oauth-redirect-sandbox.googleusercontent.com": "sandbox",
}
GEMINI_CALLBACK_PATH = re.compile(r"/[ra]/[A-Za-z0-9_-]{1,160}")


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def allowed_scopes(scopes):
    granted = set(scopes)
    return (
        READ_SCOPE in granted
        and granted <= MCP_SCOPES.keys()
        and len(granted) == len(scopes)
        and (SENSITIVE_SCOPE not in granted or WRITE_SCOPE in granted)
    )


def lock_account(user_id):
    # Serialize only MCP mutations and revocation. Existing services sometimes
    # lock a project before the user, so do not hold an account row lock here.
    lock = int.from_bytes(hashlib.sha256(f"teamboard:mcp:{user_id}".encode()).digest()[:8], "big", signed=True)
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [lock])
    return get_user_model().objects.filter(
        pk=user_id, is_active=True, is_email_verified=True,
    ).exists()


def is_loopback_http_url(value, *, origin=False):
    try:
        url = urlsplit(value)
        expected_netloc = f"[{url.hostname}]" if url.hostname == "::1" else url.hostname
        return (
            url.scheme == "http"
            and url.hostname in LOOPBACK_HOSTS
            and url.port is not None
            and url.netloc == f"{expected_netloc}:{url.port}"
            and not url.fragment
            and (not origin or (not url.path and not url.query))
            and not any(ord(character) <= 32 or character == "\\" for character in value)
        )
    except ValueError:
        return False


def _is_public_hostname(hostname):
    if not 1 <= len(hostname) <= 253 or not hostname.isascii():
        return False

    labels = hostname.split(".")
    if len(labels) < 2:
        return False
    for label in labels:
        if not 1 <= len(label) <= 63 or label.startswith("-") or label.endswith("-"):
            return False
        if not all(char.isalnum() or char == "-" for char in label):
            return False

    suffix = labels[-1]
    return suffix[0].isalpha() and suffix not in {
        "localhost", "local", "internal", "test", "example", "invalid", "onion",
    }


def is_public_https_url(value, *, origin=False):
    try:
        parsed = urlsplit(value)
        hostname = parsed.hostname or ""
        return (
            parsed.scheme == "https" and parsed.netloc == hostname
            and _is_public_hostname(hostname)
            and not parsed.fragment and not (origin and (parsed.path or parsed.query))
            and not any(ord(character) <= 32 or character == "\\" for character in value)
        )
    except ValueError:
        return False


def hosted_callback_provider(uri):
    """Return the provider identity and label, or a fixed rejection reason."""
    try:
        url = urlsplit(uri)
        host = url.hostname
    except ValueError:
        return None, "invalid_callback_uri"

    environment = GEMINI_CALLBACK_HOSTS.get(host)
    if environment:
        if url.scheme != "https" or url.netloc != host:
            return None, "invalid_callback_origin"
        if not GEMINI_CALLBACK_PATH.fullmatch(url.path) or uri != f"https://{host}{url.path}":
            return None, "invalid_callback_path"
        if environment not in settings.MCP_GEMINI_ENVIRONMENTS:
            return None, "callback_environment_disabled"
        return ("gemini", "Gemini Apps"), None

    pinned = settings.MCP_CLIENT_CALLBACKS
    if uri in pinned and is_public_https_url(uri):
        return ("exact", pinned[uri]), None
    if host and any(urlsplit(callback).hostname == host for callback in pinned):
        return None, "callback_not_allowlisted"
    return None, "callback_host_not_allowed"


def allowed_callback(uri, *, initial=True):
    if settings.MCP_LOOPBACK_ONLY:
        return is_loopback_http_url(uri)
    if not initial:
        return is_public_https_url(uri)
    provider, _ = hosted_callback_provider(uri)
    return provider is not None


def allowed_client(application):
    if application is None:
        return False
    redirects = application.redirect_uris.split()
    types = {"public"} if settings.MCP_LOOPBACK_ONLY else {"public", "confidential"}
    return application.client_type in types and bool(redirects) and all(map(allowed_callback, redirects))


def rate_limit_ip(value):
    try:
        address = ip_address(value)
    except ValueError:
        return "unknown"
    return str(getattr(address, "ipv4_mapped", None) or address)


def within_rate_limit(bucket, limit, *, identity="", backend=cache):
    # Keep a finished window alive long enough for an in-flight atomic increment.
    window = int(time.time()) // 60
    key = f"mcp:rate:{bucket}:{window}:{digest(str(identity))}"
    if backend.add(key, 1, timeout=120):
        return True
    return backend.incr(key) <= limit
