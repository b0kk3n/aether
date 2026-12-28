"""Small client for the Aether add-on's API."""

from __future__ import annotations

import asyncio
from typing import Any

import aiohttp

TIMEOUT = aiohttp.ClientTimeout(total=10)


class AetherError(Exception):
    """Aether could not be reached or refused the request."""


class AetherClient:
    """Talks to one Aether add-on."""

    def __init__(self, session: aiohttp.ClientSession, host: str, port: int) -> None:
        self._session = session
        self._base = f"http://{host}:{port}/api"

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            async with self._session.request(
                method, f"{self._base}{path}", timeout=TIMEOUT, **kwargs
            ) as resp:
                if resp.status >= 400:
                    raise AetherError(f"Aether answered {resp.status} for {path}")
                return await resp.json()
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
            raise AetherError(f"Could not reach Aether: {err}") from err

    async def snapshot(self) -> dict[str, Any]:
        """Rooms, freshness scores and due chores."""
        data = await self._request("GET", "/v1/snapshot")
        if not isinstance(data, dict) or "home" not in data:
            raise AetherError("This address did not answer like Aether")
        return data

    async def complete_chore(self, chore_id: str) -> None:
        """Mark a chore as done."""
        await self._request("POST", f"/chores/{chore_id}/complete")

    async def quick_clean(self, minutes: int) -> dict[str, Any]:
        """Chores that fit in the given time."""
        return await self._request(
            "GET", "/dashboard/quick-clean", params={"minutes": minutes}
        )
