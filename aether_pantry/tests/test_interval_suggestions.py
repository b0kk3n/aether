"""Tests for interval-suggestion learning: restock_log accumulation,
consistency gating, median-based suggestion, and dismiss/resurface."""

import pytest
from fastapi.testclient import TestClient

from pantry.core.database import get_db, init_db
from pantry.core.models import ProductCreate, ProductStatus
from pantry.core.services.product_service import ProductService


@pytest.fixture
def db(tmp_path, monkeypatch):
    monkeypatch.setenv("AETHER_PANTRY_DB_PATH", str(tmp_path / "test.db"))
    init_db()
    yield


@pytest.fixture
def client(db):
    from pantry.api.app import create_app

    return TestClient(create_app())


def _restock_at(product_id: str, days_ago: float):
    """Insert a restock_log row backdated by `days_ago`, bypassing the
    service layer so each cycle's timestamp can be placed precisely."""
    from pantry.core.models import generate_id

    with get_db() as conn:
        conn.execute(
            "INSERT INTO restock_log (id, product_id, restocked_at) VALUES (?, ?, datetime('now', ?))",
            (generate_id(), product_id, f"-{days_ago} days"),
        )


class TestSuggestionGating:
    def test_no_suggestion_with_fewer_than_three_restocks(self, db):
        product = ProductService.create(ProductCreate(name="Milk"))
        _restock_at(product.id, 6)
        _restock_at(product.id, 3)
        # Only 2 restocks logged (1 gap) - below MIN_RESTOCK_SAMPLES
        assert ProductService.get_interval_suggestions() == []

    def test_no_suggestion_if_interval_already_set(self, db):
        product = ProductService.create(ProductCreate(name="Milk", interval_days=3))
        _restock_at(product.id, 9)
        _restock_at(product.id, 6)
        _restock_at(product.id, 3)
        assert ProductService.get_interval_suggestions() == []

    def test_no_suggestion_if_gaps_too_inconsistent(self, db):
        product = ProductService.create(ProductCreate(name="Milk"))
        # Gaps of ~1 day then ~20 days - ratio far exceeds MAX_GAP_RATIO
        _restock_at(product.id, 21)
        _restock_at(product.id, 20)
        _restock_at(product.id, 0)
        assert ProductService.get_interval_suggestions() == []

    def test_suggestion_appears_after_consistent_restocks(self, db):
        product = ProductService.create(ProductCreate(name="Yogurt"))
        # Gaps: 3, 4, 3 days - consistent enough, median ~3
        _restock_at(product.id, 10)
        _restock_at(product.id, 7)
        _restock_at(product.id, 3)
        _restock_at(product.id, 0)

        suggestions = ProductService.get_interval_suggestions()
        assert len(suggestions) == 1
        assert suggestions[0].product_id == product.id
        assert suggestions[0].sample_size == 4
        assert suggestions[0].suggested_interval_days == 3

    def test_tapping_twice_counts_as_one_restock(self, db):
        """Two taps seconds apart used to look like a near-zero gap, which
        ruled out a suggestion for that product for good."""
        product = ProductService.create(ProductCreate(name="Yogurt"))
        for days_ago in (6, 3.001, 3, 0):
            _restock_at(product.id, days_ago)
        suggestions = ProductService.get_interval_suggestions()
        assert [s.suggested_interval_days for s in suggestions] == [3]

    def test_set_status_logs_a_restock(self, db):
        """set_status(IN_STOCK) is the real-world path (grocery check-off,
        checklist walk, manual postpone) that feeds this - not a direct
        restock_log insert. Product.create() does NOT log one (there's no
        prior cycle yet to measure a gap from)."""
        product = ProductService.create(ProductCreate(name="Eggs"))
        ProductService.set_status(product.id, ProductStatus.OUT)
        ProductService.set_status(product.id, ProductStatus.IN_STOCK)

        with get_db() as conn:
            count = conn.execute(
                "SELECT COUNT(*) FROM restock_log WHERE product_id = ?", (product.id,)
            ).fetchone()[0]
        assert count == 1


class TestDismiss:
    def test_dismiss_suppresses_suggestion(self, db):
        product = ProductService.create(ProductCreate(name="Yogurt"))
        _restock_at(product.id, 10)
        _restock_at(product.id, 7)
        _restock_at(product.id, 3)
        _restock_at(product.id, 0)
        assert len(ProductService.get_interval_suggestions()) == 1

        ProductService.dismiss_interval_suggestion(product.id)
        assert ProductService.get_interval_suggestions() == []

    def test_dismiss_then_new_restock_resurfaces_suggestion(self, db):
        product = ProductService.create(ProductCreate(name="Yogurt"))
        # Gaps of 3, 3 days, with the last restock 3 days ago rather than 0 -
        # leaves room for the live set_status() call below to land another
        # ~3-day gap instead of an inconsistent near-zero one.
        _restock_at(product.id, 9)
        _restock_at(product.id, 6)
        _restock_at(product.id, 3)
        assert len(ProductService.get_interval_suggestions()) == 1

        ProductService.dismiss_interval_suggestion(product.id)
        assert ProductService.get_interval_suggestions() == []

        # A fresh restock after the dismissal is new evidence - resurface it.
        ProductService.set_status(product.id, ProductStatus.IN_STOCK)
        assert len(ProductService.get_interval_suggestions()) == 1

    def test_accepting_a_suggestion_removes_it(self, db):
        """Setting interval_days (what the 'Set interval' button does via
        PUT) takes the product out of the suggestion pool entirely."""
        product = ProductService.create(ProductCreate(name="Yogurt"))
        _restock_at(product.id, 10)
        _restock_at(product.id, 7)
        _restock_at(product.id, 3)
        _restock_at(product.id, 0)
        suggestion = ProductService.get_interval_suggestions()[0]

        from pantry.core.models import ProductUpdate
        ProductService.update(product.id, ProductUpdate(interval_days=suggestion.suggested_interval_days))

        assert ProductService.get_interval_suggestions() == []


class TestRoutes:
    """Route-wiring smoke tests through the real HTTP layer - would catch a
    registration-order mistake (/interval-suggestions getting swallowed by
    /{product_id}) that a direct service-layer test can't."""

    def test_get_interval_suggestions_route(self, client):
        response = client.get("/api/products/interval-suggestions")
        assert response.status_code == 200
        assert response.json() == []

    def test_dismiss_route(self, client):
        create = client.post("/api/products", json={"name": "Milk"})
        product_id = create.json()["id"]

        response = client.post(f"/api/products/{product_id}/interval-suggestion/dismiss")
        assert response.status_code == 200
        assert response.json()["id"] == product_id

    def test_dismiss_route_404_for_unknown_product(self, client):
        response = client.post("/api/products/does-not-exist/interval-suggestion/dismiss")
        assert response.status_code == 404
