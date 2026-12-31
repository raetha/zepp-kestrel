"""Edge cases: bad requests, failing services, each domain's action, limits."""

import asyncio
from http import HTTPStatus
from unittest.mock import patch

from pytest_homeassistant.common import async_capture_events, async_mock_service

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.kestrel.const import COMMANDS_KEPT, EVENT_FIRED, PAIR_WINDOW, TOKEN_HEADER
from custom_components.kestrel.targets import service_call

from .common import pair


async def test_bad_bodies_are_rejected(hass, setup_entry, hass_client_no_auth):
    client = await hass_client_no_auth()
    headers = {TOKEN_HEADER: (await pair(hass, setup_entry))[1], "Content-Type": "application/json"}
    # pairing without a body still works (default name); confirm needs JSON
    res = await client.post("/api/kestrel/pair", data="not json")
    assert res.status == HTTPStatus.OK
    res = await client.post("/api/kestrel/pair/confirm", data="not json")
    assert res.status == HTTPStatus.BAD_REQUEST
    for path in ("/api/kestrel/fire", "/api/kestrel/probe"):
        res = await client.post(path, headers=headers, data="not json")
        assert res.status == HTTPStatus.BAD_REQUEST, path
    res = await client.post("/api/kestrel/probe", headers=headers, json=[1, 2])
    assert res.status == HTTPStatus.BAD_REQUEST
    res = await client.post("/api/kestrel/fire", headers={TOKEN_HEADER: "nope"}, json={})
    assert res.status == HTTPStatus.UNAUTHORIZED
    res = await client.post("/api/kestrel/probe", headers={TOKEN_HEADER: "nope"}, json={})
    assert res.status == HTTPStatus.UNAUTHORIZED


async def test_a_failing_service_is_reported(hass, setup_entry, hass_client_no_auth):
    hass.states.async_set("light.lamp", "off")

    async def broken(call):
        raise HomeAssistantError("Lamp unreachable")

    hass.services.async_register("light", "toggle", broken)
    client = await hass_client_no_auth()
    res = await client.post(
        "/api/kestrel/fire",
        headers={TOKEN_HEADER: (await pair(hass, setup_entry))[1]},
        json={"target": "light.lamp", "seq": 1},
    )
    assert await res.json() == {"ok": False, "error": "Lamp unreachable"}


async def test_pairing_reports_only_the_home_address(hass, setup_entry, hass_client_no_auth):
    await hass.config.async_update(internal_url="http://192.168.1.5:8123", external_url="https://abc.ui.nabu.casa")
    client = await hass_client_no_auth()
    res = await client.post("/api/kestrel/pair", json={"watch_name": "W"})
    pairing_id = (await res.json())["pairing_id"]
    code = setup_entry.runtime_data.pairings[pairing_id].code
    res = await client.post("/api/kestrel/pair/confirm", json={"pairing_id": pairing_id, "code": code})
    assert (await res.json())["urls"] == {"internal": "http://192.168.1.5:8123"}  # never the Nabu Casa one


async def test_hidden_and_disabled_entities_are_left_out(hass, setup_entry, hass_client_no_auth):
    ent_reg = er.async_get(hass)
    hidden = ent_reg.async_get_or_create("light", "test", "hidden", suggested_object_id="hidden")
    ent_reg.async_update_entity(hidden.entity_id, hidden_by=er.RegistryEntryHider.USER)
    hass.states.async_set("light.hidden", "off")
    hass.states.async_set("light.shown", "off")
    client = await hass_client_no_auth()
    res = await client.get("/api/kestrel/targets", headers={TOKEN_HEADER: (await pair(hass, setup_entry))[1]})
    assert [t["id"] for t in (await res.json())["targets"]] == ["light.shown"]


async def test_each_domain_maps_to_its_service(hass, setup_entry):
    assert service_call(hass, "scene.movie", "toggle", None, False)[:2] == ("scene", "turn_on")
    assert service_call(hass, "script.goodnight", "toggle", None, False)[:2] == ("script", "turn_on")
    assert service_call(hass, "button.bell", "toggle", None, False)[:2] == ("button", "press")
    assert service_call(hass, "media_player.tv", "toggle", None, False)[:2] == ("media_player", "media_play_pause")
    assert service_call(hass, "switch.fan", "toggle", None, False)[:2] == ("homeassistant", "toggle")
    assert service_call(hass, "lock.door", "toggle", None, True)[:2] == ("lock", "lock")
    assert service_call(hass, "light.lamp", "dim", "bad", False)[2]["brightness_step_pct"] == 0
    assert service_call(hass, "light.lamp", "dim", 500, False)[2]["brightness_step_pct"] == 100


async def test_rate_limit_window_slides(hass, setup_entry):
    watches = setup_entry.runtime_data
    for _ in range(10):
        assert watches.allow_start("1.2.3.4", now=0)
    assert not watches.allow_start("1.2.3.4", now=1)
    assert watches.allow_start("1.2.3.4", now=PAIR_WINDOW + 1)


async def test_a_request_without_a_token_is_no_watch(hass, setup_entry):
    assert setup_entry.runtime_data.by_token(None) is None


