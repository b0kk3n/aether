"""Tests for pantry vacation mode: start/end lifecycle, unconditional
eligibility (no override layer, unlike chores), and offset accumulation."""

import time
from datetime import datetime, timedelta

import pytest

from pantry.core.database import get_db, init_db, migrate_db
from pantry.core.models import ProductCreate, ProductStatus
from pantry.core.services.grocery_list_service import GroceryListService
from pantry.core.services.product_service import ProductService
from pantry.core.services.vacation_service import VacationService


@pytest.fixture
def db(tmp_path, monkeypatch):
    monkeypatch.setenv("AETHER_PANTRY_DB_PATH", str(tmp_path / "test.db"))
    init_db()
    yield


def _create_before_trip(name: str, interval_days: int):
    """A product last checked 10 days ago, so before any vacation here starts."""
    product = ProductService.create(ProductCreate(name=name, interval_days=interval_days))
    with get_db() as conn:
        conn.execute(
            "UPDATE products SET last_checked = ? WHERE id = ?",
            ((datetime.now() - timedelta(days=10)).isoformat(), product.id),
        )
    return ProductService.get_by_id(product.id)


def _backdate_vacation_start(days: int):
    with get_db() as conn:
        conn.execute(
            "UPDATE vacation_state SET started_at = datetime('now', ?) WHERE id = 1",
            (f"-{days} days",),
        )


class TestVacationLifecycle:
    def test_start_sets_active_state(self, db):
        status = VacationService.start()
        assert status.is_active is True
        assert status.started_at is not None

    def test_start_twice_raises(self, db):
        VacationService.start()
        with pytest.raises(ValueError):
            VacationService.start()

    def test_end_without_active_raises(self, db):
        with pytest.raises(ValueError):
            VacationService.end()

    def test_end_shifts_next_due_for_product_with_interval(self, db):
        product = _create_before_trip("Yogurt", 3)
        baseline_due = product.next_due

        VacationService.start()
        _backdate_vacation_start(3)

        result = VacationService.end()
        assert result.products_affected == 1
        assert result.days_elapsed == pytest.approx(3, abs=0.1)

        updated = ProductService.get_by_id(product.id)
        shift_days = (updated.next_due - baseline_due).total_seconds() / 86400
        assert shift_days == pytest.approx(3, abs=0.1)

    def test_end_does_not_affect_product_without_interval(self, db):
        product = ProductService.create(ProductCreate(name="Salt"))
        assert product.next_due is None

        VacationService.start()
        _backdate_vacation_start(3)
        result = VacationService.end()
        assert result.products_affected == 0

        updated = ProductService.get_by_id(product.id)
        assert updated.next_due is None

    def test_live_read_during_active_vacation_freezes_next_due(self, db):
        """The countdown should already be frozen while vacation is active,
        not just corrected retroactively when it ends."""
        product = _create_before_trip("Yogurt", 3)
        baseline_due = product.next_due

        VacationService.start()
        _backdate_vacation_start(3)

        live = ProductService.get_by_id(product.id)
        shift_days = (live.next_due - baseline_due).total_seconds() / 86400
        assert shift_days == pytest.approx(3, abs=0.1)

    def test_unpausing_shifts_rather_than_resets(self, db):
        """Clocks freeze, they don't reset: last_checked stays put, only
        the effective due date moves out by the trip length."""
        product = _create_before_trip("Yogurt", 3)
        original_last_checked = product.last_checked

        VacationService.start()
        _backdate_vacation_start(5)
        VacationService.end()

        updated = ProductService.get_by_id(product.id)
        assert updated.last_checked == original_last_checked


class TestRestockAroundVacation:
    def test_restock_after_vacation_starts_a_clean_interval(self, db):
        """Used to keep the trip's days, so a 3-day product turned low only
        after 3 days plus the length of every past vacation."""
        product = _create_before_trip("Yogurt", 3)
        VacationService.start()
        _backdate_vacation_start(5)
        VacationService.end()

        restocked = ProductService.set_status(product.id, ProductStatus.IN_STOCK)
        assert restocked.effective_interval_days == pytest.approx(3, abs=0.01)

    def test_restock_during_vacation_only_waits_from_then_on(self, db):
        product = _create_before_trip("Yogurt", 3)
        VacationService.start()
        _backdate_vacation_start(5)
        during = ProductService.set_status(product.id, ProductStatus.IN_STOCK)
        assert during.effective_interval_days == pytest.approx(3, abs=0.01)

        VacationService.end()
        after = ProductService.get_by_id(product.id)
        assert after.effective_interval_days == pytest.approx(3, abs=0.01)

    @pytest.mark.skipif(not hasattr(time, "tzset"), reason="needs tzset")
    def test_pause_is_right_outside_utc(self, db, monkeypatch):
        """Timestamps are local, so comparing them with SQLite's UTC 'now' ran
        an hour or two behind in the Netherlands."""
        monkeypatch.setenv("TZ", "Europe/Amsterdam")
        time.tzset()
        try:
            product = _create_before_trip("Yogurt", 3)
            VacationService.start()
            started = (datetime.now() - timedelta(days=2)).isoformat()
            with get_db() as conn:
                conn.execute("UPDATE vacation_state SET started_at = ? WHERE id = 1", (started,))
            live = ProductService.get_by_id(product.id)
            assert live.effective_interval_days == pytest.approx(5, abs=0.01)
        finally:
            monkeypatch.undo()
            time.tzset()

    def test_upgrade_repairs_intervals_that_were_too_long(self, db):
        """A v2 database: one product restocked since the trip, one not."""
        restocked = ProductService.create(ProductCreate(name="Milk", interval_days=3))
        waiting = _create_before_trip("Yogurt", 3)
        now = datetime.now()
        with get_db() as conn:
            conn.execute("ALTER TABLE grocery_list_items DROP COLUMN checked_off_at")
            conn.execute("ALTER TABLE grocery_list_items DROP COLUMN undo_state")
            conn.execute(
                "INSERT INTO vacation_log VALUES ('v', ?, ?, 4, 2)",
                ((now - timedelta(days=6)).isoformat(), (now - timedelta(days=2)).isoformat()),
            )
            conn.execute("UPDATE products SET vacation_offset_days = 4")
            conn.execute("PRAGMA user_version = 2")

        init_db()
        migrate_db()

        assert ProductService.get_by_id(restocked.id).effective_interval_days == pytest.approx(3, abs=0.01)
        assert ProductService.get_by_id(waiting.id).effective_interval_days == pytest.approx(7, abs=0.01)
        item = GroceryListService.add_item("Milk")
        assert GroceryListService.check_off(item.id) is True


class TestEligibilityPreview:
    def test_product_with_interval_is_eligible(self, db):
        ProductService.create(ProductCreate(name="Yogurt", interval_days=3))
        preview = VacationService.get_eligible_preview()
        assert len(preview) == 1
        assert preview[0].vacation_eligible is True

    def test_product_without_interval_is_not_eligible(self, db):
        ProductService.create(ProductCreate(name="Salt"))
        preview = VacationService.get_eligible_preview()
        assert len(preview) == 1
        assert preview[0].vacation_eligible is False
