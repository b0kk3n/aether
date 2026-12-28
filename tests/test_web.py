"""How the app is served: through Home Assistant, and to other websites."""

import pytest
from fastapi.testclient import TestClient

from aether.api.app import create_app
from aether.core.database import init_db, migrate_db


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("AETHER_DB_PATH", str(tmp_path / "test.db"))
    init_db()
    migrate_db()
    return TestClient(create_app())


def test_other_websites_cannot_read_the_api(client):
    """The API has no login, so a website someone visits must not be able to read it."""
    response = client.get("/api/rooms", headers={"Origin": "https://example.com"})
    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_browsers_are_refused_when_asking_to_send_json(client):
    response = client.options("/api/rooms", headers={
        "Origin": "https://example.com",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    })
    assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize("path", [
    "/", "/api/health", "/static/manifest.json", "/static/fonts/jost.woff2", "/static/icons/icon-192.png",
])
def test_everything_loads_through_home_assistant(client, path):
    """Home Assistant strips its prefix and sends it as X-Ingress-Path. That
    used to make the font and icons a 404, so the page fell back to another font."""
    response = client.get(path, headers={"X-Ingress-Path": "/api/hassio_ingress/token"})
    assert response.status_code == 200


@pytest.mark.parametrize("headers,status", [
    ({"Origin": "https://example.com"}, 403),
    ({"Origin": "null"}, 403),
    ({"Origin": "https://example.com", "Sec-Fetch-Site": "cross-site"}, 403),
    ({}, 201),  # Home Assistant's server
    ({"Origin": "http://testserver"}, 201),  # The app on its own port
    ({"Origin": "https://ha.example", "X-Ingress-Path": "/api/hassio_ingress/token"}, 201),
    ({"Origin": "https://home.example", "X-Forwarded-Host": "home.example"}, 201),
    ({"Origin": "https://home.example", "Sec-Fetch-Site": "same-origin"}, 201),
])
def test_only_the_app_and_home_assistant_can_make_changes(client, headers, status):
    """Starting a vacation needs no body, so a browser sends it from any
    website without asking first."""
    assert client.post("/api/vacation/start", headers=headers).status_code == status
    assert client.get("/api/vacation").json()["is_active"] is (status == 201)
