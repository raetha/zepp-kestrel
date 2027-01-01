"""Each paired watch's sensors and switches."""

from datetime import timedelta

from freezegun.api import FrozenDateTimeFactory
from pytest_homeassistant.common import async_capture_events, async_mock_service

from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

from custom_components.kestrel.const import DOMAIN, EVENT_FIRED, TOKEN_HEADER

from .common import entity_of, pair

SPOT = {"heading": 12.5, "headingSpread": 4, "pitch": 3, "pitchSpread": 2, "n": 30}


async def test_a_paired_watch_gets_its_entities(hass, setup_entry):
    watch, _ = await pair(hass, setup_entry)
    reg = er.async_get(hass)
    device = dr.async_get(hass).async_get_device_by_identifier((DOMAIN, watch["id"]), setup_entry.entry_id)
    ids = {e.unique_id for e in er.async_entries_for_device(reg, device.id, include_disabled_entities=True)}
    assert ids == {
        f"{watch['id']}_{k}"
        for k in ("trigger", "last_triggered", "room", "last_seen", "address", "phone_version", "painted_devices", "calibrated_rooms", "gesture", "gesture_kind",
            "instant_toggle", "instant_toggle_delay", "gesture_gyro", "gesture_jolt", "room_source",
            "open_on_point", "learn", "volume_limit", "volume_step_limit", "screen_time", "paint_map", "detailed_diagnostics")
    }
    assert hass.states.get(entity_of(hass, watch["id"], "painted_devices", "sensor")).state == "0"
    assert hass.states.get(entity_of(hass, watch["id"], "last_triggered", "sensor")).state == "unknown"
    assert hass.states.get(entity_of(hass, watch["id"], "gesture", "switch")).state == "on"


async def test_requests_report_last_seen_address_version_and_room(
    hass, setup_entry, hass_client_no_auth, freezer: FrozenDateTimeFactory
):
    kitchen = ar.async_get(hass).async_create("Kitchen")
    watch, token = await pair(hass, setup_entry)
    client = await hass_client_no_auth()
    h = {TOKEN_HEADER: token}
    await client.get("/api/kestrel/sync?v=0.1.0-dev.37", headers=h)
    await hass.async_block_till_done()

    address = hass.states.get(entity_of(hass, watch["id"], "address", "sensor")).state
    assert address.startswith("http://127.0.0.1:")
    seen = hass.states.get(entity_of(hass, watch["id"], "last_seen", "sensor")).state
    assert dt_util.parse_datetime(seen) is not None
    device = dr.async_get(hass).async_get_device_by_identifier((DOMAIN, watch["id"]), setup_entry.entry_id)
    assert device.sw_version == "0.1.0-dev.37"
    # the phone side says its build in a header, on every request: the same, then different
    side = {**h, "X-Kestrel-Side": "0.1.0-dev.37"}
    await client.get("/api/kestrel/sync?v=0.1.0-dev.37", headers=side)
    await hass.async_block_till_done()
    phone = hass.states.get(entity_of(hass, watch["id"], "phone_version", "sensor"))
    assert phone.state == "0.1.0-dev.37" and phone.attributes["matches_watch"] is True
    await client.get("/api/kestrel/targets", headers={**h, "X-Kestrel-Side": "0.1.0-dev.39"})
    await hass.async_block_till_done()
    assert hass.states.get(entity_of(hass, watch["id"], "phone_version", "sensor")).state == "0.1.0-dev.39"
    await client.get("/api/kestrel/sync?v=0.1.0-dev.38", headers=side)
    await hass.async_block_till_done()
    phone = hass.states.get(entity_of(hass, watch["id"], "phone_version", "sensor"))
    assert phone.attributes == {**phone.attributes, "watch_version": "0.1.0-dev.38", "matches_watch": False}

    await client.get(f"/api/kestrel/room?here={kitchen.id}", headers=h)
    await client.get("/api/kestrel/room?here=nowhere", headers=h)  # unknown areas are ignored
    await hass.async_block_till_done()
    room = hass.states.get(entity_of(hass, watch["id"], "room", "sensor"))
    assert room.state == "Kitchen" and room.attributes["area_id"] == kitchen.id

    # "last seen" alone moves on at most once a minute
    freezer.tick(timedelta(seconds=10))
    await client.get("/api/kestrel/room", headers=h)
    await hass.async_block_till_done()
    assert hass.states.get(entity_of(hass, watch["id"], "last_seen", "sensor")).state == seen
    freezer.tick(timedelta(seconds=60))
    await client.get("/api/kestrel/room", headers=h)
    await hass.async_block_till_done()
    assert hass.states.get(entity_of(hass, watch["id"], "last_seen", "sensor")).state != seen


