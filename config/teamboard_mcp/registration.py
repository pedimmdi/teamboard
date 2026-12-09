import json
import logging
import secrets

from django.conf import settings
from django.http import Http404, JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from oauth2_provider.models import get_application_model

from .oauth import LocalOAuthEndpoint, oauth_error
from .security import READ_SCOPE, allowed_scopes, hosted_callback_provider


logger = logging.getLogger(__name__)
CLIENT_TYPES = {"none": "public", "client_secret_post": "confidential"}
MAX_EXACT_CALLBACKS = 4
MAX_GEMINI_CALLBACKS = 6


def reject_registration(reason, error="invalid_client_metadata"):
    logger.warning(json.dumps({"event": "mcp_oauth_registration_rejected", "reason": reason}))
    return oauth_error(error)


def unique_metadata_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError("Duplicate OAuth registration metadata fields.")
    return fields


@method_decorator(csrf_exempt, name="dispatch")
class ClientRegistrationView(LocalOAuthEndpoint, View):
    def dispatch(self, request, *args, **kwargs):
        if settings.MCP_LOOPBACK_ONLY or not (settings.MCP_CLIENT_CALLBACKS or settings.MCP_GEMINI_ENVIRONMENTS):
            raise Http404
        return super().dispatch(request, *args, **kwargs)

    def post(self, request):
        if request.content_type != "application/json" or len(request.body) > 8192:
            return reject_registration("invalid_content_type_or_size")
        try:
            data = json.loads(request.body, object_pairs_hook=unique_metadata_fields)
        except (ValueError, RecursionError):
            return reject_registration("invalid_client_metadata")
        if not isinstance(data, dict):
            return reject_registration("invalid_client_metadata")
        redirects = data.get("redirect_uris")
        method = data.get("token_endpoint_auth_method", "client_secret_post")
        if not isinstance(method, str) or method not in CLIENT_TYPES:
            return reject_registration("unsupported_client_auth_method")
        grants = data.get("grant_types", ["authorization_code", "refresh_token"])
        scope = data.get("scope", READ_SCOPE)
        if (
            not isinstance(grants, list) or "authorization_code" not in grants
            or any(grant not in ("authorization_code", "refresh_token") for grant in grants)
            or data.get("response_types", ["code"]) != ["code"]
            or not isinstance(scope, str) or not allowed_scopes(scope.split())
        ):
            return reject_registration("invalid_client_metadata")
        if not isinstance(redirects, list) or not 1 <= len(redirects) <= MAX_GEMINI_CALLBACKS:
            return reject_registration("invalid_callback_count", "invalid_redirect_uri")
        if not all(isinstance(uri, str) for uri in redirects):
            return reject_registration("invalid_callback_uri", "invalid_redirect_uri")
        if len(set(redirects)) != len(redirects):
            return reject_registration("duplicate_callback", "invalid_redirect_uri")
        providers = set()
        for uri in redirects:
            provider, reason = hosted_callback_provider(uri)
            if provider is None:
                return reject_registration(reason, "invalid_redirect_uri")
            providers.add(provider)
        if len(providers) != 1:
            return reject_registration("mixed_callback_providers", "invalid_redirect_uri")
        kind, label = providers.pop()
        if kind == "exact" and len(redirects) > MAX_EXACT_CALLBACKS:
            return reject_registration("invalid_callback_count", "invalid_redirect_uri")
        name = label.strip()
        secret = "" if method == "none" else secrets.token_urlsafe(48)
        application = get_application_model().objects.create(
            name=name, redirect_uris=" ".join(redirects), client_type=CLIENT_TYPES[method],
            authorization_grant_type="authorization-code", client_secret=secret, skip_authorization=False,
        )
        result = {
            "client_id": application.client_id, "client_name": name, "redirect_uris": redirects,
            "token_endpoint_auth_method": method, "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
        }
        if secret:
            result.update(client_secret=secret, client_secret_expires_at=0)
        return JsonResponse(result, status=201)
