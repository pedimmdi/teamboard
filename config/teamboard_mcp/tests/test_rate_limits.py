import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from django.conf import settings
from django.core.cache.backends.redis import RedisCache

if settings.SETTINGS_MODULE != "config.mcp_local_settings":
    pytest.skip("Run with --ds=config.mcp_local_settings.", allow_module_level=True)

from channels.db import database_sync_to_async

from teamboard_mcp.security import rate_limit_ip, within_rate_limit
from teamboard_mcp.tests.http import mcp_test_client
from teamboard_mcp.tests.test_product_writes import _token, records  # noqa: F401


@pytest.fixture(autouse=True)
def fixed_rate_window(monkeypatch):
    monkeypatch.setattr("teamboard_mcp.security.time", SimpleNamespace(time=lambda: 120))


@pytest.mark.skipif(os.getenv("RUN_REDIS_TESTS") != "1", reason="Requires real Redis")
def test_redis_rate_limit_is_atomic_and_identity_specific():
    backend = RedisCache(os.environ["REDIS_CACHE_URL"], {"KEY_PREFIX": f"test-mcp-{uuid4()}"})

    def consume(identity):
        return within_rate_limit("burst", 10, identity=identity, backend=backend)

    with ThreadPoolExecutor(max_workers=16) as pool:
        results = list(pool.map(consume, ["first", "second"] * 30))
    assert sum(results[::2]) == 10
    assert sum(results[1::2]) == 10
    assert rate_limit_ip("::ffff:192.0.2.1") == "192.0.2.1"


def test_one_account_cannot_exhaust_another_on_the_same_ip_and_client(records):  # noqa: F811
    owner, member, _, _, _, app = records
    first = _token(owner, app, "teamboard.read")
    second = _token(member, app, "teamboard.read")

    @database_sync_to_async
    def rates(bucket, limit, **kwargs):
        return within_rate_limit(bucket, 2 if bucket == "transport:user" else limit, **kwargs)

    async def verify():
        async with mcp_test_client() as client:
            async def invoke(token):
                return await client.post("/mcp", headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/json, text/event-stream",
                    "MCP-Protocol-Version": "2025-11-25",
                }, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})

            outcomes = await asyncio.gather(*(invoke(first) for _ in range(6)))
            assert sorted(result.status_code for result in outcomes) == [200, 200, 429, 429, 429, 429]
            assert (await invoke(second)).status_code == 200
            assert (await invoke("not-a-token")).status_code == 401

    with patch("config.mcp_local_asgi.mcp_rate_limit", rates):
        asyncio.run(verify())
