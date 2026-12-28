from django.urls import reverse
from rest_framework import serializers

from website.models import BlogComment, BlogPost


class ContactMessageSubmitSerializer(serializers.Serializer):
    name = serializers.CharField(
        max_length=120,
        trim_whitespace=True,
        required=False,
    )

    email = serializers.EmailField(
        max_length=254,
        required=False,
    )

    subject = serializers.CharField(
        max_length=180,
        trim_whitespace=True,
    )

    message = serializers.CharField(
        max_length=5000,
        trim_whitespace=True,
    )

    # Optional spam trap. Real visitors leave it empty.
    website_url = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=200,
        trim_whitespace=True,
        write_only=True,
    )

    def validate_email(self, value):
        return value.strip().lower()

    def get_fields(self):
        fields = super().get_fields()
        request = self.context.get("request")
        if request is not None and request.user.is_authenticated:
            fields["name"].read_only = True
            fields["email"].read_only = True
        return fields

    def validate(self, attrs):
        request = self.context.get("request")
        if request is not None and request.user.is_authenticated:
            user = request.user
            name = " ".join(user.profile.full_name.split())
            attrs.update(name=(name or user.email)[:120], email=user.email)
        else:
            missing = {field: "This field is required." for field in ("name", "email") if field not in attrs}
            if missing:
                raise serializers.ValidationError(missing)
        for field in ("name", "subject", "message"):
            if "\x00" in attrs[field]:
                raise serializers.ValidationError({
                    field: "Null characters are not allowed."
                })

        for field in ("name", "subject"):
            if "\r" in attrs[field] or "\n" in attrs[field]:
                raise serializers.ValidationError({
                    field: "Line breaks are not allowed."
                })

        return attrs


class ContactMessageSubmitResponseSerializer(serializers.Serializer):
    detail = serializers.CharField(read_only=True)


class PublicBlogPostSerializer(serializers.ModelSerializer):
    has_persian_translation = serializers.BooleanField(source="translation_available", read_only=True)
    title = serializers.CharField(source="public_title", read_only=True)
    excerpt = serializers.CharField(source="public_excerpt", read_only=True)
    cover_image = serializers.SerializerMethodField(allow_null=True)
    cover_alt = serializers.CharField(source="public_cover_alt", read_only=True)
    cover_width = serializers.IntegerField(read_only=True, allow_null=True)
    cover_height = serializers.IntegerField(read_only=True, allow_null=True)

    def get_cover_image(self, obj) -> str | None:
        if obj["cover_id"]:
            return reverse("website_api_v1:blog_image", args=[obj["cover_id"]])
        return None


class PublicBlogPostListSerializer(PublicBlogPostSerializer):
    """
    A lightweight article representation for blog listings.
    """

    class Meta:
        model = BlogPost

        fields = (
            "id",
            "title",
            "slug",
            "excerpt",
            "cover_image",
            "cover_alt",
            "cover_width",
            "cover_height",
            "published_at",
            "updated_at",
            "has_persian_translation",
        )

        read_only_fields = fields


class PublicBlogPostDetailSerializer(PublicBlogPostSerializer):
    """
    Public article details, including Markdown content.
    """

    author_name = serializers.CharField(source="public_author_name", read_only=True)
    content = serializers.CharField(source="public_content", read_only=True)
    seo_title = serializers.CharField(source="public_seo_title", read_only=True)
    seo_description = serializers.CharField(source="public_seo_description", read_only=True)

    class Meta:
        model = BlogPost

        fields = (
            "id",
            "title",
            "slug",
            "excerpt",
            "content",
            "author_name",
            "cover_image",
            "cover_alt",
            "cover_width",
            "cover_height",
            "seo_title",
            "seo_description",
            "published_at",
            "updated_at",
            "has_persian_translation",
        )

        read_only_fields = fields


class BlogCommentInputSerializer(serializers.Serializer):
    content = serializers.CharField(max_length=2000)
    reply_to = serializers.UUIDField(required=False, allow_null=True)
    expected_author = serializers.IntegerField(
        required=False, min_value=1, help_text="Reject publication if the signed-in account has changed."
    )


class BlogReplyPreviewSerializer(serializers.Serializer):
    id = serializers.UUIDField(read_only=True)
    author_name = serializers.CharField(source="public_author_name", read_only=True)
    content = serializers.SerializerMethodField()

    def get_content(self, obj) -> str:
        text = " ".join(obj.content.split())
        return text if len(text) <= 160 else text[:159].rstrip() + "…"


class BlogCommentSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="public_author_name", read_only=True)
    author_avatar = serializers.SerializerMethodField(allow_null=True)
    reply_to = BlogReplyPreviewSerializer(source="visible_parent", read_only=True, allow_null=True)
    is_own = serializers.SerializerMethodField()

    class Meta:
        model = BlogComment
        fields = ("id", "content", "author_name", "author_avatar", "reply_to", "created_at", "is_own")
        read_only_fields = fields

    def get_author_avatar(self, obj) -> str | None:
        if not obj.author_avatar:
            return None
        path = reverse("website_api_v1:blog_comment_avatar", args=[obj.id])
        return self.context["request"].build_absolute_uri(path)

    def get_is_own(self, obj) -> bool:
        return self.context["request"].user.pk == obj.author_id


class BlogLikeSerializer(serializers.Serializer):
    like_count = serializers.IntegerField(read_only=True)
    liked = serializers.BooleanField(read_only=True)


class BlogDiscussionSerializer(BlogLikeSerializer):
    count = serializers.IntegerField(read_only=True)
    next = serializers.URLField(allow_null=True, read_only=True)
    previous = serializers.URLField(allow_null=True, read_only=True)
    results = BlogCommentSerializer(many=True, read_only=True)


class PublicBlogSitemapSerializer(serializers.ModelSerializer):
    has_persian_translation = serializers.BooleanField(source="translation_available", read_only=True)

    class Meta:
        model = BlogPost
        fields = ("slug", "published_at", "updated_at", "has_persian_translation")
        read_only_fields = fields


class PublicWebsitePolicySerializer(serializers.Serializer):
    contact_retention_days = serializers.IntegerField(min_value=1, max_value=3650, read_only=True)
