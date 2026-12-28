"""Aether integration for Home Assistant."""

from __future__ import annotations

import voluptuous as vol

from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntryState
from homeassistant.const import CONF_HOST, CONF_PORT, Platform
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.typing import ConfigType

from .api import AetherClient, AetherError
from .const import DEFAULT_PORT, DOMAIN
from .coordinator import AetherConfigEntry, AetherCoordinator

PLATFORMS = [Platform.SENSOR, Platform.TODO]

# Setup happens in the UI now. An existing YAML block is still accepted, and
# imported once.
CONFIG_SCHEMA = vol.Schema(
    {
        DOMAIN: vol.Schema(
            {
                vol.Required(CONF_HOST): cv.string,
                vol.Optional(CONF_PORT, default=DEFAULT_PORT): cv.port,
            }
        )
    },
    extra=vol.ALLOW_EXTRA,
)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the services, and import a YAML block if there is one."""

    def get_coordinator() -> AetherCoordinator:
        for entry in hass.config_entries.async_entries(DOMAIN):
            if entry.state is ConfigEntryState.LOADED:
                return entry.runtime_data
        raise ServiceValidationError("Aether is not connected")

    async def handle_complete_chore(call: ServiceCall) -> None:
        """Mark a chore as complete."""
        coordinator = get_coordinator()
        try:
            await coordinator.async_complete(call.data["chore_id"])
        except AetherError as err:
            raise HomeAssistantError(f"Chore not completed: {err}") from err

    async def handle_what_now(call: ServiceCall) -> None:
        """Ask Aether what to do with the available time."""
        minutes = call.data["minutes"]
        try:
            data = await get_coordinator().client.quick_clean(minutes)
        except AetherError as err:
            raise HomeAssistantError(str(err)) from err
        hass.bus.async_fire(
            f"{DOMAIN}_what_now",
            {"minutes": minutes, "chores": [c["name"] for c in data["chores"][:5]]},
        )

    hass.services.async_register(
        DOMAIN,
        "complete_chore",
        handle_complete_chore,
        schema=vol.Schema({vol.Required("chore_id"): cv.string}),
    )
    hass.services.async_register(
        DOMAIN,
        "what_now",
        handle_what_now,
        schema=vol.Schema({vol.Optional("minutes", default=30): cv.positive_int}),
    )

    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(
                DOMAIN, context={"source": SOURCE_IMPORT}, data=dict(config[DOMAIN])
            )
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: AetherConfigEntry) -> bool:
    """Connect to the add-on."""
    client = AetherClient(
        async_get_clientsession(hass), entry.data[CONF_HOST], entry.data[CONF_PORT]
    )
    coordinator = AetherCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: AetherConfigEntry) -> bool:
    """Disconnect."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
