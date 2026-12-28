"""Tests for the Home screen, room-by-room ticking and undo."""

import sqlite3
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from aether.api.app import create_app
from aether.core.database import get_db, init_db, migrate_db
from aether.core.models import CategoryUpdate, ChoreCreate, RoomCreate
from aether.core.services.category_service import CategoryService
from aether.core.services.chore_service import ChoreService
from aether.core.services.home_service import HomeService
from aether.core.services.room_service import RoomService
from aether.core.services.vacation_service import VacationService


@pytest.fixture(autouse=True)
def db(tmp_path, monkeypatch):
    monkeypatch.setenv("AETHER_DB_PATH", str(tmp_path / "test.db"))
    init_db()
    migrate_db()


@pytest.fixture
def client():
    # No context manager: startup would seed the empty database.
    return TestClient(create_app())


def _room(name):
    return RoomService.create(RoomCreate(name=name))


def _chore(name, room=None, due_in=0, minutes=10, interval=7, category="vacuum"):
    """A chore due at the end of the day that is `due_in` days from now."""
    chore = ChoreService.create(ChoreCreate(
        name=name, room_id=room.id if room else None, interval_days=interval,
        estimated_minutes=minutes, category_id=category,
    ))
    due = datetime.now().replace(hour=23, minute=59, second=59) + timedelta(days=due_in)
    with get_db() as conn:
        conn.execute(
            "UPDATE chores SET last_completed_at = ?, streak = 4, completion_count = 9 WHERE id = ?",
            ((due - timedelta(days=interval)).isoformat(), chore.id),
        )
    return ChoreService.get_by_id(chore.id)


def _round(category_id):
    return next(r for r in HomeService.get(20).rounds if r.id == category_id)


# --- Undo ---------------------------------------------------------------

def test_undo_restores_the_chore_exactly(client):
    before = _chore("Vacuum kitchen", _room("Kitchen"), due_in=-2)

    client.post(f"/api/chores/{before.id}/complete")
    assert ChoreService.get_by_id(before.id).streak == 5
    response = client.post(f"/api/chores/{before.id}/undo")

    assert response.status_code == 200
    assert response.json()["due_in_days"] == -2
    assert response.json()["done_today"] is False
    assert ChoreService.get_by_id(before.id) == before
    assert ChoreService.get_completion_history(before.id) == []


def test_undo_a_first_completion():
    chore = ChoreService.create(ChoreCreate(name="New", interval_days=7, category_id="clean"))
    ChoreService.complete(chore.id)
    assert ChoreService.undo_today(chore.id) == chore


def test_undo_without_a_completion_today_is_refused(client):
    chore = _chore("Vacuum kitchen")
    assert client.post(f"/api/chores/{chore.id}/undo").status_code == 409
    assert client.post("/api/chores/nope/undo").status_code == 404

    ChoreService.complete(chore.id)
    with get_db() as conn:
        yesterday = (datetime.now() - timedelta(days=1)).isoformat()
        conn.execute("UPDATE completion_logs SET completed_at = ?", (yesterday,))
    assert client.post(f"/api/chores/{chore.id}/undo").status_code == 409


def test_undo_a_completion_from_an_older_version_is_refused(client):
    chore = _chore("Vacuum kitchen")
    ChoreService.complete(chore.id)
    with get_db() as conn:
        conn.execute("UPDATE completion_logs SET previous_state = NULL")
    assert client.post(f"/api/chores/{chore.id}/undo").status_code == 409


def test_undo_keeps_pause_days_that_ended_after_the_completion():
    """Paused 4 days, ticked, unpaused, undone: those 4 days still count."""
    room = _room("Kitchen")
    chore = _chore("Vacuum kitchen", room, due_in=1)
    with get_db() as conn:
        conn.execute(
            "UPDATE rooms SET is_paused = 1, paused_at = ? WHERE id = ?",
            ((datetime.now() - timedelta(days=4)).isoformat(), room.id),
        )

    ChoreService.complete(chore.id)
    RoomService.unpause(room.id)

    assert ChoreService.undo_today(chore.id).due_in_days == 5


def test_undo_during_a_vacation():
    chore = _chore("Vacuum kitchen", due_in=1)
    VacationService.start()
    ChoreService.complete(chore.id)
    undone = ChoreService.undo_today(chore.id)
    assert undone.last_completed_at == chore.last_completed_at
    assert undone.due_in_days == 1


# --- Home ---------------------------------------------------------------

def test_jobs_fit_the_time_and_big_ones_wait_for_an_afternoon():
    _chore("Oil floors", due_in=-30, minutes=120, category="maintain")
    _chore("Clean oven", due_in=-6, minutes=30, category="clean")
    _chore("Clean sink", due_in=-3, category="clean")
    _chore("Wipe table", due_in=-1, category="wipe")

    home = HomeService.get(20)
    assert [c.name for c in home.jobs] == ["Clean sink", "Wipe table"]
    assert [c.name for c in home.big_jobs] == ["Oil floors"]
    assert home.longer_jobs == 1
    assert [c.name for c in HomeService.get(60).jobs] == ["Clean oven", "Clean sink", "Wipe table"]


