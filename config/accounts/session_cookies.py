from django.conf import settings


def set_session_cookie(response, refresh_token):
    lifetime = int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds())
    response.set_cookie(
        settings.REFRESH_TOKEN_COOKIE_NAME,
        refresh_token,
        max_age=lifetime,
        path=settings.REFRESH_TOKEN_COOKIE_PATH,
        secure=settings.REFRESH_TOKEN_COOKIE_SECURE,
        httponly=True,
        samesite=settings.REFRESH_TOKEN_COOKIE_SAMESITE,
    )
    # A non-secret presence hint for public pages. It grants no access.
    response.set_cookie(
        "teamboard-session", "1", max_age=lifetime, path="/",
        secure=settings.REFRESH_TOKEN_COOKIE_SECURE, samesite="Lax",
    )