async def test_last_triggered_and_counts(hass, setup_entry, hass_client_no_auth):
    kitchen = ar.async_get(hass).async_create("Kitchen")
    hass.states.async_set("light.pendants", "off", {"friendly_name": "Pendants"})
    watch, token = await pair(hass, setup_entry)
    client = await hass_client_no_auth()
    body = {"target": "light.pendants", "action": "toggle", "via": "flick", "room": kitchen.id, "seq": 1}
    res = await client.post("/api/kestrel/fire", json=body, headers={TOKEN_HEADER: token})
    assert (await res.json())["ok"]
    await hass.async_block_till_done()

    fired = hass.states.get(entity_of(hass, watch["id"], "last_triggered", "sensor"))
    assert fired.state == "Pendants"
    assert fired.attributes["entity_id"] == "light.pendants"
    assert fired.attributes["via"] == "flick" and fired.attributes["room"] == "Kitchen"
    assert hass.states.get(entity_of(hass, watch["id"], "room", "sensor")).state == "Kitchen"

    watches = setup_entry.runtime_data
    await watches.async_save_paints(watch["id"], {"light.pendants": [SPOT]})
    await hass.async_block_till_done()
    assert hass.states.get(entity_of(hass, watch["id"], "painted_devices", "sensor")).state == "1"
    assert hass.states.get(entity_of(hass, watch["id"], "calibrated_rooms", "sensor")).state == "0"


async def test_the_event_entity_fires_with_kestrel_fired(hass, setup_entry, hass_client_no_auth):
    kitchen = ar.async_get(hass).async_create("Kitchen")
    hass.states.async_set("light.pendants", "on")
    hass.states.async_set("lock.door", "locked")
    async_mock_service(hass, "light", "turn_on")
    calls = async_mock_service(hass, "light", "toggle")
    watch, token = await pair(hass, setup_entry, "Balance 3")
    other, _ = await pair(hass, setup_entry, "Other")
    event = entity_of(hass, watch["id"], "trigger", "event")
    assert hass.states.get(event).state == "unknown"
    assert hass.states.get(event).attributes["event_types"] == ["toggle", "dim", "volume"]
    bus = async_capture_events(hass, EVENT_FIRED)
    client = await hass_client_no_auth()

    async def fire(**body):
        res = await client.post("/api/kestrel/fire", json=body, headers={TOKEN_HEADER: token})
        await hass.async_block_till_done()
        return await res.json()

    toggle = {"target": "light.pendants", "via": "flick", "room": kitchen.id, "seq": 1}
    assert (await fire(**toggle))["ok"]
    first = hass.states.get(event)
    assert dt_util.parse_datetime(first.state) is not None
    shown = {k: first.attributes[k] for k in ("event_type", "target", "via", "area_id")}
    assert shown == {"event_type": "toggle", "target": "light.pendants", "via": "flick", "area_id": kitchen.id}
    assert shown == {"event_type": bus[0].data["action"], **{k: bus[0].data[k] for k in ("target", "via", "area_id")}}
    assert first.context.id == bus[0].context.id == calls[0].context.id  # the logbook ties them together

    # a retry, and a lock still to be confirmed, did nothing new
    assert (await fire(**toggle))["duplicate"]
    assert (await fire(target="lock.door", seq=2))["needsConfirm"]
    assert hass.states.get(event).state == first.state and len(bus) == 1

    assert (await fire(target="light.pendants", action="dim", value=10, via="dim", seq=3))["ok"]
    second = hass.states.get(event)
    assert second.state > first.state
    assert second.attributes["event_type"] == "dim" and second.attributes["area_id"] is None
    assert hass.states.get(entity_of(hass, other["id"], "trigger", "event")).state == "unknown"


async def test_an_automation_can_use_the_event_entity(hass, setup_entry, hass_client_no_auth):
    """The README's example: event.received, for one action on one device."""
    hass.states.async_set("light.pendants", "on")
    async_mock_service(hass, "light", "turn_on")
    async_mock_service(hass, "light", "toggle")
    ran = async_capture_events(hass, "pendants_triggered")
    watch, token = await pair(hass, setup_entry)
    assert await async_setup_component(hass, "automation", {"automation": {
        "triggers": {
            "trigger": "event.received",
            "target": {"entity_id": entity_of(hass, watch["id"], "trigger", "event")},
            "options": {"event_type": "toggle"},
        },
        "conditions": "{{ trigger.to_state.attributes.target == 'light.pendants' }}",
        "actions": {"event": "pendants_triggered"},
    }})
    await hass.async_block_till_done()
    client = await hass_client_no_auth()
    for seq, action in enumerate(("toggle", "dim", "toggle")):
        body = {"target": "light.pendants", "action": action, "value": 10, "seq": seq}
        assert (await (await client.post("/api/kestrel/fire", json=body, headers={TOKEN_HEADER: token})).json())["ok"]
        await hass.async_block_till_done()
    assert len(ran) == 2


