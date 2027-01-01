"""Opt-in MCP application settings for an explicitly configured HTTPS origin."""

import json
from urllib.parse import urlsplit

from teamboard_mcp.security import GEMINI_CALLBACK_HOSTS, is_public_https_url
from corsheaders.defaults import default_headers
from django.core.exceptions import ImproperlyConfigured

from . import settings as base
from .mcp_oauth_settings import OAUTH_LOGGING, oauth_settings
from .production_logging import PRODUCTION_LOGGING
from .production_settings import *  # noqa: F403

_PRODUCTION_ORIGIN = "https://teamboardapp.ir"
MCP_LOCAL_ISSUER = base.env("TEAMBOARD_MCP_ISSUER", default=base.FRONTEND_URL)
MCP_LOCAL_FRONTEND_ORIGIN = base.FRONTEND_URL
if not all(is_public_https_url(url, origin=True) for url in (MCP_LOCAL_ISSUER, MCP_LOCAL_FRONTEND_ORIGIN)):
    raise ImproperlyConfigured("The MCP issuer and TeamBoard frontend must be explicit HTTPS origins.")

try:
    defaults = {
        "https://chatgpt.com/connector_platform_oauth_redirect": "ChatGPT",
        "https://claude.ai/api/mcp/auth_callback": "Claude",
    } if MCP_LOCAL_ISSUER == _PRODUCTION_ORIGIN else {}
    MCP_CLIENT_CALLBACKS = json.loads(base.env("TEAMBOARD_MCP_ALLOWED_CALLBACKS", default=json.dumps(defaults)))
except ValueError as error:
    raise ImproperlyConfigured("TEAMBOARD_MCP_ALLOWED_CALLBACKS must be a JSON object.") from error
if not isinstance(MCP_CLIENT_CALLBACKS, dict) or not all(
    is_public_https_url(uri) and isinstance(label, str) and 1 <= len(label.strip()) <= 80
    for uri, label in MCP_CLIENT_CALLBACKS.items()
):
    raise ImproperlyConfigured("Each allowed callback must be an exact HTTPS URL with a client label.")

MCP_GEMINI_ENVIRONMENTS = frozenset(base.env.list("TEAMBOARD_MCP_GEMINI_ENVIRONMENTS", default=[]))
if not MCP_GEMINI_ENVIRONMENTS.issubset(GEMINI_CALLBACK_HOSTS.values()):
    raise ImproperlyConfigured("TEAMBOARD_MCP_GEMINI_ENVIRONMENTS accepts production, test and sandbox.")
if MCP_LOCAL_ISSUER == _PRODUCTION_ORIGIN or MCP_LOCAL_FRONTEND_ORIGIN == _PRODUCTION_ORIGIN:
    MCP_GEMINI_ENVIRONMENTS &= {"production"}

MCP_LOCAL_RESOURCE = MCP_LOCAL_ISSUER + "/mcp"
MCP_LOOPBACK_ONLY = False
ALLOWED_HOSTS = [urlsplit(MCP_LOCAL_ISSUER).hostname]
DEBUG = False
ROOT_URLCONF = "config.mcp_local_urls"
INSTALLED_APPS = [*base.INSTALLED_APPS, "oauth2_provider", "teamboard_mcp"]
CORS_ALLOW_HEADERS = (*default_headers, "x-teamboard-ai-interaction")
CORS_ALLOWED_ORIGINS = [MCP_LOCAL_FRONTEND_ORIGIN]
CSRF_TRUSTED_ORIGINS = [MCP_LOCAL_FRONTEND_ORIGIN]
REFRESH_TOKEN_COOKIE_SECURE = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
OAUTH2_PROVIDER = oauth_settings(MCP_LOCAL_ISSUER, ["https"], confidential=True)
OAUTH2_PROVIDER["DCR_ENABLED"] = bool(MCP_CLIENT_CALLBACKS or MCP_GEMINI_ENVIRONMENTS)
LOGGING = {
    **PRODUCTION_LOGGING,
    "handlers": {**PRODUCTION_LOGGING["handlers"], **OAUTH_LOGGING["handlers"]},
    "loggers": {**PRODUCTION_LOGGING["loggers"], **OAUTH_LOGGING["loggers"]},
}
