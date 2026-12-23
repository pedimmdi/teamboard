from datetime import timedelta
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.tokens import AccessToken

from accounts.models import UserSession
from accounts.tests.test_avatars import image_file
from website.models import BlogComment, BlogLike, BlogPost


class BlogDiscussionTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.reader = get_user_model().objects.create_user(email="reader@example.com")
        cls.other = get_user_model().objects.create_user(email="other@example.com")
        cls.reader.profile.first_name = "نیلوفر"
        cls.reader.profile.save(update_fields=["first_name"])
        cls.post = BlogPost.objects.create(
            title="Getting started", slug="شروع", content="Hello",
            status=BlogPost.Status.PUBLISHED, published_at=timezone.now(),
        )
        cls.comments = reverse("website_api_v1:blog_comments", args=[cls.post.slug])
        cls.like = reverse("website_api_v1:blog_like", args=[cls.post.slug])

    def setUp(self):
        cache.clear()

    def test_guest_may_read_but_may_not_write(self):
        blog_comment = self.post.comments.create(author=self.other, content="Thanks")
        self.post.likes.create(user=self.other)
        response = self.client.get(self.comments)
        self.assertEqual(response.status_code, 200)
        self.assertIn("Authorization", response["Vary"])
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["like_count"], 1)
        self.assertFalse(response.data["liked"])
        self.assertFalse(response.data["results"][0]["is_own"])
        self.assertEqual(response.data["results"][0]["author_name"], "")
        self.assertNotContains(response, self.other.email)
        self.assertEqual(self.client.post(self.comments, {"content": "Hello"}, format="json").status_code, 401)
        self.assertEqual(self.client.put(self.like).status_code, 401)
        self.assertEqual(self.client.delete(self.like).status_code, 401)
        self.assertEqual(self.client.delete(f"{self.comments}{blog_comment.pk}/").status_code, 401)
        self.assertEqual(self.post.comments.count(), 1)
        self.assertEqual(self.post.likes.count(), 1)

    def test_changed_account_cannot_publish_another_readers_draft(self):
        self.client.force_authenticate(self.other)
        draft = {"content": "My draft", "expected_author": self.reader.pk}
        self.assertEqual(self.client.post(self.comments, draft, format="json").status_code, 409)
        self.assertFalse(self.post.comments.exists())
        self.client.force_authenticate(self.reader)
        self.assertEqual(self.client.post(self.comments, draft, format="json").status_code, 201)
        self.assertEqual(self.post.comments.get().author, self.reader)

    def test_create_uses_account_identity_and_only_owner_can_delete(self):
        self.client.force_authenticate(self.reader)
        response = self.client.post(self.comments, {
            "content": "  مطلب خوبی بود\nممنون  ", "author": self.other.pk, "is_visible": False,
        }, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(set(response.data), {
            "id", "content", "author_name", "author_avatar", "reply_to", "created_at", "is_own",
        })
        self.assertIsNone(response.data["author_avatar"])
        self.assertIsNone(response.data["reply_to"])
        self.assertEqual(response.data["content"], "مطلب خوبی بود\nممنون")
        self.assertEqual(response.data["author_name"], "نیلوفر")
        self.assertTrue(response.data["is_own"])
        self.assertEqual(self.client.get(self.comments).data["results"], [response.data])
        delete = f"{self.comments}{response.data['id']}/"
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.delete(delete).status_code, 404)
        self.client.force_authenticate(self.reader)
        another_post = BlogPost.objects.create(
            title="Another", slug="another", content="More",
            status=BlogPost.Status.PUBLISHED, published_at=timezone.now(),
        )
        other_url = reverse("website_api_v1:blog_comment_delete", args=[another_post.slug, response.data["id"]])
        self.assertEqual(self.client.delete(other_url).status_code, 404)
        self.assertEqual(self.client.delete(delete).status_code, 204)
        self.assertFalse(BlogComment.objects.exists())

    def test_reply_preview_respects_moderation_and_deletion(self):
        parent = self.post.comments.create(author=self.reader, content="Original\n" + "a" * 180)
        payload = {"content": "Answer", "reply_to": str(parent.pk)}
        self.assertEqual(self.client.post(self.comments, payload, format="json").status_code, 401)
        self.client.force_authenticate(self.other)
        result = self.client.post(self.comments, payload, format="json")
        self.assertEqual(result.status_code, 201)
        preview = result.data["reply_to"]
        self.assertEqual(preview["id"], str(parent.pk))
        self.assertEqual(preview["author_name"], "نیلوفر")
        self.assertEqual(preview["content"], "Original " + "a" * 150 + "…")
        with self.assertNumQueries(5):
            page = self.client.get(self.comments)
        self.assertEqual([item["id"] for item in page.data["results"]], [str(parent.pk), result.data["id"]])
        self.assertEqual(page.data["results"][1]["reply_to"], preview)
        self.assertNotContains(page, self.reader.email)
        parent.is_visible = False
        parent.save()
        self.assertEqual(self.client.post(self.comments, payload, format="json").status_code, 400)
        page = self.client.get(self.comments)
        self.assertEqual(page.data["count"], 1)
        self.assertEqual(page.data["results"][0]["id"], result.data["id"])
        self.assertIsNone(page.data["results"][0]["reply_to"])
        self.assertNotContains(page, "Original")
        parent.delete()
        self.assertIsNone(self.post.comments.get().reply_to_id)
        self.assertEqual(self.client.get(self.comments).data["results"], page.data["results"])
        self.assertEqual(self.client.post(self.comments, payload, format="json").status_code, 400)

    def test_reply_cannot_reference_another_article(self):
        other = BlogPost.objects.create(title="Other", slug="other", content="Other")
        parent = other.comments.create(author=self.other, content="Private")
        self.client.force_authenticate(self.reader)
        payload = {"content": "Answer", "reply_to": str(parent.pk)}
        result = self.client.post(self.comments, payload, format="json")
        self.assertEqual(result.status_code, 400)
        self.assertIn("reply_to", result.data)
        self.assertFalse(self.post.comments.exists())
        self.post.comments.create(author=self.reader, content="Imported", reply_to=parent)
        page = self.client.get(self.comments)
        self.assertNotContains(page, "Private")
        self.assertEqual(page.data["results"][0]["content"], "Imported")
        self.assertIsNone(page.data["results"][0]["reply_to"])

    def test_replies_follow_their_parent_in_depth_first_order(self):
        older = self.post.comments.create(author=self.reader, content="Older")
        newer = self.post.comments.create(author=self.reader, content="Newer")
        first = self.post.comments.create(author=self.other, content="First", reply_to=newer)
        self.post.comments.create(author=self.other, content="Second", reply_to=newer)
        self.post.comments.create(author=self.reader, content="Nested", reply_to=first)
        self.post.comments.create(author=self.other, content="Latest", reply_to=older)

        with self.assertNumQueries(5):
            page = self.client.get(self.comments).data
        self.assertEqual(
            [item["content"] for item in page["results"]],
            ["Newer", "First", "Nested", "Second", "Older", "Latest"],
        )
        self.assertEqual(page["results"][2]["reply_to"]["id"], str(first.pk))

    def test_pagination_keeps_entire_threads_together(self):
        roots = [self.post.comments.create(author=self.reader, content=str(i)) for i in range(10)]
        reply = self.post.comments.create(author=self.other, content="Reply", reply_to=roots[0])
        self.post.comments.create(author=self.reader, content="Nested", reply_to=reply)
        page = self.client.get(self.comments).data
        self.assertEqual(page["count"], 12)
        self.assertIsNone(page["next"])
        self.assertEqual([item["content"] for item in page["results"][-3:]], ["0", "Reply", "Nested"])

        self.post.comments.create(author=self.reader, content="10")
        self.post.comments.create(author=self.other, content="Late reply", reply_to=roots[0])
        first = self.client.get(self.comments).data
        self.assertEqual(first["count"], 14)
        self.assertIsNone(first["previous"])
        self.assertEqual([item["content"] for item in first["results"]], [str(i) for i in range(10, 0, -1)])
        second = self.client.get(first["next"]).data
        self.assertEqual(second["count"], 14)
        self.assertEqual(
            [item["content"] for item in second["results"]], ["0", "Reply", "Nested", "Late reply"],
        )
        self.assertIsNone(second["next"])
        self.assertEqual(self.client.get(second["previous"]).data["results"], first["results"])

    def test_avatar_is_only_served_for_visible_comments_on_public_posts(self):
        with TemporaryDirectory() as media, self.settings(MEDIA_ROOT=media):
            profile = self.reader.profile
            profile.avatar = image_file()
            profile.save(update_fields=["avatar"])
            comment = self.post.comments.create(author=self.reader, content="Welcome")
            page = self.client.get(self.comments)
            photo = page.data["results"][0]["author_avatar"]
            self.assertIn(str(comment.pk), photo)
            self.assertNotContains(page, "profile_images")
            with patch.object(Image, "open", wraps=Image.open) as opened:
                response = self.client.get(photo, HTTP_ACCEPT="image/webp")
            self.assertEqual(set(opened.call_args.kwargs["formats"]), {"JPEG", "PNG", "WEBP"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], "image/webp")
            self.assertIn("no-store", response["Cache-Control"])
            with Image.open(BytesIO(response.content)) as thumb:
                self.assertEqual(thumb.size, (96, 96))
            comment.is_visible = False
            comment.save()
            self.assertEqual(self.client.get(photo).status_code, 404)
            comment.is_visible = True
            comment.save()
            BlogPost.objects.filter(pk=self.post.pk).update(status=BlogPost.Status.DRAFT)
            self.assertEqual(self.client.get(photo).status_code, 404)

    def test_invalid_content_and_oversized_bodies(self):
        self.client.force_authenticate(self.reader)
        for content in (" \n ", "x" * 2001, "x\x00", None):
            self.assertEqual(self.client.post(self.comments, {"content": content}, format="json").status_code, 400)
        response = self.client.post(self.comments, {"content": "x" * 33000}, format="json")
        self.assertEqual(response.status_code, 413)
        self.assertFalse(BlogComment.objects.exists())

    def test_like_and_unlike_are_idempotent_per_user(self):
        self.post.likes.create(user=self.other)
        self.client.force_authenticate(self.reader)
        for _ in range(2):
            self.assertEqual(self.client.put(self.like).data, {"liked": True, "like_count": 2})
        self.assertTrue(self.client.get(self.comments).data["liked"])
        for _ in range(2):
            self.assertEqual(self.client.delete(self.like).data, {"liked": False, "like_count": 1})
        self.assertEqual(self.post.likes.get().user, self.other)

    def test_revoked_session_cannot_write(self):
        session = UserSession.objects.create(
            user=self.reader, expires_at=timezone.now() + timedelta(days=1), refresh_token_jti="reader-session",
        )
        token = AccessToken.for_user(self.reader)
        token["session_id"] = str(session.pk)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(self.client.put(self.like).status_code, 200)
        session.revoked_at = timezone.now()
        session.save(update_fields=["revoked_at"])
        self.assertEqual(self.client.delete(self.like).status_code, 401)
        self.assertEqual(self.client.post(self.comments, {"content": "Oops"}, format="json").status_code, 401)

    def test_draft_and_scheduled_posts_have_no_discussion(self):
        self.client.force_authenticate(self.reader)
        for status in (BlogPost.Status.DRAFT, BlogPost.Status.PUBLISHED):
            BlogPost.objects.filter(pk=self.post.pk).update(status=status, published_at=timezone.now() + timedelta(days=1))
            self.assertEqual(self.client.get(self.comments).status_code, 404)
            self.assertEqual(self.client.put(self.like).status_code, 404)
            self.assertEqual(self.client.post(self.comments, {"content": "Test"}, format="json").status_code, 404)
        self.assertFalse(BlogComment.objects.exists())
        self.assertFalse(BlogLike.objects.exists())

    def test_moderation_and_pagination_preserve_privacy_and_query_count(self):
        for i in range(11):
            self.post.comments.create(author=self.reader, content=str(i))
        self.post.comments.create(author=self.other, content="Hidden", is_visible=False)
        with self.assertNumQueries(5):
            response = self.client.get(self.comments)
        self.assertEqual(response.data["count"], 11)
        self.assertEqual(len(response.data["results"]), 10)
        self.assertEqual(response.data["results"][0]["content"], "10")
        self.assertNotContains(response, self.reader.email)
        self.assertNotContains(response, "Hidden")
        page = self.client.get(response.data["next"]).data
        self.assertEqual([item["content"] for item in page["results"]], ["0"])
        self.assertIsNone(page["next"])

    @patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"blog_comment": "1/min", "blog_like": "1/min"})
    def test_writes_are_throttled_separately_from_reads(self):
        self.client.force_authenticate(self.reader)
        self.assertEqual(self.client.post(self.comments, {"content": "First"}, format="json").status_code, 201)
        self.assertEqual(self.client.post(self.comments, {"content": "Second"}, format="json").status_code, 429)
        self.assertEqual(self.client.put(self.like).status_code, 200)
        self.assertEqual(self.client.put(self.like).status_code, 429)
        self.assertEqual(self.client.get(self.comments).status_code, 200)
