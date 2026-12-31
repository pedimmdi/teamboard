from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import translation

from config.admin_ui import ADMIN_LANGUAGE_COOKIE


class AdminLanguageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_superuser(
            email="admin-ui@example.com", password="test-only-password",
        )

    def test_language_switch_on_login_and_admin_pages(self):
        client = Client(enforce_csrf_checks=True)
        login = reverse("admin:login")
        switch = reverse("admin:language")
        response = client.get(login)
        self.assertContains(response, '<html lang="en" dir="ltr">')
        self.assertContains(response, "teamboard/admin.css")
        self.assertContains(response, 'name="language" value="fa"')
        self.assertEqual(client.post(switch, {"language": "fa"}).status_code, 403)
        response = client.post(switch, {
            "language": "fa", "next": login, "csrfmiddlewaretoken": client.cookies["csrftoken"].value,
        })
        self.assertRedirects(response, login)
        self.assertEqual(response.cookies[ADMIN_LANGUAGE_COOKIE]["path"], "/admin/")
        translated = client.get(login)
        self.assertContains(translated, '<html lang="fa" dir="rtl">')
        self.assertContains(translated, "نشانی ایمیل")
        client.force_login(self.user)
        index = client.get(reverse("admin:index"))
        self.assertContains(index, "مطالب وبلاگ")
        self.assertContains(index, "فضاهای کاری")
        self.assertContains(index, 'name="language" value="en"')
        self.assertEqual(index.headers["Content-Language"], "fa")
        self.assertEqual(translation.get_language(), "en-us")
        changelist = reverse("admin:website_blogpost_changelist") + "?q=test"
        self.assertContains(client.get(changelist), '<html lang="fa" dir="rtl">')
        response = client.post(switch, {
            "language": "en", "next": changelist, "csrfmiddlewaretoken": client.cookies["csrftoken"].value,
        })
        self.assertRedirects(response, changelist)
        self.assertContains(client.get(changelist), '<html lang="en" dir="ltr">')

    def test_invalid_language_and_external_redirects_are_rejected(self):
        switch = reverse("admin:language")
        self.assertEqual(self.client.get(switch).status_code, 405)
        self.assertEqual(self.client.post(switch, {"language": "fr"}).status_code, 400)
        for target in ("https://example.org/", "//example.org/", "/api/v1/"):
            response = self.client.post(switch, {"language": "fa", "next": target})
            self.assertEqual(response.headers["Location"], reverse("admin:index"))
        self.client.cookies[ADMIN_LANGUAGE_COOKIE] = "invalid"
        self.assertContains(self.client.get(reverse("admin:login")), '<html lang="en" dir="ltr">')
