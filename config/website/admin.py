
from datetime import timedelta
from uuid import uuid4

from django import forms
from django.conf import settings
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.db.models import Q
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import path, reverse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.utils.html import format_html
from django.views.decorators.http import require_POST, require_safe

from website.editor import BlogPostForm, prepare_image, render_preview
from website.models import BlogComment, BlogImage, BlogPost, ContactMessage, ContactReply
from website.services import queue_contact_reply


class ContactReplyForm(forms.ModelForm):
    reply_body = forms.CharField(label="Send a support reply", widget=forms.Textarea(attrs={"rows": 5}), required=False, max_length=10000)
    reply_id = forms.UUIDField(required=False, widget=forms.HiddenInput, initial=uuid4)

    def clean(self):
        data = super().clean()
        if data.get("reply_body") and not (data.get("reply_id") and settings.CONTACT_SUPPORT_FROM_EMAIL):
            self.add_error("reply_body", "Configure the support sender and reopen the reply form.")
        return data


class ContactReplyHistory(admin.TabularInline):
    model = ContactReply
    extra = 0
    can_delete = False
    fields = readonly_fields = ("body", "created_at", "status", "sent_at", "last_error")

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(ContactMessage)
class ContactMessageAdmin(admin.ModelAdmin):
    """
    Private contact inbox.

    Administrators may review and update the status,
    but must not modify the original submission.
    """

    list_display = (
        "subject",
        "name",
        "email",
        "status",
        "created_at",
    )
    form = ContactReplyForm
    inlines = [ContactReplyHistory]

    list_filter = (
        "status",
        "created_at",
    )

    search_fields = (
        "subject",
        "name",
        "email",
        "message",
    )

    ordering = ("-created_at", "-id")

    readonly_fields = (
        "id",
        "name",
        "email",
        "subject",
        "message",
        "created_at",
        "updated_at",
    )

    fields = (
        "id",
        "name",
        "email",
        "subject",
        "message",
        "status",
        "created_at",
        "updated_at",
        "reply_body",
        "reply_id",
    )

    list_per_page = 25
    show_full_result_count = False

    # Do not allow accidental bulk deletion.
    actions = None

    def has_add_permission(self, request):
        # Messages must originate from the public Contact API.
        return False

    def has_delete_permission(self, request, obj=None):
        # Retain the original submission while it is reviewed.
        return False

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if form.cleaned_data.get("reply_body") and queue_contact_reply(message=obj, reply_id=form.cleaned_data["reply_id"], body=form.cleaned_data["reply_body"]):
            self.message_user(request, "Support reply queued for delivery.")


