from datetime import timedelta
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone
from PIL import Image, PngImagePlugin

from website.models import BlogComment, BlogImage, BlogPost


def image_file(width=64, height=48):
    buffer = BytesIO()
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text("Author", "Private image metadata")
    Image.new("RGB", (width, height), "green").save(buffer, "PNG", pnginfo=metadata)
    return SimpleUploadedFile("cover.png", buffer.getvalue(), content_type="image/png")


class BlogEditorTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.editor = get_user_model().objects.create_superuser(email="editor@example.com")
        cls.staff = get_user_model().objects.create_user(email="staff@example.com", is_staff=True)
        cls.article = BlogPost.objects.create(title="Article", slug="article", content="Text")
        cls.change = reverse("admin:website_blogpost_change", args=[cls.article.pk])
        cls.detail = reverse("website_api_v1:blog_detail", args=[cls.article.slug])
        cls.upload = reverse("admin:website_blogpost_upload")
        cls.preview = reverse("admin:website_blogpost_preview")

    def setUp(self):
        self.client.force_login(self.editor)
        published = timezone.localtime() - timedelta(minutes=5)
        self.fields = {
            "title": self.article.title, "slug": self.article.slug, "content": self.article.content,
            "status": BlogPost.Status.PUBLISHED, "published_at_0": published.date().isoformat(),
            "published_at_1": published.strftime("%H:%M:%S"), "_save": "Save",
        }

    def upload_inline(self):
        response = self.client.post(self.upload, {"image": image_file()})
        self.assertEqual(response.status_code, 201)
        return response.json()["url"]

    def test_editor_assets_permissions_and_csrf(self):
        form = self.client.get(self.change)
        self.assertContains(form, "website/blog-editor.js")
        self.assertContains(form, "website/blog-editor.css")
        self.assertContains(form, 'type="file"')
        self.client.force_login(self.staff)
        self.assertEqual(self.client.post(self.upload, {"image": image_file()}).status_code, 403)
        self.assertEqual(self.client.post(self.preview, {"content": "Draft"}).status_code, 403)
        csrf = Client(enforce_csrf_checks=True)
        csrf.force_login(self.editor)
        self.assertEqual(csrf.post(self.upload, {"image": image_file()}).status_code, 403)
        self.assertFalse(BlogImage.objects.exists())

    def test_cover_is_normalized_and_language_metadata_matches_article(self):
        self.fields.update({
            "title_fa": "عنوان", "content_fa": "متن",
            "cover_alt": "English alternative", "cover_alt_fa": "متن جایگزین",
            "seo_title": "Search title", "seo_title_fa": "عنوان جست‌وجو",
            "seo_description": "Summary", "seo_description_fa": "خلاصه",
        })
        response = self.client.post(self.change, {**self.fields, "cover_upload": image_file()})
        self.assertEqual(response.status_code, 302)
        with self.assertNumQueries(1):
            article = self.client.get(self.detail, {"lang": "fa"}).json()
        self.assertEqual(article["seo_title"], "عنوان جست‌وجو")
        self.assertEqual(article["seo_description"], "خلاصه")
        self.assertEqual(article["cover_alt"], "متن جایگزین")
        self.assertEqual((article["cover_width"], article["cover_height"]), (64, 48))
        cover = article["cover_image"]
        response = self.client.get(cover, HTTP_ACCEPT="image/webp")
        self.assertEqual(response["Content-Type"], "image/webp")
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertEqual(Image.open(BytesIO(response.content)).format, "WEBP")
        self.assertNotIn(b"Private image metadata", response.content)
        with self.assertNumQueries(2):
            item = self.client.get(reverse("website_api_v1:blog_list")).json()["results"][0]
        self.assertEqual(item["cover_image"], cover)
        self.assertEqual(item["cover_alt"], "English alternative")
        self.assertNotIn("seo_title", item)
        self.assertEqual(self.client.get(self.detail).json()["seo_title"], "Search title")
        self.assertContains(self.client.get(self.change), "blog-cover")
        self.assertEqual(self.client.post(self.change, self.fields).status_code, 302)
        self.assertEqual(self.client.get(self.detail).json()["cover_image"], cover)
        self.assertEqual(self.client.post(self.change, {**self.fields, "remove_cover": "on"}).status_code, 302)
        self.assertIsNone(self.client.get(self.detail).json()["cover_image"])
        missing = self.client.get(cover, HTTP_ACCEPT="image/webp")
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing["Content-Type"], "application/json")

    def test_markdown_preview_escapes_html_and_rewrites_only_managed_images(self):
        url = self.upload_inline()
        admin_url = reverse("admin:website_blogpost_image", args=[BlogImage.objects.get().pk])
        text = f'## Heading\n\n**Bold**\n\n![تصویر]({url})\n\n![remote](https://other.invalid/image.png)\n\n<script>alert(1)</script>'
        html = self.client.post(self.preview, {"content": text}).json()["html"]
        self.assertIn("<h2>Heading</h2>", html)
        self.assertIn("<strong>Bold</strong>", html)
        self.assertIn(admin_url, html)
        self.assertNotIn("other.invalid", html)
        self.assertNotIn("<script>", html)
        self.assertEqual(self.client.get(admin_url).status_code, 200)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.post(self.preview, {"content": "x" * 50001}).status_code, 400)

    def test_inline_image_follows_publication_translation_and_removal(self):
        url = self.upload_inline()
        self.fields.update(content_fa=f"![تصویر]({url})", title_fa="")
        self.assertEqual(self.client.post(self.change, self.fields).status_code, 302)
        self.assertEqual(BlogImage.objects.get().post_id, self.article.pk)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.fields["title_fa"] = "عنوان"
        self.assertEqual(self.client.post(self.change, self.fields).status_code, 302)
        self.assertEqual(self.client.get(url).status_code, 200)
        BlogPost.objects.update(published_at=timezone.now() + timedelta(days=1))
        self.assertEqual(self.client.get(url).status_code, 404)
        BlogPost.objects.update(status=BlogPost.Status.DRAFT, published_at=None)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.post(self.change, {**self.fields, "content_fa": "متن"}).status_code, 302)
        self.assertFalse(BlogImage.objects.exists())

    def test_other_editors_cannot_claim_unattached_images(self):
        url = self.upload_inline()
        image = BlogImage.objects.get()
        self.client.force_login(get_user_model().objects.create_superuser(email="another@example.com"))
        admin_url = reverse("admin:website_blogpost_image", args=[image.pk])
        self.assertEqual(self.client.get(admin_url).status_code, 404)
        fields = {**self.fields, "content": f"![image]({url})"}
        response = self.client.post(self.change, fields)
        self.assertContains(response, "Upload these images again")
        self.assertIsNone(BlogImage.objects.get().post_id)
        BlogImage.objects.update(created_at=timezone.now() - timedelta(days=8))
        self.upload_inline()
        self.assertFalse(BlogImage.objects.filter(pk=image.pk).exists())

    def test_new_post_can_claim_an_image_before_first_save(self):
        url = self.upload_inline()
        fields = {**self.fields, "slug": "new-article", "content": f"![image]({url})"}
        response = self.client.post(reverse("admin:website_blogpost_add"), fields)
        self.assertEqual(response.status_code, 302)
        self.assertEqual(self.client.get(url).status_code, 200)
        # A link in a second article must not transfer image ownership.
        self.assertContains(self.client.post(self.change, {**fields, "slug": self.article.slug}), "Upload these images again")
        self.assertEqual(BlogImage.objects.get().post.slug, "new-article")

    def test_rejects_spoofed_oversize_or_excessive_dimensions(self):
        invalid = SimpleUploadedFile("fake.png", b"<svg></svg>", content_type="image/png")
        large = SimpleUploadedFile("big.jpg", b"x" * (5 * 1024 * 1024 + 1), content_type="image/jpeg")
        for upload in (invalid, large, image_file(width=4097)):
            self.assertEqual(self.client.post(self.upload, {"image": upload}).status_code, 400)
        self.assertFalse(BlogImage.objects.exists())

    def test_comment_moderation_does_not_change_submissions(self):
        comment = BlogComment.objects.create(post=self.article, author=self.staff, content="Original")
        url = reverse("admin:website_blogcomment_changelist")
        for action in ("hide", "restore"):
            result = self.client.post(url, {"action": action, "_selected_action": str(comment.pk)})
            self.assertEqual(result.status_code, 302)
            comment.refresh_from_db()
            self.assertEqual(comment.is_visible, action == "restore")
            self.assertEqual(comment.content, "Original")
