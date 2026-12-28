"""Tests for vacation mode: eligibility rule, start/end lifecycle, offset math."""

import pytest

from aether.core.database import get_db, init_db
from aether.core.models import (
    ChoreCreate,
    ChoreUpdate,
    RoomCreate,
    VacationOverride,
    is_vacation_eligible,
)
from aether.core.services.chore_service import ChoreService
from aether.core.services.room_service import RoomService
from aether.core.services.vacation_service import VacationService

VACUUM = "vacuum"
MAINTAIN = "maintain"


@pytest.fixture
def db(tmp_path, monkeypatch):
    """Point AETHER_DB_PATH at a scratch file for each test."""
    monkeypatch.setenv("AETHER_DB_PATH", str(tmp_path / "test.db"))
    init_db()
    yield


def _make_chore(category_id=VACUUM, interval_days=7, vacation_override=None):
    room = RoomService.create(RoomCreate(name="Test Room"))
    return ChoreService.create(ChoreCreate(
        name="Test chore",
        room_id=room.id,
        interval_days=interval_days,
        category_id=category_id,
        vacation_override=vacation_override,
    ))


def _backdate_vacation_start(days: int):
    with get_db() as conn:
        conn.execute(
            "UPDATE vacation_state SET started_at = datetime('now', 'localtime', ?) WHERE id = 1",
            (f"-{days} days",),
        )


class TestIsVacationEligible:
    def test_pausable_category_default(self):
        assert is_vacation_eligible(True, None) is True

    def test_non_pausable_category_default(self):
        assert is_vacation_eligible(False, None) is False

    def test_override_force_pause_wins_over_category(self):
        assert is_vacation_eligible(False, VacationOverride.FORCE_PAUSE) is True

    def test_override_force_exclude_wins_over_category(self):
        assert is_vacation_eligible(True, VacationOverride.FORCE_EXCLUDE) is False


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

    def test_end_shifts_eligible_chore_due_date(self, db):
        chore = _make_chore(category_id=VACUUM, interval_days=7)
        baseline_due = chore.due_date

        VacationService.start()
        _backdate_vacation_start(3)

        result = VacationService.end()
        assert result.chores_affected == 1
        assert result.days_elapsed == pytest.approx(3, abs=0.1)

        updated = ChoreService.get_by_id(chore.id)
        shift_days = (updated.due_date - baseline_due).total_seconds() / 86400
        assert shift_days == pytest.approx(3, abs=0.1)

    def test_end_does_not_shift_maintain_chore(self, db):
        chore = _make_chore(category_id=MAINTAIN, interval_days=7)
        baseline_due = chore.due_date

        VacationService.start()
        _backdate_vacation_start(3)
        result = VacationService.end()
        assert result.chores_affected == 0

        updated = ChoreService.get_by_id(chore.id)
        assert updated.due_date == baseline_due

    def test_maintain_chore_with_force_pause_override_shifts(self, db):
        chore = _make_chore(
            category_id=MAINTAIN,
            interval_days=7,
            vacation_override=VacationOverride.FORCE_PAUSE,
        )
        baseline_due = chore.due_date

        VacationService.start()
        _backdate_vacation_start(3)
        result = VacationService.end()
        assert result.chores_affected == 1

        updated = ChoreService.get_by_id(chore.id)
        shift_days = (updated.due_date - baseline_due).total_seconds() / 86400
        assert shift_days == pytest.approx(3, abs=0.1)

    def test_vacuum_chore_with_force_exclude_override_does_not_shift(self, db):
        chore = _make_chore(
            category_id=VACUUM,
            interval_days=7,
            vacation_override=VacationOverride.FORCE_EXCLUDE,
        )
        baseline_due = chore.due_date

        VacationService.start()
        _backdate_vacation_start(3)
        result = VacationService.end()
        assert result.chores_affected == 0

        updated = ChoreService.get_by_id(chore.id)
        assert updated.due_date == baseline_due

    def test_live_read_during_active_vacation_freezes_due_date(self, db):
        """The countdown should already be frozen while vacation is active,
        not just corrected retroactively when it ends."""
        chore = _make_chore(category_id=VACUUM, interval_days=7)
        baseline_due = chore.due_date

        VacationService.start()
        _backdate_vacation_start(3)

        live = ChoreService.get_by_id(chore.id)
        shift_days = (live.due_date - baseline_due).total_seconds() / 86400
        assert shift_days == pytest.approx(3, abs=0.1)


class TestChoreUpdateOverride:
    def test_override_persists_and_clears(self, db):
        chore = _make_chore(category_id=MAINTAIN)
        assert chore.vacation_override is None

        updated = ChoreService.update(
            chore.id, ChoreUpdate(vacation_override=VacationOverride.FORCE_EXCLUDE)
        )
        assert updated.vacation_override == VacationOverride.FORCE_EXCLUDE

        # Omitting the field on a later update must not clear it.
        updated2 = ChoreService.update(chore.id, ChoreUpdate(name=chore.name))
        assert updated2.vacation_override == VacationOverride.FORCE_EXCLUDE

        # Explicitly setting it back to None clears it (inherit category default).
        updated3 = ChoreService.update(chore.id, ChoreUpdate(vacation_override=None))
        assert updated3.vacation_override is None


class TestCompletionResetsPauseOffsets:
    """Completing a chore starts a fresh cycle: pause time from earlier
    cycles must not push the next due date out."""

    def _due_in_days(self, chore_id):
        from datetime import datetime
        chore = ChoreService.get_by_id(chore_id)
        return (chore.due_date - datetime.now()).total_seconds() / 86400

    def test_old_vacation_offset_cleared_on_complete(self, db):
        chore = _make_chore(category_id=VACUUM, interval_days=30)
        VacationService.start()
        _backdate_vacation_start(5)
        VacationService.end()

        ChoreService.complete(chore.id)
        assert self._due_in_days(chore.id) == pytest.approx(30, abs=0.01)

    def test_old_room_pause_offset_cleared_on_complete(self, db):
        chore = _make_chore(category_id=MAINTAIN, interval_days=30)
        RoomService.pause(chore.room_id)
        with get_db() as conn:
            conn.execute(
                "UPDATE rooms SET paused_at = datetime('now', 'localtime', '-5 days') WHERE id = ?",
                (chore.room_id,),
            )
        RoomService.unpause(chore.room_id)

        ChoreService.complete(chore.id)
        assert self._due_in_days(chore.id) == pytest.approx(30, abs=0.01)

    def test_complete_during_active_vacation_only_counts_later_pause(self, db):
        chore = _make_chore(category_id=VACUUM, interval_days=30)
        VacationService.start()
        _backdate_vacation_start(5)

        ChoreService.complete(chore.id)
        assert self._due_in_days(chore.id) == pytest.approx(30, abs=0.01)

        VacationService.end()
        assert self._due_in_days(chore.id) == pytest.approx(30, abs=0.01)

    def test_complete_during_active_room_pause_only_counts_later_pause(self, db):
        chore = _make_chore(category_id=VACUUM, interval_days=30)
        RoomService.pause(chore.room_id)
        with get_db() as conn:
            conn.execute(
                "UPDATE rooms SET paused_at = datetime('now', 'localtime', '-5 days') WHERE id = ?",
                (chore.room_id,),
            )
        VacationService.start()
        _backdate_vacation_start(3)

        ChoreService.complete(chore.id)
        assert self._due_in_days(chore.id) == pytest.approx(30, abs=0.01)

        VacationService.end()
        RoomService.unpause(chore.room_id)
        assert self._due_in_days(chore.id) == pytest.approx(30, abs=0.01)
