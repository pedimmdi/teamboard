
from django.conf import settings
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiResponse,
    extend_schema,
    extend_schema_view,
)

from rest_framework import (
    generics,
    permissions,
    status,
)
from rest_framework.response import Response

from website.services import (
    create_contact_message,
    get_public_blog_projection,
    get_public_sitemap_projection,
)
from website.security import (
    ContactSubmissionThrottle,
    LimitedContactJSONParser,
)

from .pagination import PublicBlogPagination, PublicBlogSitemapPagination
from .serializers import (
    ContactMessageSubmitResponseSerializer,
    ContactMessageSubmitSerializer,
    PublicBlogPostDetailSerializer,
    PublicBlogPostListSerializer,
    PublicBlogSitemapSerializer,
    PublicWebsitePolicySerializer,
)


BLOG_LANGUAGE = OpenApiParameter(
    "lang", str, enum=["en", "fa"], default="en",
    description="Language of the article content.",
)


class ContactMessageSubmitView(generics.GenericAPIView):
    """
    Public, write-only contact endpoint.
    """

    serializer_class = ContactMessageSubmitSerializer

    permission_classes = [permissions.AllowAny]

    parser_classes = [LimitedContactJSONParser]

    throttle_classes = [ContactSubmissionThrottle]
    throttle_scope = "website_contact"

    http_method_names = ["post", "options"]

    @extend_schema(
        tags=["Website"],
        operation_id="website_contact_submit",
        summary="Submit a public contact message",
        description=(
            "Guests provide a name and email. With a valid account access token, "
            "the server derives both fields from the account. "
            "Submitted messages are private and cannot "
            "be retrieved through this endpoint."
        ),
        request=ContactMessageSubmitSerializer,
        responses={
            201: ContactMessageSubmitResponseSerializer,
            400: OpenApiResponse(
                description="Invalid contact form data."
            ),
            401: OpenApiResponse(description="The supplied access token is invalid."),
            413: OpenApiResponse(
                description="Contact JSON payload exceeds 32 KB."
            ),
            415: OpenApiResponse(
                description="Only JSON requests are accepted."
            ),
            429: OpenApiResponse(
                description="Contact form rate limit exceeded."
            ),
        },
    )
    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        validated_data = dict(serializer.validated_data)

        # Discard simple bot submissions without disclosing
        # the spam-detection rule to the sender.
        if not validated_data.pop("website_url", ""):
            create_contact_message(**validated_data)

        return Response(
            {"detail": "Your message has been received."},
            status=status.HTTP_201_CREATED,
        )


@extend_schema_view(
    get=extend_schema(
        tags=["Website"],
        operation_id="website_blog_list",
        summary="List published blog posts",
        description=(
            "Returns paginated public blog posts ordered "
            "by publication date, newest first. "
            "Drafts and future scheduled posts are excluded. "
            "The Persian list includes only articles with a translation."
        ),
        parameters=[BLOG_LANGUAGE],
        auth=[],
    ),
)
class PublicBlogPostListView(generics.ListAPIView):
    """
    Public read-only article listing.
    """

    serializer_class = PublicBlogPostListSerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    pagination_class = PublicBlogPagination

    http_method_names = ["get", "head", "options"]

    def get_queryset(self):
        return get_public_blog_projection(persian=self.request.query_params.get("lang") == "fa")


@extend_schema_view(
    get=extend_schema(
        tags=["Website"],
        operation_id="website_blog_detail",
        summary="Retrieve a published blog post",
        description=(
            "Returns a published article by its slug. "
            "Drafts, unpublished posts, and future "
            "scheduled posts return 404. "
            "The original article is returned if no Persian translation is available."
        ),
        parameters=[BLOG_LANGUAGE],
        auth=[],
        responses={
            200: PublicBlogPostDetailSerializer,
            404: OpenApiResponse(
                description="Published article not found."
            ),
        },
    ),
)
class PublicBlogPostDetailView(generics.RetrieveAPIView):
    """
    Public read-only article details.
    """

    serializer_class = PublicBlogPostDetailSerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    lookup_field = "slug"
    lookup_url_kwarg = "slug"

    http_method_names = ["get", "head", "options"]

    def get_queryset(self):
        return get_public_blog_projection(persian=self.request.query_params.get("lang") == "fa", detail=True)


@extend_schema_view(
    get=extend_schema(
        tags=["Website"],
        operation_id="website_blog_sitemap",
        summary="List published article sitemap entries",
        auth=[],
    ),
)
class PublicBlogSitemapView(generics.ListAPIView):
    serializer_class = PublicBlogSitemapSerializer
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    pagination_class = PublicBlogSitemapPagination
    http_method_names = ["get", "head", "options"]

    def get_queryset(self):
        return get_public_sitemap_projection()


class PublicWebsitePolicyView(generics.GenericAPIView):
    serializer_class = PublicWebsitePolicySerializer
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = []
    http_method_names = ["get", "head", "options"]

    @extend_schema(
        tags=["Website"],
        operation_id="website_policy",
        summary="Read the public contact retention policy",
        auth=[],
    )
    def get(self, request, *args, **kwargs):
        serializer = self.get_serializer({"contact_retention_days": settings.WEBSITE_CONTACT_RETENTION_DAYS})
        return Response(serializer.data)
