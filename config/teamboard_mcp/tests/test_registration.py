import asyncio
import base64
import hashlib
import json
import os
import subprocess
import sys
from urllib.parse import parse_qs, urlencode, urlsplit

import pytest
from django.conf import settings

if settings.SETTINGS_MODULE != "config.mcp_local_settings":
    pytest.skip("Run with --ds=config.mcp_local_settings.", allow_module_level=True)

from config.mcp_oauth_settings import oauth_settings
from django.contrib.auth import get_user_model
from django.test import Client, override_settings
from oauth2_provider.models import get_application_model
from teamboard_mcp.security import is_public_https_url
from teamboard_mcp.tests.http import mcp_test_client
from workspaces.models import Workspace, WorkspaceMembership

ISSUER = "https://api.teamboard-tests.com"
FRONTEND = "https://app.teamboard-tests.com"
OFFICIAL_ORIGIN = "https://teamboardapp.ir"
CALLBACK = "https://client.teamboard-tests.com/return"
CHATGPT_CALLBACK = "https://chatgpt.com/connector_platform_oauth_redirect"
GEMINI_BASE = "https://oauth-redirect.googleusercontent.com"
GEMINI_CALLBACK = f"{GEMINI_BASE}/r/user_bound_custom-mcp-0123456789abcdef01234567"
GEMINI_OTHER = f"{GEMINI_BASE}/r/user_bound_custom-mcp-fedcba9876543210fedcba98"
GEMINI_HOSTS = (
    GEMINI_BASE,
    "https://oauth-redirect-test.googleusercontent.com",
    "https://oauth-redirect-sandbox.googleusercontent.com",
)
PASSWORD = "Test OAuth client registration only"


@pytest.mark.parametrize("url", [
    ISSUER, FRONTEND, CALLBACK, CHATGPT_CALLBACK, GEMINI_CALLBACK,
    "https://1.a-b.xn--p1ai/return?state=ok",
    f"https://{'a' * 63}.{'b' * 63}",
    "https://" + ".".join(["a" * 63] * 3 + ["b" * 61]),
])
def test_public_https_url_accepts_valid_hosts_and_callbacks(url):
    assert is_public_https_url(url)


@pytest.mark.parametrize("host", [
    "", "localhost", ".host.com", "host..com", "host.com.", "-host.com", "host-.com",
    "host.-com", "host.com-", "host_name.com", "höst.com", "host.1com", "127.0.0.1",
    "[::1]", "HOST.com", "user@host.com", "host.com:443", "host.com:bad",
    "a" * 64 + ".com", "host." + "a" * 64,
    ".".join(["a" * 63] * 3 + ["b" * 62]),
    *(f"host.{suffix}" for suffix in ("localhost", "local", "internal", "test", "example", "invalid", "onion")),
])
def test_public_https_url_rejects_invalid_hosts(host):
    assert not is_public_https_url(f"https://{host}")


@pytest.mark.parametrize("host", [
    pytest.param("a" * 100_000 + ".com", id="long-label"),
    pytest.param("a." * 50_000 + "com", id="many-labels"),
    pytest.param("a." * 50_000 + "!", id="invalid-tail"),
])
def test_public_https_url_rejects_oversized_hosts(host):
    assert not is_public_https_url(f"https://{host}")


def test_public_https_url_preserves_origin_and_callback_restrictions():
    assert is_public_https_url(ISSUER, origin=True)
    assert not is_public_https_url(CALLBACK, origin=True)
    assert not is_public_https_url(ISSUER + "?state=ok", origin=True)
    for url in ("http://host.com", CALLBACK + "#fragment", CALLBACK + "\n", CALLBACK + "\\path"):
        assert not is_public_https_url(url)


def hosted_settings_env(issuer, frontend):
    env = {
        **os.environ,
        "DJANGO_SETTINGS_MODULE": "config.mcp_settings",
        "FRONTEND_URL": frontend,
        "ALLOWED_HOSTS": "api.teamboard-tests.com",
        "SECRET_KEY": "teamboard-test-fixture-not-a-production-key-" + "0123456789",
        "TEAMBOARD_MCP_ISSUER": issuer,
        "TEAMBOARD_MCP_GEMINI_ENVIRONMENTS": "production,test,sandbox",
        "EMAIL_BACKEND": "django.core.mail.backends.locmem.EmailBackend",
    }
    env.pop("TEAMBOARD_MCP_ALLOWED_CALLBACKS", None)
    return env


