
from io import BytesIO

from rest_framework.exceptions import APIException
from rest_framework.parsers import JSONParser
from rest_framework.throttling import ScopedRateThrottle


class ContactPayloadTooLarge(APIException):
    status_code = 413
    default_detail = "Contact request payload is too large."
    default_code = "payload_too_large"


class LimitedJSONParser(JSONParser):
    """
    Limit public website JSON payloads before decoding them.

    The limit applies to the actual request stream,
    not only the untrusted Content-Length header.
    """

    max_bytes = 32 * 1024
    exception_class = APIException

    def parse(self, stream, media_type=None, parser_context=None):
        payload = bytearray()

        while len(payload) <= self.max_bytes:
            remaining = self.max_bytes + 1 - len(payload)
            chunk = stream.read(min(8192, remaining))

            if not chunk:
                break

            payload.extend(chunk)

            if len(payload) > self.max_bytes:
                raise self.exception_class()

        return super().parse(
            BytesIO(bytes(payload)),
            media_type=media_type,
            parser_context=parser_context,
        )


class LimitedContactJSONParser(LimitedJSONParser):
    exception_class = ContactPayloadTooLarge


class CommentPayloadTooLarge(APIException):
    status_code = 413
    default_detail = "Comment request payload is too large."
    default_code = "payload_too_large"


class LimitedCommentJSONParser(LimitedJSONParser):
    exception_class = CommentPayloadTooLarge


class ContactSubmissionThrottle(ScopedRateThrottle):
    """
    Do not trust client-supplied forwarding headers.

    Use the address observed by Django. Trusted proxy
    IP forwarding must be configured at deployment.
    """

    def get_ident(self, request):
        return request.META.get("REMOTE_ADDR") or "unknown"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}
