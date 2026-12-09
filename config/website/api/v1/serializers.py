from rest_framework import serializers

from website.models import BlogPost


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
            "published_at",
            "updated_at",
            "has_persian_translation",
        )

        read_only_fields = fields


class PublicBlogPostDetailSerializer(PublicBlogPostSerializer):
    """
    Public article details, including Markdown content.
    """

    content = serializers.CharField(source="public_content", read_only=True)

    class Meta:
        model = BlogPost

        fields = (
            "id",
            "title",
            "slug",
            "excerpt",
            "content",
            "published_at",
            "updated_at",
            "has_persian_translation",
        )

        read_only_fields = fields


class PublicBlogSitemapSerializer(serializers.ModelSerializer):
    has_persian_translation = serializers.BooleanField(source="translation_available", read_only=True)

    class Meta:
        model = BlogPost
        fields = ("slug", "published_at", "updated_at", "has_persian_translation")
        read_only_fields = fields


class PublicWebsitePolicySerializer(serializers.Serializer):
    contact_retention_days = serializers.IntegerField(min_value=1, max_value=3650, read_only=True)
