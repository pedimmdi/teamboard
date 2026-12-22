from io import BytesIO

from django import forms
from django.db.models import Q
from django.urls import Resolver404, resolve, reverse
from django.utils.html import escape, format_html
from markdown_it import MarkdownIt
from markdown_it.tree import SyntaxTreeNode
from PIL import Image, ImageOps

from website.models import BlogImage, BlogPost


def prepare_image(upload):
    """Re-encode a bounded, single-frame upload and discard the filename and metadata."""
    if not upload or upload.size > 5 * 1024 * 1024:
        raise forms.ValidationError("Choose an image up to 5 MB")
    try:
        with Image.open(upload, formats=["PNG", "JPEG", "WEBP"]) as source:
            if max(source.size) > 4096 or getattr(source, "is_animated", False):
                raise forms.ValidationError("Use a still image no larger than 4096 × 4096 pixels")
            image = ImageOps.exif_transpose(source)
            image.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
            image = image.convert("RGBA" if image.has_transparency_data else "RGB")
            image.info.clear()
            buffer = BytesIO()
            image.save(buffer, "WEBP", quality=85)
            return {"width": image.width, "height": image.height, "data": buffer.getvalue()}
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
        raise forms.ValidationError("Choose a valid JPEG, PNG or WebP image") from error


def managed_image_id(url):
    if url.startswith("/"):
        try:
            match = resolve(url)
        except Resolver404:
            return None
        if match.view_name == "website_api_v1:blog_image":
            return match.kwargs["image_id"]
    return None


def inline_image_ids(markdown):
    tree = SyntaxTreeNode(MarkdownIt("commonmark", {"html": False}).parse(markdown))
    for node in tree.walk():
        if node.type == "image" and (image_id := managed_image_id(node.attrs["src"])):
            yield image_id


def render_preview(markdown):
    # Do not let previewing a draft contact third parties, execute raw HTML or navigate away.
    parser = MarkdownIt("commonmark", {"html": False})

    def render_image(tokens, index, options, env):
        image = tokens[index]
        image_id = managed_image_id(image.attrGet("src"))
        if not image_id:
            return escape(image.content)
        url = reverse("admin:website_blogpost_image", args=[image_id])
        return format_html('<img src="{}" alt="{}">', url, image.content)

    parser.renderer.rules["image"] = render_image
    parser.renderer.rules["link_open"] = lambda *_: '<span class="editor-link">'
    parser.renderer.rules["link_close"] = lambda *_: "</span>"
    return parser.render(markdown)


class BlogPostForm(forms.ModelForm):
    cover_upload = forms.FileField(
        required=False, label="Upload or replace cover",
        help_text="JPEG, PNG or WebP · Up to 5 MB and 4096 × 4096 pixels",
        widget=forms.FileInput(attrs={"accept": "image/png,image/jpeg,image/webp"}),
    )
    remove_cover = forms.BooleanField(required=False)

    class Meta:
        model = BlogPost
        fields = "__all__"
        labels = {
            "title_fa": "عنوان فارسی",
            "excerpt_fa": "خلاصهٔ فارسی",
            "content_fa": "متن فارسی (Markdown)",
            "cover_alt_fa": "متن جایگزین تصویر",
            "seo_title": "SEO title",
            "seo_title_fa": "عنوان در نتایج جست‌وجو",
            "seo_description": "Meta description",
            "seo_description_fa": "توضیح کوتاه در نتایج جست‌وجو",
        }
        widgets = {
            "content": forms.Textarea(attrs={"dir": "ltr", "lang": "en", "rows": 16}),
            "excerpt": forms.Textarea(attrs={"rows": 3}),
            "title_fa": forms.TextInput(attrs={"dir": "rtl", "lang": "fa", "size": 60}),
            "excerpt_fa": forms.Textarea(attrs={"dir": "rtl", "lang": "fa", "rows": 3}),
            "content_fa": forms.Textarea(attrs={"dir": "rtl", "lang": "fa", "rows": 16}),
            "cover_alt_fa": forms.TextInput(attrs={"dir": "rtl", "lang": "fa"}),
            "seo_title_fa": forms.TextInput(attrs={"dir": "rtl", "lang": "fa"}),
            "seo_description_fa": forms.Textarea(attrs={"dir": "rtl", "lang": "fa", "rows": 3}),
            "seo_description": forms.Textarea(attrs={"rows": 3}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in ("content", "content_fa"):
            if field in self.fields:
                self.fields[field].widget.attrs.update({
                    "data-preview-url": reverse("admin:website_blogpost_preview"),
                    "data-upload-url": reverse("admin:website_blogpost_upload"),
                })

    def clean_cover_upload(self):
        upload = self.cleaned_data["cover_upload"]
        return prepare_image(upload) if upload else None

    def clean(self):
        data = super().clean()
        if data.get("cover_upload") and data.get("remove_cover"):
            self.add_error("remove_cover", "Choose either replacement or removal")
        # Admin saves within a transaction. Lock pending uploads before assigning them
        # so two simultaneous drafts cannot claim the same unpublished image.
        self.inline_ids = set()
        for field in ("content", "content_fa"):
            ids = set(inline_image_ids(data.get(field, "")))
            if not ids:
                continue
            available = BlogImage.objects.select_for_update().filter(
                Q(post_id=self.instance.pk) | Q(post__isnull=True, uploaded_by=self.editor_user),
                pk__in=ids, is_cover=False,
            ).values_list("pk", flat=True)
            if ids.difference(available):
                self.add_error(field, "Upload these images again using this article’s editor")
            self.inline_ids.update(ids)
        return data
