"""Sensors for Aether: freshness and chore counts.

Every sensor has a state class, so Home Assistant keeps long-term statistics
and dashboards can show trends.
"""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, UnitOfTime
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .coordinator import AetherConfigEntry, AetherCoordinator
from .entity import AetherEntity

ROOM_PREFIX = "aether_room_"

# description.key is the field in the snapshot's "home" object.
HOME_SENSORS = (
    SensorEntityDescription(
        key="freshness_percent",
        name="Home freshness",
        icon="mdi:home-heart",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
    ),
    SensorEntityDescription(
        key="overdue",
        name="Overdue chores",
        icon="mdi:alert-circle",
        state_class=SensorStateClass.MEASUREMENT,
    ),
    SensorEntityDescription(
        key="due_today",
        name="Chores due today",
        icon="mdi:calendar-today",
        state_class=SensorStateClass.MEASUREMENT,
    ),
    SensorEntityDescription(
        key="due_soon",
        name="Chores due soon",
        icon="mdi:broom",
        state_class=SensorStateClass.MEASUREMENT,
    ),
    SensorEntityDescription(
        key="minutes_due",
        name="Time needed today",
        icon="mdi:timer-outline",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.MINUTES,
        state_class=SensorStateClass.MEASUREMENT,
    ),
)

# Unique ids from before 0.8, kept so existing entities carry on.
UNIQUE_KEYS = {"overdue": "total_overdue", "due_soon": "chores_due_soon"}


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AetherConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Add the home sensors, and one sensor per room."""
    coordinator = entry.runtime_data
    async_add_entities(AetherHomeSensor(coordinator, d) for d in HOME_SENSORS)

    known: set[str] = set()

    @callback
    def sync_rooms() -> None:
        """Follow rooms being added or deleted in Aether."""
        if not coordinator.last_update_success:
            return
        current = {room["id"] for room in coordinator.data["rooms"]}

        registry = er.async_get(hass)
        wanted = {f"{ROOM_PREFIX}{room_id}" for room_id in current}
        for item in er.async_entries_for_config_entry(registry, entry.entry_id):
            if item.unique_id.startswith(ROOM_PREFIX) and item.unique_id not in wanted:
                registry.async_remove(item.entity_id)

        new = current - known
        known.intersection_update(current)
        known.update(new)
        async_add_entities(
            AetherRoomSensor(coordinator, room)
            for room in coordinator.data["rooms"]
            if room["id"] in new
        )

    sync_rooms()
    entry.async_on_unload(coordinator.async_add_listener(sync_rooms))


class AetherHomeSensor(AetherEntity, SensorEntity):
    """A whole-home number."""

    def __init__(
        self, coordinator: AetherCoordinator, description: SensorEntityDescription
    ) -> None:
        super().__init__(coordinator, UNIQUE_KEYS.get(description.key, description.key))
        self.entity_description = description

    @property
    def native_value(self) -> int:
        """The current number."""
        return self.coordinator.data["home"][self.entity_description.key]


class AetherRoomSensor(AetherEntity, SensorEntity):
    """How fresh one room is."""

    _attr_icon = "mdi:floor-plan"
    _attr_native_unit_of_measurement = PERCENTAGE
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: AetherCoordinator, room: dict[str, Any]) -> None:
        super().__init__(coordinator, f"room_{room['id']}")
        self._room_id = room["id"]
        self._attr_name = f"{room['name']} freshness"

    @property
    def _room(self) -> dict[str, Any] | None:
        return next(
            (r for r in self.coordinator.data["rooms"] if r["id"] == self._room_id), None
        )

    @callback
    def _handle_coordinator_update(self) -> None:
        if room := self._room:
            self._attr_name = f"{room['name']} freshness"
        super()._handle_coordinator_update()

    @property
    def available(self) -> bool:
        """Unavailable when Aether is unreachable or the room is gone."""
        return super().available and self._room is not None

    @property
    def native_value(self) -> int | None:
        """Freshness in percent."""
        return room["freshness_percent"] if (room := self._room) else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Details for room cards."""
        if not (room := self._room):
            return None
        return {
            "overdue": room["overdue"],
            "chores": room["chores"],
            "paused": room["is_paused"],
        }