@pytest.mark.parametrize(("issuer", "frontend", "allow_test_environments"), [
    (OFFICIAL_ORIGIN, OFFICIAL_ORIGIN, False),
    (OFFICIAL_ORIGIN, FRONTEND, False),
    (ISSUER, OFFICIAL_ORIGIN, False),
    (ISSUER, FRONTEND, True),
    (OFFICIAL_ORIGIN + ".evil.com", FRONTEND, True),
    (ISSUER, OFFICIAL_ORIGIN + ".evil.com", True),
    (ISSUER, "https://not-teamboardapp.ir", True),
    ("https://api.teamboardapp.ir", FRONTEND, True),
])
def test_hosted_settings_gate_gemini_test_callbacks(issuer, frontend, allow_test_environments):
    env = hosted_settings_env(issuer, frontend)
    runner = (
        "import json; from teamboard_mcp.security import allowed_callback; "
        "import sys; print(json.dumps([allowed_callback(url) for url in sys.argv[1:]]))"
    )
    callbacks = [CHATGPT_CALLBACK, *(host + "/r/test-fixture" for host in GEMINI_HOSTS)]
    result = subprocess.run([sys.executable, "-c", runner, *callbacks], env=env, check=True,
                            capture_output=True, text=True)
    assert json.loads(result.stdout) == [
        issuer == OFFICIAL_ORIGIN, True, allow_test_environments, allow_test_environments,
    ]


