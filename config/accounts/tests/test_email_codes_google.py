import json
from time import time
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from django.core import mail
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from accounts.email_codes import issue_email_code
from accounts.google_oauth import SESSION_KEY
from accounts.models import EmailCode, GoogleIdentity, User


class CodeTests(TestCase):
    def test_verification_rotates_limits_attempts_and_keeps_leading_zero(self):
        user = User.objects.create_user(email="code@example.com")
        with patch("accounts.email_codes.make_code", side_effect=["11379", "01234"]):
            with self.captureOnCommitCallbacks(execute=True):
                issue_email_code(user, "verification")
                issue_email_code(user, "verification")
        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertIn("\n01234\n", message.body)
        self.assertNotIn("https://", message.body)
        self.assertEqual(message.message().get_content_type(), "multipart/alternative")
        html, mime_type = message.alternatives[0]
        self.assertEqual(mime_type, "text/html")
        self.assertIn('lang="fa" dir="rtl"', html)
        self.assertIn(">01234</p>", html)
        self.assertNotIn("11379", html)
        self.assertNotIn("href=", html)
        self.assertNotEqual(EmailCode.objects.get().digest, "01234")
        client = APIClient()
        url = reverse("accounts_api_v1:email_verify")
        self.assertEqual(client.post(url, {"email": user.email, "code": "11379"}, format="json").status_code, 400)
        self.assertEqual(EmailCode.objects.get().attempts_left, 4)
        payload = {"email": user.email, "code": "01234"}
        self.assertEqual(client.post(url, payload, format="json").status_code, 200)
        self.assertEqual(client.post(url, payload, format="json").status_code, 400)
        user.refresh_from_db()
        self.assertTrue(user.is_email_verified)

    @override_settings(FRONTEND_URL="https://teamboard.example.com")
    def test_password_reset_email_has_branded_html_and_a_plain_code(self):
        user = User.objects.create_user(email="reset@example.com", is_email_verified=True)
        with patch("accounts.email_codes.make_code", return_value="01234"), self.captureOnCommitCallbacks(execute=True):
            issue_email_code(user, "password_reset")

        message = mail.outbox[0]
        html = message.alternatives[0].content
        self.assertIn("Reset your password", html)
        self.assertIn("گذرواژه‌تان را بازنشانی کنید", html)
        self.assertIn('src="https://teamboard.example.com/email/teamboard-mark.png"', html)
        self.assertIn(">01234</p>", html)
        self.assertIn("\n01234\n", message.body)
        self.assertNotIn("href=", html)

    def test_five_wrong_attempts_exhaust_code(self):
        user = User.objects.create_user(email="lock@example.com")
        with patch("accounts.email_codes.make_code", return_value="01234"):
            issue_email_code(user, "verification")
        client = APIClient()
        url = reverse("accounts_api_v1:email_verify")
        for _ in range(5):
            self.assertEqual(client.post(url, {"email": user.email, "code": "99999"}, format="json").status_code, 400)
        self.assertEqual(client.post(url, {"email": user.email, "code": "01234"}, format="json").status_code, 400)
        self.assertEqual(EmailCode.objects.get().attempts_left, 0)


