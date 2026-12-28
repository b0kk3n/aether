"""Snapshot service - the home's state in one read-only, stable response."""

from datetime import datetime, timedelta

from aether.core.models import (
    Snapshot,
    SnapshotChore,
    SnapshotHome,
    SnapshotRoom,
)
from aether.core.services.chore_service import ChoreService
from aether.core.services.prioritizer import Prioritizer
from aether.core.services.room_service import RoomService
from aether.core.services.vacation_service import VacationService

DUE_SOON_DAYS = 3


class SnapshotService:
    """Builds the snapshot that Home Assistant and other consumers read."""

    @staticmethod
    def get(app_version: str) -> Snapshot:
        """Get the current state of the home.

        Chores in paused rooms are frozen, so they never count as due here.
        """
        now = datetime.now()
        chores = [
            c for c in ChoreService.get_all_with_room()
            if not (c.room and c.room.is_paused)
        ]
        overdue = [c for c in chores if c.is_overdue]
        upcoming = [c for c in chores if not c.is_overdue]
        due_today = [c for c in upcoming if c.due_date.date() == now.date()]
        due_soon = [c for c in upcoming if c.due_date - now <= timedelta(days=DUE_SOON_DAYS)]
        # Most behind first, relative to how often it's done: a weekly job two
        # days late matters more than a yearly one a week late. Small widgets
        # only show the first few.
        due = sorted(
            overdue + due_today,
            key=lambda c: ((c.due_date - now) / timedelta(days=max(1, c.interval_days)), c.name),
        )

        return Snapshot(
            generated_at=now.astimezone(),
            app_version=app_version,
            vacation_active=VacationService.get_status().is_active,
            home=SnapshotHome(
                freshness_percent=Prioritizer.get_dashboard().overall_freshness,
                overdue=len(overdue),
                due_today=len(due_today),
                due_soon=len(due_soon),
                minutes_due=sum(c.estimated_minutes for c in due),
            ),
            rooms=[
                SnapshotRoom(
                    id=r.id,
                    name=r.name,
                    freshness_percent=r.freshness_percent,
                    overdue=0 if r.is_paused else r.overdue_count,
                    chores=r.chore_count,
                    is_paused=r.is_paused,
                )
                for r in RoomService.get_all_with_freshness()
            ],
            due_chores=[
                SnapshotChore(
                    id=c.id,
                    name=c.name,
                    room_id=c.room_id,
                    room=c.room.name if c.room else None,
                    category=c.category_name,
                    due_date=c.due_date.date(),
                    is_overdue=c.is_overdue,
                    estimated_minutes=c.estimated_minutes,
                )
                for c in due
            ],
        )
