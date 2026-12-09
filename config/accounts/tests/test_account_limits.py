from uuid import uuid4

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient, APIRequestFactory
from rest_framework.request import Request

from accounts.throttling import AccountRateThrottle


def test_account_throttle_uses_the_transport_address():
    request = Request(APIRequestFactory().get("/", REMOTE_ADDR="::ffff:192.0.2.2", HTTP_X_FORWARDED_FOR="header-value"))
    assert AccountRateThrottle().get_ident(request) == "192.0.2.2"


@pytest.mark.django_db
def test_login_has_shared_email_quota_and_independent_peer_quota(monkeypatch):
    monkeypatch.setattr("accounts.throttling.time", lambda: 901)
    cache.clear()
    client = APIClient()
    url = "/api/v1/accounts/login/"
    email = f"{uuid4().hex}@example.com"
    for _ in range(10):
        response = client.post(url, {"email": email, "password": "invalid"}, format="json", REMOTE_ADDR="192.0.2.7")
        assert response.status_code == 401
    assert client.post(url, {"email": email.upper(), "password": "invalid"}, format="json", REMOTE_ADDR="192.0.2.8").status_code == 429
    unrelated = {"email": f"{uuid4().hex}@example.com", "password": "invalid"}
    assert client.post(url, unrelated, format="json", REMOTE_ADDR="192.0.2.8").status_code == 401
    assert client.post(url, unrelated, format="json", REMOTE_ADDR="192.0.2.7").status_code == 429


def test_foreign_origin_cannot_refresh_an_account_cookie():
    response = APIClient().post("/api/v1/accounts/refresh/", HTTP_ORIGIN="https://unrelated.example.com")
    assert response.status_code == 403