async def test_bodies_that_are_not_objects_are_rejected(hass, setup_entry, hass_client_no_auth):
    client = await hass_client_no_auth()
    headers = {TOKEN_HEADER: (await pair(hass, setup_entry))[1]}
    for body in ([1], "text", 5, None):
        assert (await client.post("/api/kestrel/pair", json=body)).status in (HTTPStatus.OK, HTTPStatus.TOO_MANY_REQUESTS)
        for path in ("pair/confirm", "fire", "takeover", "paints", "settings", "probe"):
            res = await client.post(f"/api/kestrel/{path}", headers=headers, json=body)
            assert res.status == HTTPStatus.BAD_REQUEST, (path, body)


async def test_a_slow_device_is_answered_in_time_and_a_retry_joins_it(hass, setup_entry, hass_client_no_auth):
    """The phone gives up on an address after 2.5 s: it would report a slow lock as failed,
    or try its next address with the same command."""
    hass.states.async_set("switch.pump", "off")
    release, calls = asyncio.Event(), []

    async def slow(call):
        calls.append(call)
        await release.wait()
        hass.states.async_set("switch.pump", "on")

    hass.services.async_register("switch", "toggle", slow)
    events = async_capture_events(hass, EVENT_FIRED)
    watch, token = await pair(hass, setup_entry)
    client = await hass_client_no_auth()
    headers, body = {TOKEN_HEADER: token}, {"target": "switch.pump", "seq": 7}
    with patch("custom_components.kestrel.http.FIRE_ANSWER_WITHIN", 0.05):
        first = await (await client.post("/api/kestrel/fire", headers=headers, json=body)).json()
        retry = await (await client.post("/api/kestrel/fire", headers=headers, json=body)).json()
    assert first == {"ok": True, "pending": True}
    assert retry == {"ok": True, "pending": True, "duplicate": True}
    assert len(calls) == 1 and not events

    release.set()
    await hass.async_block_till_done()
    assert len(events) == 1  # noted once it's really done
    assert setup_entry.runtime_data.status(watch["id"])["last_fired"]["entity_id"] == "switch.pump"
    late = await (await client.post("/api/kestrel/fire", headers=headers, json=body)).json()
    assert late == {"ok": True, "state": "on", "duplicate": True} and len(calls) == 1


async def test_a_slow_device_that_fails_after_the_answer_is_logged(hass, setup_entry, hass_client_no_auth, caplog):
    hass.states.async_set("switch.pump", "off")

    async def broken(call):
        await asyncio.sleep(0.1)
        raise HomeAssistantError("Pump unreachable")

    hass.services.async_register("switch", "toggle", broken)
    client = await hass_client_no_auth()
    headers = {TOKEN_HEADER: (await pair(hass, setup_entry))[1]}
    with patch("custom_components.kestrel.http.FIRE_ANSWER_WITHIN", 0.02):
        res = await client.post("/api/kestrel/fire", headers=headers, json={"target": "switch.pump", "seq": 1})
        assert (await res.json())["pending"] is True
        await asyncio.sleep(0.15)
        await hass.async_block_till_done()
    assert "failed: Pump unreachable" in caplog.text


async def test_a_retry_reports_what_the_first_try_did(hass, setup_entry, hass_client_no_auth):
    """A repeated command is never run again, and never called done when it wasn't."""
    hass.states.async_set("lock.door", "locked")
    hass.states.async_set("light.lamp", "off")
    calls = async_mock_service(hass, "light", "toggle", raise_exception=HomeAssistantError("Lamp unreachable"))
    client = await hass_client_no_auth()
    headers = {TOKEN_HEADER: (await pair(hass, setup_entry))[1]}
    for target, reply in (
        ("lock.door", {"ok": False, "needsConfirm": True}),
        ("light.lamp", {"ok": False, "error": "Lamp unreachable"}),
    ):
        body = {"target": target, "seq": target}  # not a number: nothing to match a retry by
        assert await (await client.post("/api/kestrel/fire", headers=headers, json=body)).json() == reply
        body["seq"] = len(target)
        assert await (await client.post("/api/kestrel/fire", headers=headers, json=body)).json() == reply
        again = await (await client.post("/api/kestrel/fire", headers=headers, json=body)).json()
        assert again == {**reply, "duplicate": True}
    assert len(calls) == 2


async def test_only_the_newest_commands_are_remembered(hass, setup_entry):
    watches = setup_entry.runtime_data

    async def run():
        return {"ok": True}

    for seq in range(COMMANDS_KEPT + 1):
        assert watches.run_once("w", seq, run)[1] is False
    assert watches.run_once("w", COMMANDS_KEPT, run)[1] is True
    assert watches.run_once("w", 0, run)[1] is False  # forgotten


async def test_fire_without_a_seq_still_runs(hass, setup_entry, hass_client_no_auth):
    hass.states.async_set("switch.fan", "off")
    calls = async_mock_service(hass, "switch", "toggle")
    client = await hass_client_no_auth()
    res = await client.post(
        "/api/kestrel/fire", headers={TOKEN_HEADER: (await pair(hass, setup_entry))[1]}, json={"target": "switch.fan"}
    )
    assert (await res.json())["ok"] is True
    await hass.async_block_till_done()
    assert len(calls) == 1