@override_settings(GOOGLE_OAUTH_CLIENT_ID="fixture", GOOGLE_OAUTH_CLIENT_SECRET="fixture-secret")
class GoogleTests(TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.signing_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def state(self):
        response = self.client.get(reverse("accounts_api_v1:google_start"))
        parsed = parse_qs(urlsplit(response.url).query)
        self.assertEqual(parsed["code_challenge_method"], ["S256"])
        return parsed["state"][0]

    def test_callback_creates_session_and_rejects_replay(self):
        callback = reverse("accounts_api_v1:google_callback")
        state = self.state()
        with patch("accounts.google_oauth.google_claims", return_value={"sub": "google-example", "email": "teamboardtest@gmail.com"}) as claims:
            response = self.client.get(callback, {"code": "fixture", "state": state})
            self.assertTrue(response.url.endswith("google=success"))
            self.assertTrue(response.cookies["teamboard_refresh"]["httponly"])
            self.assertTrue(self.client.get(callback, {"code": "fixture", "state": state}).url.endswith("google=failed"))
            self.assertEqual(claims.call_count, 1)
        identity = GoogleIdentity.objects.get()
        self.assertTrue(identity.user.is_email_verified)
        self.assertFalse(identity.user.has_usable_password())

    def test_google_cannot_attach_to_unverified_account(self):
        User.objects.create_user(email="existing@gmail.com")
        with patch("accounts.google_oauth.google_claims", return_value={"sub": "different", "email": "existing@gmail.com"}):
            response = self.client.get(reverse("accounts_api_v1:google_callback"), {"code": "fixture", "state": self.state()})
        self.assertTrue(response.url.endswith("google=account"))
        self.assertFalse(GoogleIdentity.objects.exists())

    def test_google_links_an_existing_verified_gmail_account(self):
        user = User.objects.create_user(email="verified@gmail.com", is_email_verified=True)
        with patch("accounts.google_oauth.google_claims", return_value={"sub": "existing-google", "email": user.email}):
            response = self.client.get(reverse("accounts_api_v1:google_callback"), {"code": "fixture", "state": self.state()})
        self.assertTrue(response.url.endswith("google=success"))
        self.assertEqual(GoogleIdentity.objects.get().user_id, user.pk)

    def test_signed_google_identity_must_match_the_active_flow(self):
        callback = reverse("accounts_api_v1:google_callback")
        cases = (
            ({"nonce": "other-flow"}, "failed"),
            ({"aud": "other-client"}, "failed"),
            ({"azp": "other-client"}, "failed"),
            ({"iss": "https://identity.example.com"}, "failed"),
            ({"email_verified": False}, "failed"),
            ({"email": "external@example.com"}, "account"),
            ({"email": "workspace@example.com", "hd": "example.com"}, "success"),
        )
        for overrides, expected in cases:
            with self.subTest(overrides=overrides):
                state = self.state()
                flow = self.client.session[SESSION_KEY]
                claims = {
                    "iss": "https://accounts.google.com", "aud": "fixture", "sub": "signed-user",
                    "iat": int(time()), "exp": int(time()) + 600, "nonce": flow["nonce"],
                    "email": "signed@gmail.com", "email_verified": True, **overrides,
                }
                token = jwt.encode(claims, self.signing_key, algorithm="RS256", headers={"kid": "fixture-key"})
                with patch("accounts.google_oauth.urlopen") as exchange, patch(
                    "accounts.google_oauth.jwks.get_signing_key_from_jwt",
                    return_value=SimpleNamespace(key=self.signing_key.public_key()),
                ):
                    exchange.return_value.__enter__.return_value.read.return_value = json.dumps({"id_token": token}).encode()
                    response = self.client.get(callback, {"code": "fixture-code", "state": state})
                    request = exchange.call_args.args[0]
                    self.assertEqual(parse_qs(request.data.decode())["code_verifier"], [flow["verifier"]])
                self.assertTrue(response.url.endswith(f"google={expected}"))
        self.assertEqual(GoogleIdentity.objects.get().user.email, "workspace@example.com")

    def test_google_reuses_linked_identity_and_blocks_a_second_subject(self):
        user = User.objects.create_user(email="linked@gmail.com", is_email_verified=True)
        GoogleIdentity.objects.create(user=user, subject="active-subject")
        callback = reverse("accounts_api_v1:google_callback")
        for subject, expected in (("active-subject", "success"), ("other-subject", "account")):
            with self.subTest(subject=subject), patch(
                "accounts.google_oauth.google_claims", return_value={"sub": subject, "email": user.email},
            ):
                response = self.client.get(callback, {"code": "fixture", "state": self.state()})
                self.assertTrue(response.url.endswith(f"google={expected}"))
        self.assertEqual(GoogleIdentity.objects.count(), 1)