@pytest.mark.parametrize("invalid_origin", [
    OFFICIAL_ORIGIN + "@evil.com", OFFICIAL_ORIGIN + ":443", OFFICIAL_ORIGIN + "/path",
    OFFICIAL_ORIGIN + "?next=evil.com", OFFICIAL_ORIGIN + "#fragment", "http://teamboardapp.ir",
])
def test_hosted_settings_reject_invalid_origins(invalid_origin):
    runner = "from django.conf import settings; print(settings.MCP_GEMINI_ENVIRONMENTS)"
    for issuer, frontend, message in (
        (invalid_origin, FRONTEND, "explicit HTTPS origins"),
        (ISSUER, invalid_origin, "exact HTTPS frontend origin"),
    ):
        result = subprocess.run(
            [sys.executable, "-c", runner], env=hosted_settings_env(issuer, frontend),
            capture_output=True, text=True,
        )
        assert result.returncode != 0
        assert "ImproperlyConfigured" in result.stderr
        assert message in result.stderr


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize(("callback", "locale_hint", "auth_method"), [
    pytest.param(CALLBACK, None, "client_secret_post", id="exact-callback"),
    pytest.param(CHATGPT_CALLBACK, "en-US en", "client_secret_post", id="chatgpt"),
    pytest.param(GEMINI_CALLBACK, None, "none", id="gemini-public"),
    pytest.param(GEMINI_CALLBACK, None, "client_secret_post", id="gemini-confidential"),
])
@override_settings(
    MCP_LOOPBACK_ONLY=False,
    MCP_LOCAL_ISSUER=ISSUER,
    MCP_LOCAL_FRONTEND_ORIGIN=FRONTEND,
    MCP_LOCAL_RESOURCE=ISSUER + "/mcp",
    MCP_CLIENT_CALLBACKS={CALLBACK: "Approved provider", CHATGPT_CALLBACK: "ChatGPT"},
    MCP_GEMINI_ENVIRONMENTS={"production"},
    ALLOWED_HOSTS=["api.teamboard-tests.com"],
    OAUTH2_PROVIDER={**oauth_settings(ISSUER, ["https"], confidential=True), "DCR_ENABLED": True},
)
def test_https_oauth_registration_consent_exchange_and_revocation(callback, locale_hint, auth_method):
    client = Client(headers={"Host": "api.teamboard-tests.com"})

    def json_post(path, value, **options):
        return client.post(path, value, content_type="application/json", secure=True, **options)

    metadata = client.get("/.well-known/oauth-authorization-server", secure=True).json()
    assert metadata["issuer"] == ISSUER
    assert metadata["registration_endpoint"] == ISSUER + "/oauth/register/"
    assert metadata["code_challenge_methods_supported"] == ["S256"]
    resource = client.get("/.well-known/oauth-protected-resource/mcp", secure=True).json()
    assert resource["resource"] == ISSUER + "/mcp"
    assert "teamboard.write" in resource["scopes_supported"]
    assert set(metadata["token_endpoint_auth_methods_supported"]) == {"none", "client_secret_post"}
    assert metadata["revocation_endpoint"] == ISSUER + "/oauth/revoke/"
    callback_data = {"client_name": "Untrusted name", "token_endpoint_auth_method": auth_method}
    for uri in ["https://unexpected.example.com/callback", callback + "?redirect=unexpected", "http://127.0.0.1:1234"]:
        assert json_post("/oauth/register/", {**callback_data, "redirect_uris": [uri]}).status_code == 400
    registered_redirects = [callback, GEMINI_OTHER] if callback == GEMINI_CALLBACK else [callback]
    registration = json_post("/oauth/register/", {**callback_data, "redirect_uris": registered_redirects})
    assert registration.status_code == 201, registration.content
    assert registration.headers["Cache-Control"] == "no-store"
    approved = registration.json()
    assert approved["client_name"] == settings.MCP_CLIENT_CALLBACKS.get(callback, "Gemini Apps")
    application = get_application_model().objects.get(client_id=approved["client_id"])
    assert application.redirect_uris.split() == registered_redirects
    if auth_method == "client_secret_post":
        assert application.client_secret != approved["client_secret"]
    else:
        assert "client_secret" not in approved

    user = get_user_model().objects.create_user(email="mcp-hosted-fixture@example.invalid", password=PASSWORD, is_email_verified=True)
    verifier = "c" * 64
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    authorize = {
        "client_id": approved["client_id"], "redirect_uri": callback, "response_type": "code",
        "scope": "teamboard.read teamboard.write", "state": "bound-state", "resource": ISSUER + "/mcp",
        "code_challenge": challenge, "code_challenge_method": "S256",
    }
    if locale_hint is not None:
        authorize["ui_locales"] = locale_hint
    if callback == GEMINI_CALLBACK:
        unregistered = f"{GEMINI_BASE}/a/unregistered-fixture"
        response = client.get("/oauth/authorize/", {**authorize, "redirect_uri": unregistered}, secure=True)
        assert response.status_code == 400
        assert "Location" not in response.headers
    start = client.get("/oauth/authorize/", authorize, secure=True)
    assert start.status_code == 302, start.content
    browser_cookie = start.cookies["teamboard_local_mcp"]
    assert browser_cookie["secure"]
    assert browser_cookie["httponly"]
    assert browser_cookie["samesite"] == "Lax"
    assert int(browser_cookie["max-age"]) == 600
    if locale_hint is None:
        assert "teamboard-locale" not in start.cookies
    else:
        assert start.cookies["teamboard-locale"].value == "en"
        assert start.cookies["teamboard-locale"]["secure"]
        assert start.cookies["teamboard-locale"]["samesite"] == "Lax"
        assert int(start.cookies["teamboard-locale"]["max-age"]) == 600
        assert not start.cookies["teamboard-locale"]["httponly"]
    assert not urlsplit(start.headers["Location"]).query
    interaction = parse_qs(urlsplit(start.headers["Location"]).fragment)["interaction"][0]
    jwt = json_post("/api/v1/accounts/login/", {"email": user.email, "password": PASSWORD}).json()["access"]
    headers = {"Authorization": f"Bearer {jwt}", "Origin": FRONTEND, "X-TeamBoard-AI-Interaction": interaction}
    consent = client.get("/api/v1/ai/consent/", headers=headers, secure=True)
    assert consent.status_code == 200
    assert consent.json()["callback"] == callback
    review = json_post("/api/v1/ai/consent/", {"allow": True}, headers=headers)
    assert review.status_code == 200, review.content
    redirect = urlsplit(review.json()["redirect_url"])
    assert redirect._replace(query="").geturl() == callback
    query = parse_qs(redirect.query)
    assert query["state"] == ["bound-state"]
    assert query["iss"] == [ISSUER]
    assert "ui_locales" not in query
    exchange = {
        "grant_type": "authorization_code", "client_id": approved["client_id"], "code": query["code"][0],
        "redirect_uri": callback, "resource": ISSUER + "/mcp", "code_verifier": verifier,
    }

    credentials = {"client_id": approved["client_id"]}
    if "client_secret" in approved:
        credentials["client_secret"] = approved["client_secret"]

    def token(data, *, path="/oauth/token/"):
        return client.post(path, urlencode({**credentials, **data}), content_type="application/x-www-form-urlencoded", secure=True)

    if callback == GEMINI_CALLBACK:
        assert token({**exchange, "redirect_uri": GEMINI_OTHER}).json() == {"error": "invalid_grant"}
    if auth_method == "client_secret_post":
        assert token({**exchange, "client_secret": "wrong"}).status_code == 401
    issued = token(exchange)
    assert issued.status_code == 200, issued.json().get("error")
    assert set(issued.json()["scope"].split()) == {"teamboard.read", "teamboard.write"}
    assert "ui_locales" not in issued.json()

    tokens = issued.json()
    refreshed = token({"grant_type": "refresh_token", "refresh_token": tokens["refresh_token"]})
    assert refreshed.status_code == 200, refreshed.json().get("error")
    assert refreshed.json()["refresh_token"] != tokens["refresh_token"]
    access_token = refreshed.json()["access_token"]
    visible = Workspace.objects.create(name="Visible fixture")
    private = Workspace.objects.create(name="Private fixture")
    WorkspaceMembership.objects.create(workspace=visible, user=user, role="member")

    async def call_workspace(scope):
        async with mcp_test_client() as transport:
            return await transport.post("/mcp", json={
                "jsonrpc": "2.0", "id": 1, "method": "tools/call",
                "params": {"name": "teamboard_get_workspace", "arguments": {"slug": scope}},
            }, headers={
                "Accept": "application/json, text/event-stream",
                "Authorization": f"Bearer {access_token}",
                "MCP-Protocol-Version": "2025-11-25",
            })

    assert asyncio.run(call_workspace(visible.slug)).json()["result"]["structuredContent"]["slug"] == visible.slug
    assert asyncio.run(call_workspace(private.slug)).json()["result"]["isError"]
    revoked = token({"token": refreshed.json()["refresh_token"]}, path="/oauth/revoke/")
    assert revoked.status_code == 200
    assert asyncio.run(call_workspace(visible.slug)).status_code == 401


