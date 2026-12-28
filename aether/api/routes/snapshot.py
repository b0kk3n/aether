"""Snapshot API route."""

from fastapi import APIRouter

from aether import __version__
from aether.core import Snapshot, SnapshotService

router = APIRouter(prefix="/v1", tags=["snapshot"])


@router.get("/snapshot", response_model=Snapshot)
def get_snapshot():
    """Rooms, freshness scores and due chores in one stable response.

    Made for Home Assistant and other dashboards. Fields are only ever added.
    """
    return SnapshotService.get(__version__)