def test_jobs_leave_out_paused_rooms_and_what_is_done_today():
    paused = _room("Attic")
    _chore("Dust attic", paused, due_in=-3)
    RoomService.pause(paused.id)
    daily = _chore("Wipe table", interval=1, due_in=-1)
    assert [c.id for c in HomeService.get(20).jobs] == [daily.id]

    ChoreService.complete(daily.id)
    assert HomeService.get(20).jobs == []


def test_rooms_show_the_least_fresh_first():
    for i, name in enumerate(["A", "B", "C", "D", "E"]):
        _chore("Vacuum", _room(name), due_in=i)
    _room("Empty")
    rooms = HomeService.get(20).rooms
    assert len(rooms) == 4
    assert [r.freshness_percent for r in rooms] == sorted(r.freshness_percent for r in rooms)


# --- Room by room -------------------------------------------------------

def test_rounds_name_tiles_after_rooms_and_sort_what_is_due_first():
    bedroom, kitchen, bathroom = _room("Bedroom"), _room("Kitchen"), _room("Bathroom")
    _chore("Vacuum bedroom", bedroom, due_in=4, interval=14)
    _chore("Vacuum matras", bedroom, due_in=11, interval=28)
    late = _chore("Vacuum kitchen floor", kitchen, due_in=-1)
    _chore("Vacuum bathroom floor", bathroom, due_in=0)

    tiles = _round("vacuum").chores
    assert [(t.title, t.subtitle) for t in tiles] == [
        ("Kitchen", None), ("Bathroom", None), ("Bedroom", None), ("Matras", "Bedroom"),
    ]

    ChoreService.complete(late.id)
    done = _round("vacuum").chores[-1]
    assert (done.title, done.done_today) == ("Kitchen", True)


def test_rounds_skip_paused_rooms_and_mark_vacuumed_ones_for_mopping():
    kitchen, attic = _room("Kitchen"), _room("Attic")
    vacuum = _chore("Vacuum kitchen", kitchen)
    _chore("Mop kitchen", kitchen, category="mop")
    _chore("Mop attic", attic, category="mop")
    RoomService.pause(attic.id)

    assert [(t.title, t.vacuumed_today) for t in _round("mop").chores] == [("Kitchen", False)]
    ChoreService.complete(vacuum.id)
    assert _round("mop").chores[0].vacuumed_today is True


def test_choosing_which_categories_to_tick_room_by_room():
    for category in ("vacuum", "declutter", "mop", "dust"):
        _chore("Job", _room(category), category=category)
    assert [r.label for r in HomeService.get(20).rounds] == ["Vacuum", "Tidy up", "Mop"]

    CategoryService.update("dust", CategoryUpdate(room_by_room=True))
    CategoryService.update("mop", CategoryUpdate(room_by_room=False))
    CategoryService.update("vacuum", CategoryUpdate(room_by_room=True))  # keeps its place
    assert [r.label for r in HomeService.get(20).rounds] == ["Vacuum", "Tidy up", "Dust"]


def test_upgrading_from_0_8_keeps_data_and_adds_the_rounds(tmp_path, monkeypatch):
    path = tmp_path / "old.db"
    monkeypatch.setenv("AETHER_DB_PATH", str(path))
    init_db()
    migrate_db()
    chore = _chore("Vacuum kitchen", _room("Kitchen"))
    ChoreService.complete(chore.id)
    conn = sqlite3.connect(path)
    conn.executescript("""
        DROP VIEW chores_effective;
        ALTER TABLE completion_logs DROP COLUMN previous_state;
        ALTER TABLE categories DROP COLUMN round_order;
        PRAGMA user_version = 7;
    """)
    conn.close()

    init_db()
    migrate_db()

    assert [c.id for c in CategoryService.get_room_by_room()] == ["vacuum", "declutter", "mop"]
    assert len(ChoreService.get_completion_history(chore.id)) == 1
    assert _round("vacuum").chores[0].done_today


# --- Lists --------------------------------------------------------------

def test_lists_count_what_is_due_today_or_earlier(client):
    chores = [_chore("Late", due_in=-2, minutes=5), _chore("Today", minutes=20), _chore("Later", due_in=2)]
    created = client.post("/api/checklists", json={
        "name": "Visitors", "chore_ids": [c.id for c in chores],
    }).json()
    client.post("/api/checklists", json={"name": "Empty", "chore_ids": []})

    overview = {c["name"]: (c["due_count"], c["due_minutes"]) for c in client.get("/api/checklists").json()}
    assert overview == {"Visitors": (2, 25), "Empty": (0, 0)}
    detail = client.get(f"/api/checklists/{created['id']}").json()
    assert (detail["due_count"], detail["due_minutes"]) == (2, 25)


def test_every_app_icon_exists(client):
    manifest = client.get("/static/manifest.json").json()
    for path in [i["src"] for i in manifest["icons"]] + ["/static/icons/apple-touch-icon.png"]:
        assert client.get(path).status_code == 200
