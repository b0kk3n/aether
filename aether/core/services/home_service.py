"""Home service - what the Home screen shows, in one response."""

from collections import Counter

from aether.core.models import (
    Category,
    ChoreWithRoom,
    HomeOverview,
    HomeRoom,
    RoundCategory,
    RoundChore,
)
from aether.core.services.app_settings_service import AppSettingsService
from aether.core.services.category_service import CategoryService
from aether.core.services.chore_service import ChoreService
from aether.core.services.prioritizer import Prioritizer
from aether.core.services.room_service import RoomService
from aether.core.services.vacation_service import VacationService

# Longer than this never fits the time you can pick on Home
BIG_JOB_MINUTES = 60
MAX_BIG_JOBS = 2
MAX_ROOMS = 4


class HomeService:
    """Builds the Home screen."""

    @staticmethod
    def get(minutes: int) -> HomeOverview:
        """Get the Home screen for the time someone has right now."""
        chores = Prioritizer.get_prioritized_chores()
        short = [c for c in chores if c.estimated_minutes <= BIG_JOB_MINUTES]
        jobs = Prioritizer.fit_in(short, minutes)
        chosen = {c.id for c in jobs}
        rooms = sorted(
            (
                r for r in RoomService.get_all_with_freshness()
                if r.chore_count and not r.is_paused and r.freshness_percent < 100
            ),
            key=lambda r: r.freshness_percent,
        )

        return HomeOverview(
            household_name=AppSettingsService.get().household_name,
            vacation_active=VacationService.get_status().is_active,
            freshness_percent=Prioritizer.get_dashboard().overall_freshness,
            minutes=minutes,
            jobs=jobs,
            longer_jobs=sum(c.due_in_days <= 0 and c.id not in chosen for c in short),
            big_jobs=[
                c for c in chores
                if c.estimated_minutes > BIG_JOB_MINUTES and c.due_in_days <= 0
            ][:MAX_BIG_JOBS],
            rounds=HomeService._get_rounds(),
            rooms=[
                HomeRoom(id=r.id, name=r.name, freshness_percent=r.freshness_percent)
                for r in rooms[:MAX_ROOMS]
            ],
        )

    @staticmethod
    def _get_rounds() -> list[RoundCategory]:
        """Categories to tick off room by room, each with one tile per chore."""
        chores = [
            c for c in ChoreService.get_all_with_room()
            if not (c.room and c.room.is_paused)
        ]
        vacuumed = {
            c.room_id for c in chores
            if c.category_id == "vacuum" and c.room_id and c.done_today
        }

        rounds = []
        for category in CategoryService.get_room_by_room():
            own = [c for c in chores if c.category_id == category.id]
            per_room = Counter(c.room_id for c in own)
            # Still to do first, by due date. Rooms done today go last.
            own.sort(key=lambda c: (c.done_today, c.due_date))
            rounds.append(RoundCategory(
                id=category.id,
                # The stock "Declutter" reads as tidying up when you're doing it
                label="Tidy up" if category.name == "Declutter" else category.name,
                chores=[
                    HomeService._to_tile(
                        c, category, per_room[c.room_id],
                        category.id == "mop" and c.room_id in vacuumed,
                    )
                    for c in own
                ],
            ))
        return [r for r in rounds if r.chores]

    @staticmethod
    def _to_tile(
        chore: ChoreWithRoom, category: Category, in_room: int, vacuumed_today: bool
    ) -> RoundChore:
        """Name a tile after its room, or after the job where that's ambiguous.

        "Vacuum bedroom" becomes "Bedroom"; "Vacuum matras" in the same room
        becomes "Matras", with the bedroom as subtitle.
        """
        job = chore.name
        if job.lower().startswith(category.name.lower() + " "):
            job = job[len(category.name):].strip()
        job = job[:1].upper() + job[1:]
        room = chore.room.name if chore.room else None
        is_whole_room = room and (
            in_room == 1 or job.lower().removesuffix(" floor") in room.lower()
        )
        return RoundChore(
            **ChoreService.to_status(chore, room).model_dump(),
            title=room if is_whole_room else job,
            subtitle=None if is_whole_room else room,
            vacuumed_today=vacuumed_today,
        )
