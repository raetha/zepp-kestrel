"""Helpers the component's tests share."""

from http import HTTPStatus

from homeassistant.helpers import entity_registry as er

from custom_components.kestrel.const import DOMAIN


async def pair(hass, entry, name="Balance 3"):
    """Pair a watch without the API. -> (its record, its token)"""
    watches = entry.runtime_data
    pairing = watches.start_pairing(name)
    status, watch, token = await watches.async_confirm(pairing.pairing_id, pairing.code)
    assert status == "ok"
    await hass.async_block_till_done()
    return watch, token


async def pair_over_http(hass, client, name="Balance 3", device_id=None):
    """Pair a watch the way the phone does. -> the confirm reply (token, watch_id, setups...)"""
    body = {"watch_name": name} if device_id is None else {"watch_name": name, "device_id": device_id}
    res = await client.post("/api/kestrel/pair", json=body)
    assert res.status == HTTPStatus.OK
    pairing_id = (await res.json())["pairing_id"]
    code = hass.config_entries.async_loaded_entries(DOMAIN)[0].runtime_data.pairings[pairing_id].code
    res = await client.post("/api/kestrel/pair/confirm", json={"pairing_id": pairing_id, "code": code})
    assert res.status == HTTPStatus.OK
    return await res.json()


def entity_of(hass, watch_id, key, platform):
    """The entity id of one of a watch's entities."""
    return er.async_get(hass).async_get_entity_id(platform, DOMAIN, f"{watch_id}_{key}")
