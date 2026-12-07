from django.conf import settings

BASE_CONTENT_POLICY = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"
BACKEND_CONTENT_POLICY = (
    f"{BASE_CONTENT_POLICY}; default-src 'self'; script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'"
)


class ContentSecurityPolicyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        policy = BACKEND_CONTENT_POLICY if settings.STRICT_BACKEND_CSP else BASE_CONTENT_POLICY
        response.headers.setdefault("Content-Security-Policy", policy)
        return response
