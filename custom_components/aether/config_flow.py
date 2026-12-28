"""Setup form for Aether."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_HOST, CONF_PORT
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import AetherClient, AetherError
from .const import DEFAULT_PORT, DOMAIN, HOST_CANDIDATES


class AetherConfigFlow(ConfigFlow, domain=DOMAIN):
    """Connects Home Assistant to the Aether add-on."""

    VERSION = 1

    async def _answers(self, host: str, port: int) -> bool:
        client = AetherClient(async_get_clientsession(self.hass), host, port)
        try:
            await client.snapshot()
        except AetherError:
            return False
        return True

    async def _find_host(self) -> str | None:
        for host in HOST_CANDIDATES:
            if await self._answers(host, DEFAULT_PORT):
                return host
        return None

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the address, prefilled when the add-on can be found."""
        errors: dict[str, str] = {}
        if user_input is not None:
            if await self._answers(user_input[CONF_HOST], user_input[CONF_PORT]):
                return self.async_create_entry(title="Aether", data=user_input)
            errors["base"] = "cannot_connect"

        suggested = user_input or {
            CONF_HOST: await self._find_host() or HOST_CANDIDATES[0],
            CONF_PORT: DEFAULT_PORT,
        }
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_HOST, default=suggested[CONF_HOST]): cv.string,
                    vol.Required(CONF_PORT, default=suggested[CONF_PORT]): cv.port,
                }
            ),
            errors=errors,
        )

    async def async_step_import(self, import_data: dict[str, Any]) -> ConfigFlowResult:
        """Take over an `aether:` block from configuration.yaml."""
        host, port = import_data[CONF_HOST], import_data[CONF_PORT]
        if not await self._answers(host, port):
            # The old docs gave a host name that doesn't exist, so look for it.
            if (found := await self._find_host()) is None:
                return self.async_abort(reason="cannot_connect")
            host, port = found, DEFAULT_PORT
        return self.async_create_entry(
            title="Aether", data={CONF_HOST: host, CONF_PORT: port}
        )
