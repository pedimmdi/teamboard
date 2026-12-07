from ipaddress import ip_address
from time import time

from django.conf import settings
from django.core.cache import cache
from django.utils.crypto import salted_hmac
from rest_framework.throttling import ScopedRateThrottle, UserRateThrottle


class AccountRateThrottle(ScopedRateThrottle):
    """Use trusted transport identity and atomic, expiring quotas."""

    def get_ident(self, request):
        try:
            address = ip_address(request.META.get("REMOTE_ADDR", ""))
        except ValueError:
            return "unknown"
        return str(getattr(address, "ipv4_mapped", None) or address)

    def allow_request(self, request, view):
        self.scope = getattr(view, "throttle_scope", None)
        if not self.scope:
            return True
        self.retry_after = None
        scope = self.scope
        requests, duration = self.parse_rate(self.get_rate())
        authenticated = request.user and request.user.is_authenticated
        kind = "account" if authenticated else "peer"
        identity = str(request.user.pk) if authenticated else self.get_ident(request)
        if not self.consume(scope, kind, identity, requests, duration):
            return False
        if scope in settings.ACCOUNT_EMAIL_THROTTLE_LIMITS:
            email = request.data.get("email") if hasattr(request.data, "get") else None
            if isinstance(email, str) and 0 < len(email.strip()) <= 254:
                return self.consume(scope, "email", email.strip().lower(), *settings.ACCOUNT_EMAIL_THROTTLE_LIMITS[scope])
        return True

    def consume(self, scope, kind, value, limit, duration):
        now = int(time())
        window, elapsed = divmod(now, duration)
        identity = salted_hmac("teamboard.account-rate", value, algorithm="sha256").hexdigest()
        key = f"account-rate:{scope}:{kind}:{window}:{identity}"
        if cache.add(key, 1, timeout=2 * duration) or cache.incr(key) <= limit:
            return True
        self.retry_after = duration - elapsed
        return False

    def wait(self):
        return self.retry_after


class AvatarUploadThrottle(UserRateThrottle):
    scope = "avatar_upload"

    def allow_request(self, request, view):
        if request.method != "PATCH" or "avatar" not in request.FILES:
            return True
        return super().allow_request(request, view)
