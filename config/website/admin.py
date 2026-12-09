
from uuid import uuid4

from django import forms
from django.conf import settings
from django.contrib import admin

from website.models import BlogPost, ContactMessage, ContactReply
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


class BlogPostForm(forms.ModelForm):
    class Meta:
        model = BlogPost
        fields = "__all__"
        labels = {
            "title_fa": "عنوان فارسی",
            "excerpt_fa": "خلاصهٔ فارسی",
            "content_fa": "متن فارسی (Markdown)",
        }
        widgets = {
            "title_fa": forms.TextInput(attrs={"dir": "rtl", "lang": "fa", "size": 60}),
            "excerpt_fa": forms.Textarea(attrs={"dir": "rtl", "lang": "fa", "rows": 3}),
            "content_fa": forms.Textarea(attrs={"dir": "rtl", "lang": "fa", "rows": 16}),
        }


@admin.register(BlogPost)
class BlogPostAdmin(admin.ModelAdmin):
    """
    Editorial administration for public blog content.

    Only published posts with published_at <= now
    are exposed by the separate public Blog API.
    """

    form = BlogPostForm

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
        "created_at",
        "updated_at",
    )

    fieldsets = (
        (None, {"fields": ("id", "title", "slug", "excerpt", "content")}),
        ("ترجمهٔ فارسی", {
            "fields": ("title_fa", "excerpt_fa", "content_fa"),
            "description": "ترجمه را می‌توانید مرحله‌به‌مرحله ذخیره کنید. پس از تکمیل عنوان و متن فارسی، نسخهٔ فارسی نوشتهٔ منتشرشده نمایش داده می‌شود. خلاصه اختیاری است.",
        }),
        ("Publication", {"fields": ("status", "published_at", "created_at", "updated_at")}),
    )

    list_per_page = 25
    show_full_result_count = False

    date_hierarchy = "created_at"
