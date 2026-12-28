"""Base entity for Aether."""

from __future__ import annotations

from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import AetherCoordinator


class AetherEntity(CoordinatorEntity[AetherCoordinator]):
    """An entity that belongs to the Aether device."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: AetherCoordinator, key: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"aether_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, DOMAIN)},
            name="Aether",
            manufacturer="Aether",
            entry_type=DeviceEntryType.SERVICE,
            sw_version=coordinator.data.get("app_version"),
        )
