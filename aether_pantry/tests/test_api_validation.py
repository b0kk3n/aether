"""What the API accepts and refuses, through the real HTTP layer."""

import pytest
from fastapi.testclient import TestClient

from pantry.core.database import get_db, init_db


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("AETHER_PANTRY_DB_PATH", str(tmp_path / "test.db"))
    init_db()
    from pantry.api.app import create_app

    return TestClient(create_app())


@pytest.mark.parametrize("path,body", [
    ("/api/products", {"name": "  "}),
    ("/api/products", {"name": "Milk", "interval_days": 0}),
    ("/api/products", {"name": "Milk", "interval_days": 10**9}),
    ("/api/categories", {"name": ""}),
    ("/api/checklists", {"name": ""}),
    ("/api/grocery-list", {"raw_text": " "}),
])
def test_refuses_empty_names_and_impossible_intervals(client, path, body):
    assert client.post(path, json=body).status_code == 422


def test_interval_can_be_cleared(client):
    product = client.post("/api/products", json={"name": "Milk", "interval_days": 7}).json()
    updated = client.put(f"/api/products/{product['id']}", json={"interval_days": None})
    assert updated.json()["interval_days"] is None


def test_unknown_category_is_refused_with_a_reason(client):
    response = client.post("/api/products", json={"name": "Milk", "category_id": "gone"})
    assert response.status_code == 409
    assert "no longer exists" in response.json()["detail"]


def test_new_category_goes_last(client):
    client.post("/api/categories", json={"name": "Baby"})
    assert client.get("/api/categories").json()[-1]["name"] == "Baby"


def test_checklist_counts_use_the_status_people_see(client):
    """A product whose interval ran out shows as low, also in the overview."""
    product = client.post("/api/products", json={"name": "Milk", "interval_days": 3}).json()
    with get_db() as conn:
        conn.execute("UPDATE products SET last_checked = '2020-01-01T00:00:00'")
    created = client.post("/api/checklists", json={"name": "Market", "product_ids": [product["id"]]}).json()

    overview = client.get("/api/checklists").json()[0]
    assert (overview["low_count"], overview["in_stock_count"]) == (1, 0)
    detail = client.get(f"/api/checklists/{created['id']}").json()
    assert detail["products"][0]["effective_status"] == "low"


def test_adding_a_product_to_a_checklist_twice_is_fine(client):
    product = client.post("/api/products", json={"name": "Milk"}).json()
    checklist = client.post("/api/checklists", json={"name": "Market"}).json()
    url = f"/api/checklists/{checklist['id']}/products/{product['id']}"
    assert client.post(url).status_code == 204
    assert client.post(url).status_code == 204


def test_undo_route(client):
    item = client.post("/api/grocery-list", json={"raw_text": "Bread"}).json()
    assert client.post(f"/api/grocery-list/{item['id']}/check-off").status_code == 204
    assert client.get("/api/grocery-list").json() == []
    assert client.post(f"/api/grocery-list/{item['id']}/undo").json()["raw_text"] == "Bread"
    assert client.post("/api/grocery-list/unknown/undo").status_code == 404


def test_other_websites_cannot_read_the_api(client):
    response = client.get("/api/products", headers={"Origin": "https://example.com"})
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
