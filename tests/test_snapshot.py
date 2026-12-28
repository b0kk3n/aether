"""Tests for the snapshot contract and for local-time overdue counts."""

import sqlite3
import time
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from aether.api.app import create_app
from aether.core.database import get_db, init_db, migrate_db
from aether.core.models import ChoreCreate, RoomCreate
from aether.core.services.chore_service import ChoreService
from aether.core.services.room_service import RoomService


@pytest.fixture(params=["UTC", "Europe/Amsterdam", "America/New_York"])
def db(request, tmp_path, monkeypatch):
    """A scratch database, in several time zones."""
    monkeypatch.setenv("TZ", request.param)
    time.tzset()
    monkeypatch.setenv("AETHER_DB_PATH", str(tmp_path / "test.db"))
    init_db()
    migrate_db()
    yield
    monkeypatch.undo()
    time.tzset()


def _chore(name, room, due_in: timedelta, minutes=10, interval=7):
    chore = ChoreService.create(ChoreCreate(
        name=name, room_id=room.id if room else None, interval_days=interval,
        estimated_minutes=minutes, category_id="vacuum",
    ))
    done = datetime.now() + due_in - timedelta(days=interval)
    with get_db() as conn:
        conn.execute(
            "UPDATE chores SET last_completed_at = ? WHERE id = ?", (done.isoformat(), chore.id)
        )
    return chore


def _snapshot():
    # No context manager: startup would seed the empty database.
    response = TestClient(create_app()).get("/api/v1/snapshot")
    assert response.status_code == 200
    return response.json()


def test_counts_agree_right_around_the_due_time(db):
    """30 minutes overdue is overdue everywhere, whatever the time zone."""
    room = RoomService.create(RoomCreate(name="Kitchen"))
    late = _chore("Late", room, timedelta(minutes=-30))
    _chore("Not yet", room, timedelta(minutes=30))

    assert [c.id for c in ChoreService.get_overdue()] == [late.id]
    assert RoomService.get_all_with_freshness()[0].overdue_count == 1
    assert _snapshot()["home"]["overdue"] == 1


def test_new_room_pause_does_not_shift_due_dates(db):
    room = RoomService.create(RoomCreate(name="Kitchen"))
    chore = _chore("Vacuum", room, timedelta(days=2))
    before = ChoreService.get_by_id(chore.id).due_date
    RoomService.pause(room.id)
    after = ChoreService.get_by_id(chore.id).due_date
    assert abs(after - before) < timedelta(minutes=1)


def test_snapshot_lists_due_chores_and_totals(db):
    room = RoomService.create(RoomCreate(name="Kitchen"))
    late = _chore("Late", room, timedelta(days=-3), minutes=5)
    _chore("In two days", room, timedelta(days=2))
    _chore("Next week", None, timedelta(days=6))

    data = _snapshot()
    assert data["home"]["overdue"] == 1
    assert data["home"]["due_soon"] == 1
    assert data["home"]["minutes_due"] == 5
    assert [c["id"] for c in data["due_chores"]] == [late.id]
    assert data["due_chores"][0]["room"] == "Kitchen"
    assert data["due_chores"][0]["due_date"] == (datetime.now() - timedelta(days=3)).date().isoformat()
    assert data["rooms"][0]["overdue"] == 1
    assert datetime.fromisoformat(data["generated_at"]).tzinfo is not None


def test_most_behind_for_its_interval_comes_first(db):
    room = RoomService.create(RoomCreate(name="Kitchen"))
    _chore("Oil floors", room, timedelta(days=-20), interval=365)
    _chore("Stovetop", room, timedelta(days=-2), interval=7)
    assert [c["name"] for c in _snapshot()["due_chores"]] == ["Stovetop", "Oil floors"]


def test_snapshot_leaves_out_paused_rooms(db):
    room = RoomService.create(RoomCreate(name="Kitchen"))
    _chore("Late", room, timedelta(days=-3))
    RoomService.pause(room.id)

    data = _snapshot()
    assert data["home"]["overdue"] == 0
    assert data["due_chores"] == []
    assert data["rooms"][0]["is_paused"] is True
    assert data["rooms"][0]["overdue"] == 0


def test_existing_database_gets_the_corrected_view(tmp_path, monkeypatch):
    """Upgrading from schema v6 replaces the view that compared with UTC."""
    path = tmp_path / "old.db"
    monkeypatch.setenv("AETHER_DB_PATH", str(path))
    init_db()
    migrate_db()
    conn = sqlite3.connect(path)
    conn.executescript(
        "DROP VIEW chores_effective;"
        "CREATE VIEW chores_effective AS SELECT *, 0 AS effective_paused_days FROM chores;"
        "PRAGMA user_version = 6;"
    )
    conn.close()

    migrate_db()

    with get_db() as conn:
        sql = conn.execute(
            "SELECT sql FROM sqlite_master WHERE name = 'chores_effective'"
        ).fetchone()[0]
    assert "localtime" in sql
