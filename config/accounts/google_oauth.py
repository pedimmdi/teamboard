import base64
import hashlib
import json
import secrets
from time import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import jwt
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.http import HttpResponseRedirect, JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from accounts.api.v1.serializers import issue_session_tokens
from accounts.models import GoogleIdentity, User
from accounts.throttling import AccountRateThrottle

SESSION_KEY = "teamboard_google_oauth"
GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
jwks = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", timeout=6)


def callback_url():
    return f"{settings.FRONTEND_URL.rstrip('/')}/api/v1/accounts/google/callback/"


def redirect_login(result):
    response = HttpResponseRedirect(f"{settings.FRONTEND_URL.rstrip('/')}/login?google={result}")
    response["Referrer-Policy"] = "no-referrer"
    return response


def google_enabled():
    return bool(settings.GOOGLE_OAUTH_CLIENT_ID and settings.GOOGLE_OAUTH_CLIENT_SECRET)


@never_cache
@require_GET
def google_start(request):
    if not google_enabled():
        return redirect_login("unavailable")
    throttle = AccountRateThrottle()
    if not throttle.consume("google_start", "peer", throttle.get_ident(request), 15, 60):
        return JsonResponse({"detail": "Too many requests."}, status=429, headers={"Retry-After": str(throttle.wait())})
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    request.session[SESSION_KEY] = {"state": state, "nonce": nonce, "verifier": verifier, "expires": time() + 600}
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    params = {
        "client_id": settings.GOOGLE_OAUTH_CLIENT_ID, "redirect_uri": callback_url(),
        "response_type": "code", "scope": "openid email", "state": state, "nonce": nonce,
        "code_challenge": challenge, "code_challenge_method": "S256", "prompt": "select_account",
    }
    response = HttpResponseRedirect(f"{GOOGLE_AUTH}?{urlencode(params)}")
    response["Referrer-Policy"] = "no-referrer"
    return response


def google_claims(code, flow):
    body = urlencode({
        "code": code, "client_id": settings.GOOGLE_OAUTH_CLIENT_ID,
        "client_secret": settings.GOOGLE_OAUTH_CLIENT_SECRET, "redirect_uri": callback_url(),
        "grant_type": "authorization_code", "code_verifier": flow["verifier"],
    }).encode()
    with urlopen(Request(GOOGLE_TOKEN, data=body, headers={"Content-Type": "application/x-www-form-urlencoded"}), timeout=8) as response:
        token = json.loads(response.read(65536))["id_token"]
    claims = jwt.decode(token, jwks.get_signing_key_from_jwt(token).key, algorithms=["RS256"], audience=settings.GOOGLE_OAUTH_CLIENT_ID,
        issuer=["https://accounts.google.com", "accounts.google.com"], options={"require": ["iss", "aud", "exp", "iat", "sub", "nonce"]})
    if claims["nonce"] != flow["nonce"] or claims.get("email_verified") is not True:
        raise ValidationError("Google identity was not verified.")
    if claims.get("azp", settings.GOOGLE_OAUTH_CLIENT_ID) != settings.GOOGLE_OAUTH_CLIENT_ID:
        raise ValidationError("Unexpected Google client.")
    validate_email(claims.get("email", ""))
    return claims


@transaction.atomic
def google_user(claims):
    identity = GoogleIdentity.objects.select_related("user").filter(subject=claims["sub"]).first()
    if identity:
        return identity.user if identity.user.is_active and identity.user.is_email_verified else None
    email = claims["email"]
    if not email.lower().endswith("@gmail.com") and not claims.get("hd"):
        # Google cannot establish current ownership of an external mailbox.
        return None
    user = User.objects.select_for_update().filter(email__iexact=email).first()
    if user:
        # Google is authoritative for Gmail, and TeamBoard has verified the same mailbox.
        if not (email.lower().endswith("@gmail.com") and user.is_active and user.is_email_verified):
            return None
        if GoogleIdentity.objects.filter(user=user).exists():
            return None
    else:
        user = User.objects.create_user(email=email, is_email_verified=True)
    GoogleIdentity.objects.create(user=user, subject=claims["sub"])
    return user


@never_cache
@require_GET
def google_callback(request):
    flow = request.session.pop(SESSION_KEY, None)
    state, code = request.GET.get("state", ""), request.GET.get("code", "")
    if not google_enabled() or not flow or flow["expires"] <= time() or not state.isascii() or not secrets.compare_digest(flow["state"], state) or not 1 <= len(code) <= 4096:
        return redirect_login("failed")
    try:
        user = google_user(google_claims(code, flow))
    except (OSError, ValueError, KeyError, TypeError, jwt.PyJWTError, ValidationError, IntegrityError):
        return redirect_login("failed")
    if user is None:
        return redirect_login("account")
    request.session.cycle_key()
    response = redirect_login("success")
    response.set_cookie(settings.REFRESH_TOKEN_COOKIE_NAME, issue_session_tokens(user, request)["refresh"],
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        path=settings.REFRESH_TOKEN_COOKIE_PATH, secure=settings.REFRESH_TOKEN_COOKIE_SECURE,
        httponly=True, samesite=settings.REFRESH_TOKEN_COOKIE_SAMESITE)
    return response