@pytest.fixture
def gemini_registration():
    with override_settings(
        MCP_LOOPBACK_ONLY=False, MCP_LOCAL_ISSUER=ISSUER,
        MCP_CLIENT_CALLBACKS={}, MCP_GEMINI_ENVIRONMENTS={"production"},
        ALLOWED_HOSTS=["api.teamboard-tests.com"],
        OAUTH2_PROVIDER={**oauth_settings(ISSUER, ["https"], confidential=True), "DCR_ENABLED": True},
    ):
        yield Client(headers={"Host": "api.teamboard-tests.com"})


def register(client, redirects, **metadata):
    return client.post("/oauth/register/", {"redirect_uris": redirects, **metadata},
                       content_type="application/json", secure=True)


@pytest.mark.django_db
def test_gemini_registers_different_exact_ids_without_manual_entries(gemini_registration):
    discovery = gemini_registration.get("/.well-known/oauth-authorization-server", secure=True)
    assert discovery.json()["registration_endpoint"] == ISSUER + "/oauth/register/"
    first = register(gemini_registration, [GEMINI_CALLBACK], token_endpoint_auth_method="none")
    second = register(gemini_registration, [GEMINI_OTHER])
    assert first.status_code == second.status_code == 201
    assert first.json()["client_id"] != second.json()["client_id"]
    assert list(get_application_model().objects.order_by("pk").values_list("redirect_uris", flat=True)) == [
        GEMINI_CALLBACK, GEMINI_OTHER,
    ]


@pytest.mark.django_db
def test_gemini_can_register_all_six_redirects_only_with_all_environments_enabled(gemini_registration):
    redirects = [f"{host}/{prefix}/fixture-client" for host in GEMINI_HOSTS for prefix in ("r", "a")]
    assert register(gemini_registration, redirects).json() == {"error": "invalid_redirect_uri"}
    with override_settings(MCP_GEMINI_ENVIRONMENTS={"production", "test", "sandbox"}):
        response = register(gemini_registration, redirects)
    assert response.status_code == 201
    assert response.json()["redirect_uris"] == redirects
    assert get_application_model().objects.get(client_id=response.json()["client_id"]).redirect_uris.split() == redirects