@admin.register(BlogPost)
class BlogPostAdmin(admin.ModelAdmin):
    """
    Editorial administration for public blog content.

    Only published posts with published_at <= now
    are exposed by the separate public Blog API.
    """

    form = BlogPostForm

    class Media:
        js = ("website/blog-editor.js",)
        css = {"all": ("website/blog-editor.css",)}

    list_display = (
        "title",
        "slug",
        "status",
        "published_at",
        "updated_at",
    )

    list_filter = (
        "status",
        "published_at",
        "created_at",
    )

    search_fields = (
        "title",
        "slug",
        "excerpt",
        "title_fa",
        "excerpt_fa",
    )

    ordering = ("-created_at", "-id")

    readonly_fields = (
        "id",
        "cover_preview",
        "created_at",
        "updated_at",
    )

    fieldsets = (
        (None, {"fields": ("id", "title", "slug", "author_name", "excerpt", "content")}),
        ("ترجمهٔ فارسی", {
            "fields": ("title_fa", "author_name_fa", "excerpt_fa", "content_fa"),
            "description": "برای انتشار نسخهٔ فارسی، عنوان و متن را کامل کنید؛ نوشتن خلاصه اختیاری است",
        }),
        ("Cover image", {"fields": ("cover_preview", "cover_upload", "remove_cover", "cover_alt", "cover_alt_fa")}),
        ("Search and sharing", {
            "fields": ("seo_title", "seo_description", "seo_title_fa", "seo_description_fa"),
            "description": "Leave these fields blank to use the article title and excerpt",
        }),
        ("Publication", {"fields": ("status", "published_at", "created_at", "updated_at")}),
    )

    list_per_page = 25
    show_full_result_count = False

    date_hierarchy = "created_at"

    def get_form(self, request, obj=None, **kwargs):
        form = super().get_form(request, obj, **kwargs)

        class EditorForm(form):
            editor_user = request.user

        return EditorForm

    def get_urls(self):
        protected = self.admin_site.admin_view
        return [
            path("upload/", protected(self.upload_image), name="website_blogpost_upload"),
            path("preview/", protected(self.preview), name="website_blogpost_preview"),
            path("image/<uuid:image_id>/", protected(self.image), name="website_blogpost_image"),
        ] + super().get_urls()

    @method_decorator(require_POST)
    def upload_image(self, request):
        if not (self.has_add_permission(request) or self.has_change_permission(request)):
            raise PermissionDenied
        try:
            data = prepare_image(request.FILES.get("image"))
        except forms.ValidationError as exc:
            return JsonResponse({"error": exc.messages[0]}, status=400)
        # Abandoned uploads never become public and expire on subsequent uploads.
        BlogImage.objects.filter(post__isnull=True, created_at__lt=timezone.now() - timedelta(days=7)).delete()
        image = BlogImage.objects.create(uploaded_by=request.user, **data)
        return JsonResponse({"url": reverse("website_api_v1:blog_image", args=[image.pk])}, status=201)

    @method_decorator(require_POST)
    def preview(self, request):
        if not (self.has_add_permission(request) or self.has_change_permission(request)):
            raise PermissionDenied
        text = request.POST.get("content", "")
        if len(text) > BlogPost._meta.get_field("content").max_length:
            return JsonResponse({"error": "Article exceeds 50,000 characters"}, status=400)
        return JsonResponse({"html": render_preview(text)})

    @method_decorator(require_safe)
    def image(self, request, image_id):
        allowed = Q(post__isnull=True, uploaded_by=request.user)
        if self.has_view_or_change_permission(request):
            allowed |= Q(post__isnull=False)
        elif not self.has_add_permission(request):
            raise PermissionDenied
        image = get_object_or_404(BlogImage.objects.filter(allowed).only("data"), pk=image_id)
        return HttpResponse(bytes(image.data), content_type="image/webp")

    @admin.display(description="Current cover")
    def cover_preview(self, obj):
        cover = obj.images.filter(is_cover=True).only("id").first() if obj else None
        if cover:
            url = reverse("admin:website_blogpost_image", args=[cover.pk])
            return format_html('<img class="blog-cover" src="{}" alt="">', url)

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        cover = form.cleaned_data.get("cover_upload")
        if cover or form.cleaned_data.get("remove_cover"):
            obj.images.filter(is_cover=True).delete()
        if cover:
            obj.images.create(is_cover=True, uploaded_by=request.user, **cover)
        obj.images.filter(is_cover=False).exclude(pk__in=form.inline_ids).delete()
        BlogImage.objects.filter(
            pk__in=form.inline_ids, post__isnull=True, uploaded_by=request.user,
        ).update(post=obj)


@admin.register(BlogComment)
class BlogCommentAdmin(admin.ModelAdmin):
    list_display = ("__str__", "post", "author", "created_at", "is_visible")
    list_select_related = ("post", "author")
    list_filter = ("is_visible", "created_at")
    search_fields = ("content", "post__title", "post__title_fa")
    readonly_fields = ("post", "author", "created_at", "reply_to", "content")
    actions = ("hide", "restore")

    def has_add_permission(self, request):
        return False

    @admin.action(permissions=["change"], description="Hide selected comments")
    def hide(self, request, queryset):
        queryset.update(is_visible=False)

    @admin.action(permissions=["change"], description="Restore selected comments")
    def restore(self, request, queryset):
        queryset.update(is_visible=True)
