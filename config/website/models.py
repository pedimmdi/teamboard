
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from accounts.avatar_cleanup import is_avatar_key


class ContactReply(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey("ContactMessage", on_delete=models.CASCADE, related_name="replies")
    body = models.TextField(max_length=10000)
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, default="queued", choices=[
        ("queued", "Queued"), ("retrying", "Retrying"), ("sent", "Sent"), ("failed", "Failed"),
    ])
    last_error = models.CharField(max_length=100, blank=True)


class ContactMessage(models.Model):
    """
    A private contact submission from the public website.

    Submissions do not require a registered Teamboard user.
    """

    class Status(models.TextChoices):
        NEW = "new", "New"
        REVIEWED = "reviewed", "Reviewed"
        CLOSED = "closed", "Closed"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    name = models.CharField(max_length=120)
    email = models.EmailField()
    subject = models.CharField(max_length=180)
    message = models.TextField(max_length=5000)

    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.NEW,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]

        indexes = [
            models.Index(
                fields=["status", "-created_at"],
                name="website_contact_status_idx",
            ),
        ]

        constraints = [
            models.CheckConstraint(
                condition=Q(
                    status__in=["new", "reviewed", "closed"]
                ),
                name="website_contact_status_valid",
            ),
        ]

    def __str__(self):
        return self.subject


class BlogPost(models.Model):
    """
    A simple editorial blog post.

    Public APIs must expose only published posts whose
    publication date has been reached.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    title = models.CharField(max_length=200)

    slug = models.SlugField(
        max_length=180,
        unique=True,
        allow_unicode=True,
    )

    author_name = models.CharField(max_length=100, blank=True)
    author_name_fa = models.CharField(max_length=100, blank=True)

    excerpt = models.CharField(
        max_length=400,
        blank=True,
    )

    # Markdown text; never render as untrusted raw HTML.
    content = models.TextField(max_length=50000)
    title_fa = models.CharField(max_length=200, blank=True)
    excerpt_fa = models.CharField(max_length=400, blank=True)
    content_fa = models.TextField(max_length=50000, blank=True)
    cover_alt = models.CharField(max_length=250, blank=True)
    cover_alt_fa = models.CharField(max_length=250, blank=True)
    seo_title = models.CharField(max_length=100, blank=True)
    seo_title_fa = models.CharField(max_length=100, blank=True)
    seo_description = models.CharField(max_length=250, blank=True)
    seo_description_fa = models.CharField(max_length=250, blank=True)

    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.DRAFT,
    )

    published_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]

        indexes = [
            models.Index(
                fields=["status", "-published_at"],
                name="website_post_public_idx",
            ),
        ]

        constraints = [
            models.CheckConstraint(
                condition=Q(
                    status__in=["draft", "published"]
                ),
                name="website_post_status_valid",
            ),
            models.CheckConstraint(
                condition=(
                    ~Q(status="published")
                    | Q(published_at__isnull=False)
                ),
                name="website_post_publish_date",
            ),
        ]

    @property
    def has_persian_translation(self):
        return bool(self.title_fa and self.content_fa)

    def __str__(self):
        return self.title


class BlogImage(models.Model):
    """Re-encoded editorial images, fetched separately from article text."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    post = models.ForeignKey(BlogPost, null=True, on_delete=models.CASCADE, related_name="images")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    is_cover = models.BooleanField(default=False)
    width = models.PositiveIntegerField()
    height = models.PositiveIntegerField()
    data = models.BinaryField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("post",), condition=Q(is_cover=True), name="website_one_blog_cover"),
        ]


class BlogLike(models.Model):
    post = models.ForeignKey(BlogPost, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("post", "user"), name="website_one_like_per_user"),
        ]


class BlogComment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    post = models.ForeignKey(BlogPost, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    reply_to = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="replies",
    )
    content = models.TextField(max_length=2000)
    is_visible = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["post", "-created_at", "-id"], condition=Q(is_visible=True),
                         name="website_blog_comments_idx"),
        ]

    def __str__(self):
        return self.content[:80]

    @property
    def public_author_name(self):
        # Never fall back to an account email on a public article.
        profile = getattr(self.author, "profile", None)
        return profile.full_name if profile else ""

    @property
    def author_avatar(self):
        profile = getattr(self.author, "profile", None)
        avatar = profile.avatar if profile else None
        if avatar and is_avatar_key(avatar.name) and avatar.name.startswith(f"profile_images/{self.author_id}/"):
            return avatar
        return None

    @property
    def visible_parent(self):
        parent = self.reply_to
        if parent and parent.post_id == self.post_id and parent.is_visible:
            return parent
        return None
