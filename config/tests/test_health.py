from unittest.mock import patch

import pytest
from django.db import OperationalError


@pytest.mark.django_db
def test_readiness_checks_database_and_cache_without_disclosing_errors(client):
    assert client.get("/health/live/").json() == {"status": "ok"}
    ready = client.get("/health/ready/")
    assert ready.status_code == 200
    assert "no-store" in ready.headers["Cache-Control"]
    assert ready.headers["X-Content-Type-Options"] == "nosniff"
    assert "frame-ancestors 'none'" in ready.headers["Content-Security-Policy"]
    with patch("config.health.connection.cursor", side_effect=OperationalError("private connection detail")):
        unavailable = client.get("/health/ready/")
    assert unavailable.status_code == 503
    assert unavailable.json() == {"status": "unavailable"}
