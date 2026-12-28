"""Keeps the latest Aether snapshot and shares it with all entities."""

from __future__ import annotations

import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import AetherClient, AetherError
from .const import DOMAIN, SCAN_INTERVAL

_LOGGER = logging.getLogger(__name__)

type AetherConfigEntry = ConfigEntry[AetherCoordinator]


class AetherCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Polls Aether.

    A failed poll makes the entities unavailable. It never falls back to 0,
    which would read as a perfectly clean house.
    """

    config_entry: AetherConfigEntry

    def __init__(
        self, hass: HomeAssistant, entry: AetherConfigEntry, client: AetherClient
    ) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=SCAN_INTERVAL,
        )
        self.client = client

    async def _async_update_data(self) -> dict[str, Any]:
        try:
            return await self.client.snapshot()
        except AetherError as err:
            raise UpdateFailed(str(err)) from err

    async def async_complete(self, chore_id: str) -> None:
        """Mark a chore as done and refresh straight away."""
        await self.client.complete_chore(chore_id)
        await self.async_refresh()
