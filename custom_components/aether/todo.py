"""The list of chores that are overdue or due today."""

from __future__ import annotations

from datetime import date

from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
    TodoListEntityFeature,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .api import AetherError
from .coordinator import AetherConfigEntry, AetherCoordinator
from .entity import AetherEntity


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AetherConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Add the to-do list."""
    async_add_entities([AetherTodoList(entry.runtime_data)])


class AetherTodoList(AetherEntity, TodoListEntity):
    """Due chores. Ticking one completes it in Aether, and it leaves the list."""

    _attr_name = "Due chores"
    _attr_icon = "mdi:broom"
    _attr_supported_features = TodoListEntityFeature.UPDATE_TODO_ITEM

    def __init__(self, coordinator: AetherCoordinator) -> None:
        super().__init__(coordinator, "due_chores")
        self._completing: set[str] = set()

    @property
    def todo_items(self) -> list[TodoItem]:
        """In Aether's order: most behind first."""
        return [
            TodoItem(
                uid=chore["id"],
                summary=chore["name"],
                status=TodoItemStatus.NEEDS_ACTION,
                due=date.fromisoformat(chore["due_date"]),
                description=(
                    f"{chore['room'] or 'House-wide'}, {chore['estimated_minutes']} min"
                ),
            )
            for chore in self.coordinator.data["due_chores"]
        ]

    async def async_update_todo_item(self, item: TodoItem) -> None:
        """Complete the chore. Anything else is edited in Aether itself."""
        if item.status != TodoItemStatus.COMPLETED or item.uid is None:
            raise ServiceValidationError("Chores can only be edited in Aether itself")
        if item.uid in self._completing:
            return  # a double tap must not log the chore twice
        self._completing.add(item.uid)
        try:
            await self.coordinator.async_complete(item.uid)
        except AetherError as err:
            raise HomeAssistantError(f"Chore not completed: {err}") from err
        finally:
            self._completing.discard(item.uid)
