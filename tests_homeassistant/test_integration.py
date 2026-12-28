"""Tests for the Home Assistant integration, with Aether's API faked."""

import copy

import aiohttp
import pytest
from homeassistant.config_entries import SOURCE_IMPORT, SOURCE_USER
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.aether.const import DOMAIN

HOST = "64c85a7e-aether"
BASE = f"http://{HOST}:8099/api"
TODO = "todo.aether_due_chores"

SNAPSHOT = {
    "generated_at": "2026-12-28T18:00:00+01:00",
    "app_version": "0.8.0",
    "vacation_active": False,
    "home": {"freshness_percent": 58, "overdue": 1, "due_today": 1, "due_soon": 4, "minutes_due": 15},
    "rooms": [
        {"id": "k1", "name": "Kitchen", "freshness_percent": 77, "overdue": 1, "chores": 13, "is_paused": False},
        {"id": "b1", "name": "Bedroom", "freshness_percent": 0, "overdue": 0, "chores": 11, "is_paused": True},
    ],
    "due_chores": [
        {"id": "c1", "name": "Clean stovetop", "room_id": "k1", "room": "Kitchen", "category": "Clean",
         "due_date": "2026-12-27", "is_overdue": True, "estimated_minutes": 5},
        {"id": "c2", "name": "Clean doors", "room_id": None, "room": None, "category": "Clean",
         "due_date": "2026-12-28", "is_overdue": False, "estimated_minutes": 10},
    ],
}


def serve(mock, snapshot=SNAPSHOT):
    """Replace every fake answer with this snapshot."""
    mock.clear_requests()
    mock.get(f"{BASE}/v1/snapshot", json=snapshot)
    mock.post(f"{BASE}/chores/c1/complete", json={})


@pytest.fixture
async def entry(hass, aioclient_mock):
    serve(aioclient_mock)
    entry = MockConfigEntry(domain=DOMAIN, data={"host": HOST, "port": 8099})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


def tick(hass, item="c1", **data):
    return hass.services.async_call(
        "todo", "update_item", {"entity_id": TODO, "item": item, **data}, blocking=True
    )


def posts(mock):
    return [call for call in mock.mock_calls if call[0].upper() == "POST"]


async def test_sensors(hass, entry):
    values = {s.entity_id: s.state for s in hass.states.async_all("sensor")}
    assert values == {
        "sensor.aether_home_freshness": "58",
        "sensor.aether_overdue_chores": "1",
        "sensor.aether_chores_due_today": "1",
        "sensor.aether_chores_due_soon": "4",
        "sensor.aether_time_needed_today": "15",
        "sensor.aether_kitchen_freshness": "77",
        "sensor.aether_bedroom_freshness": "0",
    }
    kitchen = hass.states.get("sensor.aether_kitchen_freshness")
    assert kitchen.attributes["overdue"] == 1
    assert all(s.attributes["state_class"] == "measurement" for s in hass.states.async_all("sensor"))


async def test_unreachable_is_unavailable_not_zero(hass, entry, aioclient_mock):
    aioclient_mock.clear_requests()
    aioclient_mock.get(f"{BASE}/v1/snapshot", exc=aiohttp.ClientError)
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    assert {s.state for s in hass.states.async_all(["sensor", "todo"])} == {"unavailable"}

    serve(aioclient_mock)
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    assert hass.states.get("sensor.aether_overdue_chores").state == "1"


async def test_rooms_follow_aether(hass, entry, aioclient_mock):
    changed = copy.deepcopy(SNAPSHOT)
    changed["rooms"][1].update(id="a1", name="Attic")
    serve(aioclient_mock, changed)
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    assert hass.states.get("sensor.aether_attic_freshness").state == "0"
    assert er.async_get(hass).async_get("sensor.aether_bedroom_freshness") is None

    serve(aioclient_mock)  # and back again
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    assert hass.states.get("sensor.aether_bedroom_freshness").state == "0"


async def test_ticking_completes_the_chore(hass, entry, aioclient_mock):
    assert hass.states.get(TODO).state == "2"
    after = copy.deepcopy(SNAPSHOT)
    del after["due_chores"][0]
    serve(aioclient_mock, after)
    await tick(hass, status="completed")
    assert len(posts(aioclient_mock)) == 1
    assert hass.states.get(TODO).state == "1"


async def test_failed_tick_raises_and_keeps_the_item(hass, entry, aioclient_mock):
    aioclient_mock.clear_requests()
    aioclient_mock.post(f"{BASE}/chores/c1/complete", status=500)
    with pytest.raises(HomeAssistantError):
        await tick(hass, status="completed")
    assert hass.states.get(TODO).state == "2"


async def test_renaming_is_refused(hass, entry, aioclient_mock):
    with pytest.raises(ServiceValidationError):
        await tick(hass, rename="Something else")
    assert not posts(aioclient_mock)


async def test_user_setup_prefills_the_found_host(hass, aioclient_mock):
    serve(aioclient_mock)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    data = result["data_schema"]({})
    assert data == {"host": HOST, "port": 8099}
    result = await hass.config_entries.flow.async_configure(result["flow_id"], data)
    assert result["type"] == "create_entry"


async def test_user_setup_with_a_wrong_address(hass, aioclient_mock):
    serve(aioclient_mock)
    aioclient_mock.get("http://nope:8099/api/v1/snapshot", exc=aiohttp.ClientError)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"host": "nope", "port": 8099}
    )
    assert result["errors"] == {"base": "cannot_connect"}


async def test_old_yaml_is_imported_with_a_working_host(hass, aioclient_mock):
    serve(aioclient_mock)
    aioclient_mock.get("http://aether:8099/api/v1/snapshot", exc=aiohttp.ClientError)
    assert await async_setup_component(hass, DOMAIN, {DOMAIN: {"host": "aether", "port": 8099}})
    await hass.async_block_till_done()
    (entry,) = hass.config_entries.async_entries(DOMAIN)
    assert entry.source == SOURCE_IMPORT
    assert entry.data == {"host": HOST, "port": 8099}


async def test_service_completes_a_chore(hass, entry, aioclient_mock):
    await hass.services.async_call(DOMAIN, "complete_chore", {"chore_id": "c1"}, blocking=True)
    assert len(posts(aioclient_mock)) == 1
