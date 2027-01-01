from urllib.parse import urlencode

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
        denied = client.post(switch, {"language": "fa"})
        self.assertEqual(denied.status_code, 403)
        self.assertNotIn(ADMIN_LANGUAGE_COOKIE, denied.cookies)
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

    def test_language_cookie_attributes(self):
        switch = reverse("admin:language")
        for secure, session_secure in ((False, False), (True, False), (False, True)):
            with self.settings(SESSION_COOKIE_SECURE=session_secure):
                for language in ("en", "fa"):
                    with self.subTest(language=language, secure=secure, session_secure=session_secure):
                        response = self.client.post(switch, {"language": language}, secure=secure)
                        self.assertEqual(response.status_code, 302)
                        cookie = response.cookies[ADMIN_LANGUAGE_COOKIE]
                        self.assertEqual(cookie.value, language)
                        self.assertTrue(cookie["httponly"])
                        self.assertEqual(bool(cookie["secure"]), secure or session_secure)
                        self.assertEqual(cookie["samesite"], "Lax")
                        self.assertEqual(cookie["path"], reverse("admin:index"))
                        self.assertEqual(int(cookie["max-age"]), 365 * 86400)

    def test_invalid_language_is_rejected(self):
        switch = reverse("admin:language")
        self.assertEqual(self.client.get(switch).status_code, 405)
        self.client.cookies[ADMIN_LANGUAGE_COOKIE] = "fa"
        for value in (None, "", "fr", "EN", "fa-IR", "en ", "fa; Path=/", "en\r\nSet-Cookie: injected=1"):
            with self.subTest(value=value):
                data = {} if value is None else {"language": value}
                response = self.client.post(switch, data)
                self.assertEqual(response.status_code, 400)
                self.assertNotIn(ADMIN_LANGUAGE_COOKIE, response.cookies)
                self.assertEqual(self.client.cookies[ADMIN_LANGUAGE_COOKIE].value, "fa")
        self.client.cookies[ADMIN_LANGUAGE_COOKIE] = "invalid"
        self.assertContains(self.client.get(reverse("admin:login")), '<html lang="en" dir="ltr">')

    def test_language_switch_preserves_admin_pages_search_and_filters(self):
        query = urlencode([
            ("q", "مدیریت پروژه & TeamBoard"), ("status__exact", "draft"),
            ("tag", "one"), ("tag", "two"), ("empty", ""),
        ])
        for target in (
            reverse("admin:login") + "?next=%2Fadmin%2F",
            reverse("admin:app_list", kwargs={"app_label": "website"}),
            reverse("admin:website_blogpost_changelist") + "?" + query,
            reverse("admin:website_blogpost_add"),
            reverse("admin:website_blogpost_change", args=["a1b2c3d4-1234-4000-8000-123456789abc"]),
            reverse("admin:accounts_user_change", args=[self.user.pk]),
            reverse("admin:auth_user_password_change", args=[self.user.pk]),
        ):
            with self.subTest(target=target):
                response = self.client.post(reverse("admin:language"), {"language": "fa", "next": target})
                self.assertEqual(response.status_code, 302)
                self.assertEqual(response.headers["Location"], target)
                self.assertEqual(response.cookies[ADMIN_LANGUAGE_COOKIE].value, "fa")

    def test_unsafe_or_unknown_destinations_fall_back_to_admin_index(self):
        for target in (
            "", "https://example.org/admin/", "//example.org/admin/", "///example.org/",
            "/api/v1/", "/admin-other/", "/admin/../api/v1/", "/admin/./login/",
            "/admin/%2e%2e/api/", "/admin/%252e%252e/api/", "/admin/%2Fexample.org/",
            "/admin/\\example.org/", "/admin//login/", "/admin/login/\r\nLocation: //example.org",
            "/admin/login/\x00", "/admin/login/ ", "/admin/login/#fragment",
            "/admin/unknown/", "/admin/website/blogpost/unknown/", "/admin/website/blogpost/a/b/change/",
            "/admin/website/blogpost/invalid/change/", "/admin/accounts/user/invalid/change/",
            "/admin/login/?q=%FF", ["/admin/../", "/admin/login/"],
            "/admin/r/1/2/", "/admin/language/", "/admin/logout/",
        ):
            with self.subTest(target=target):
                response = self.client.post(reverse("admin:language"), {"language": "en", "next": target})
                self.assertEqual(response.status_code, 302)
                self.assertEqual(response.headers["Location"], reverse("admin:index"))
                self.assertEqual(response.cookies[ADMIN_LANGUAGE_COOKIE].value, "en")