@pytest.mark.django_db
@pytest.mark.parametrize(("redirects", "reason"), [
    ([], "invalid_callback_count"),
    ([GEMINI_CALLBACK] * 7, "invalid_callback_count"),
    ([None], "invalid_callback_uri"),
    ([GEMINI_CALLBACK, GEMINI_CALLBACK], "duplicate_callback"),
    ([GEMINI_CALLBACK, CHATGPT_CALLBACK], "mixed_callback_providers"),
    (["https://oauth-redirect.googleusercontent.com.example.com/r/fixture"], "callback_host_not_allowed"),
    (["http://oauth-redirect.googleusercontent.com/r/fixture"], "invalid_callback_origin"),
    ([f"{GEMINI_BASE}:443/r/fixture"], "invalid_callback_origin"),
    ([f"{GEMINI_BASE}/other/fixture"], "invalid_callback_path"),
    ([f"{GEMINI_BASE}/r/fixture/extra"], "invalid_callback_path"),
    ([f"{GEMINI_BASE}/r/fixture%2Fextra"], "invalid_callback_path"),
    ([f"{GEMINI_CALLBACK}?next=https://example.com"], "invalid_callback_path"),
    ([f"{GEMINI_CALLBACK}#fragment"], "invalid_callback_path"),
    ([f"{GEMINI_HOSTS[1]}/a/fixture"], "callback_environment_disabled"),
    ([f"{GEMINI_HOSTS[2]}/r/fixture"], "callback_environment_disabled"),
])
def test_rejected_gemini_callbacks_log_only_the_reason(gemini_registration, redirects, reason, caplog):
    with override_settings(MCP_CLIENT_CALLBACKS={CHATGPT_CALLBACK: "Gemini Apps"}):
        response = register(gemini_registration, redirects, client_secret="private-test-value")
    assert response.status_code == 400
    assert response.json() == {"error": "invalid_redirect_uri"}
    assert "Location" not in response.headers
    assert_rejection_log(caplog, reason)
    assert not get_application_model().objects.exists()


def assert_rejection_log(caplog, reason):
    records = [json.loads(record.getMessage()) for record in caplog.records if record.name == "teamboard_mcp.registration"]
    assert records == [{"event": "mcp_oauth_registration_rejected", "reason": reason}]


@pytest.mark.django_db
@pytest.mark.parametrize(("metadata", "reason"), [
    ({"token_endpoint_auth_method": "client_secret_basic"}, "unsupported_client_auth_method"),
    ({"response_types": ["token"]}, "invalid_client_metadata"),
    ({"scope": "teamboard.write"}, "invalid_client_metadata"),
])
def test_invalid_registration_metadata_logs_only_the_reason(gemini_registration, metadata, reason, caplog):
    response = register(gemini_registration, [GEMINI_CALLBACK], **metadata)
    assert response.status_code == 400
    assert response.json() == {"error": "invalid_client_metadata"}
    assert_rejection_log(caplog, reason)


@pytest.mark.parametrize(("body", "content_type", "reason"), [
    ("{}", "text/plain", "invalid_content_type_or_size"),
    ("{", "application/json", "invalid_client_metadata"),
    ('{"redirect_uris": [], "redirect_uris": []}', "application/json", "invalid_client_metadata"),
    ("[]", "application/json", "invalid_client_metadata"),
])
def test_invalid_registration_document_logs_only_the_reason(gemini_registration, body, content_type, reason, caplog):
    response = gemini_registration.post("/oauth/register/", body, content_type=content_type, secure=True)
    assert response.status_code == 400
    assert response.json() == {"error": "invalid_client_metadata"}
    assert_rejection_log(caplog, reason)


def test_sandbox_callback_requires_environment_even_if_pinned(gemini_registration, caplog):
    sandbox = f"{GEMINI_HOSTS[2]}/r/sandbox-fixture"
    with override_settings(MCP_CLIENT_CALLBACKS={sandbox: "Gemini Apps"}):
        response = register(gemini_registration, [sandbox])
    assert response.status_code == 400
    assert_rejection_log(caplog, "callback_environment_disabled")


@pytest.mark.django_db
def test_exact_callbacks_keep_the_four_uri_limit(gemini_registration, caplog):
    redirects = [f"https://client.teamboard-tests.com/return/{index}" for index in range(5)]
    with override_settings(MCP_CLIENT_CALLBACKS=dict.fromkeys(redirects, "Approved provider")):
        response = register(gemini_registration, redirects)
    assert response.json() == {"error": "invalid_redirect_uri"}
    assert_rejection_log(caplog, "invalid_callback_count")
