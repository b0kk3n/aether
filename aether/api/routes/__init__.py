"""API routes for Aether."""

from .rooms import router as rooms_router
from .chores import router as chores_router
from .categories import router as categories_router
from .checklists import router as checklists_router
from .dashboard import router as dashboard_router
from .vacation import router as vacation_router
from .settings import router as settings_router
from .snapshot import router as snapshot_router

__all__ = [
    "rooms_router",
    "chores_router",
    "categories_router",
    "checklists_router",
    "dashboard_router",
    "vacation_router",
    "settings_router",
    "snapshot_router",
]