async def test_switches_change_the_watch_settings(hass, setup_entry):
    watch, _ = await pair(hass, setup_entry)
    watches = setup_entry.runtime_data
    gesture = entity_of(hass, watch["id"], "gesture", "switch")
    instant = entity_of(hass, watch["id"], "instant_toggle", "switch")

    await hass.services.async_call("switch", "turn_off", {"entity_id": gesture}, blocking=True)
    await hass.services.async_call("switch", "turn_on", {"entity_id": instant}, blocking=True)
    settings = watches.synced(watch["id"])
    assert settings["settings"]["gesture"]["enabled"] is False
    assert settings["settings"]["dwell"]["enabled"] is True
    assert settings["settings_rev"] == 2  # the watch picks it up on its next sync
    assert hass.states.get(gesture).state == "off"
    assert hass.states.get(instant).state == "on"


async def test_entities_go_unavailable_when_the_watch_is_unpaired(hass, setup_entry):
    watch, _ = await pair(hass, setup_entry)
    entity_id = entity_of(hass, watch["id"], "room", "sensor")
    await setup_entry.runtime_data.async_remove([watch["id"]])
    hass.states.async_set("light.x", "on")  # unrelated change; the entity reports on its next update
    sensor = hass.data["entity_components"]["sensor"].get_entity(entity_id)
    assert sensor.available is False


async def test_unload_removes_the_entities(hass, setup_entry):
    watch, _ = await pair(hass, setup_entry)
    entity_id = entity_of(hass, watch["id"], "room", "sensor")
    assert await hass.config_entries.async_unload(setup_entry.entry_id)
    await hass.async_block_till_done()
    assert hass.states.get(entity_id).state == "unavailable"


async def test_gesture_select_switches_between_calibrations(hass, setup_entry):
    watch, _ = await pair(hass, setup_entry)
    watches = setup_entry.runtime_data
    await watches.async_update_settings(watch["id"], {"gesture": {"calibrations": {"snap": {"jolt": 193}}}})
    select = entity_of(hass, watch["id"], "gesture_kind", "select")
    assert hass.states.get(select).state == "flick"
    await hass.services.async_call("select", "select_option", {"entity_id": select, "option": "snap"}, blocking=True)
    gesture = watches.synced(watch["id"])["settings"]["gesture"]
    assert gesture["kind"] == "snap" and gesture["calibrations"]["snap"] == {"gyro": None, "jolt": 193.0}
    assert hass.states.get(select).state == "snap"


async def test_settings_entities(hass, setup_entry):
    watch, _ = await pair(hass, setup_entry)
    watches = setup_entry.runtime_data
    s = lambda: watches.synced(watch["id"])["settings"]  # noqa: E731

    await hass.services.async_call(
        "switch", "turn_on", {"entity_id": entity_of(hass, watch["id"], "instant_toggle", "switch")}, blocking=True
    )
    delay = entity_of(hass, watch["id"], "instant_toggle_delay", "number")
    assert hass.states.get(delay).state == "3.0"
    await hass.services.async_call("number", "set_value", {"entity_id": delay, "value": 5}, blocking=True)
    assert s()["dwell"] == {"enabled": True, "seconds": 5.0}

    room = entity_of(hass, watch["id"], "room_source", "select")
    await hass.services.async_call("select", "select_option", {"entity_id": room, "option": "sensor"}, blocking=True)
    assert s()["room"]["source"] == "sensor"

    # gesture thresholds (disabled by default): for the gesture chosen now
    reg = er.async_get(hass)
    for key in ("gesture_gyro", "gesture_jolt"):
        reg.async_update_entity(entity_of(hass, watch["id"], key, "number"), disabled_by=None)
    await hass.config_entries.async_reload(setup_entry.entry_id)
    await hass.async_block_till_done()
    watches = setup_entry.runtime_data  # reloaded
    gyro = entity_of(hass, watch["id"], "gesture_gyro", "number")
    assert hass.states.get(gyro).state == "600.0"  # flick, uncalibrated: the default
    await hass.services.async_call("number", "set_value", {"entity_id": gyro, "value": 800}, blocking=True)
    jolt = entity_of(hass, watch["id"], "gesture_jolt", "number")
    await hass.services.async_call("number", "set_value", {"entity_id": jolt, "value": 150}, blocking=True)
    assert s()["gesture"]["calibrations"]["flick"] == {"gyro": 800.0, "jolt": 150.0}
