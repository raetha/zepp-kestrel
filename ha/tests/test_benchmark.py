"""How long the integration keeps Home Assistant's event loop busy in a large home: 4000 entities
(2000 of them offered), 30 areas, 100 painted devices, 12 calibrated rooms and a full probe store.

Skipped unless asked for:
  cd ha && KESTREL_BENCHMARK=1 ../.venv/bin/pytest -s tests/test_benchmark.py
Each review records the figures in docs/audits.md.
"""

import asyncio
import os
import time

import pytest
from homeassistant.helpers import area_registry as ar, entity_registry as er

from custom_components.kestrel.const import DOMAIN, TOKEN_HEADER
from custom_components.kestrel.diagnostics import async_get_config_entry_diagnostics
from custom_components.kestrel.targets import list_targets
from custom_components.kestrel.watches import Watches

from .common import pair

pytestmark = pytest.mark.skipif(not os.environ.get("KESTREL_BENCHMARK"), reason="set KESTREL_BENCHMARK=1 to run")

SPOT = {"heading": 1.5, "headingSpread": 4.2, "pitch": 3.1, "pitchSpread": 2.2, "n": 60, "at": 1790000000000, "room": "r1"}
TRACE = {
    "test": "point",
    "trace": [[i, 1.5, 2.5, 3.5, 1, "locked", "light.thing_4", 0.9, 3.1, 12, 1, 2.2] for i in range(60)],
    "rooms": [{"scan": [{"mac": f"AA:BB:CC:DD:EE:{j:02X}", "rssi": -60} for j in range(30)]}] * 3,
}


def _timed(name, run, rounds=5):
    took = []
    for _ in range(rounds):
        start = time.perf_counter()
        run()
        took.append(time.perf_counter() - start)
    print(f"{name}: {sorted(took)[rounds // 2] * 1000:.1f} ms")


async def test_large_home(hass, setup_entry, hass_client_no_auth):
    areas = [ar.async_get(hass).async_create(f"Area {i}") for i in range(30)]
    registry = er.async_get(hass)
    for i in range(4000):
        domain = ("light", "switch", "sensor", "sensor")[i % 4]
        entry = registry.async_get_or_create(domain, "test", str(i), suggested_object_id=f"thing_{i}")
        registry.async_update_entity(entry.entity_id, area_id=areas[i % 30].id)
        hass.states.async_set(entry.entity_id, "on", {"friendly_name": f"Some thing number {i}"})
    watches = setup_entry.runtime_data
    watch, token = await pair(hass, setup_entry)
    await watches.async_save_paints(watch["id"], {f"light.thing_{i * 4}": [SPOT] * 8 for i in range(100)})
    fingerprints = {f"AA:BB:CC:DD:00:{j:02X}": [-60, 1] for j in range(60)}
    await watches.async_save_rooms(watch["id"], {f"r{i}": {"name": f"Room {i}", "fingerprint": fingerprints} for i in range(12)})
    await hass.async_block_till_done()
    print()

    _timed("device list", lambda: list_targets(hass, limit=None))
    client = await hass_client_no_auth()
    headers = {TOKEN_HEADER: token}
    full = await (await client.get("/api/kestrel/sync", headers=headers)).json()
    have = ",".join([f"targets:{full['targets_hash']}", *(f"{s}:{full[f'{s}_rev']}" for s in ("paints", "rooms", "settings"))])
    for name, query in (("everything", ""), ("nothing changed", f"?have={have}")):
        start = time.perf_counter()
        body = await (await client.get(f"/api/kestrel/sync{query}", headers=headers)).read()
        print(f"sync, {name}: {(time.perf_counter() - start) * 1000:.1f} ms, {len(body)} bytes")

    picture = next(e for e in hass.data["entity_components"]["image"].entities if e.platform.platform_name == DOMAIN)
    _timed("status update, every entity", lambda: watches.note_status(watch["id"], address=str(time.perf_counter())))
    start = time.perf_counter()
    svg = await picture.async_image()
    print(f"paint map: {(time.perf_counter() - start) * 1000:.1f} ms, {len(svg)} bytes")

    start = time.perf_counter()
    for _ in range(500):
        watches.add_probe(watch, TRACE)
    print(f"500 probe results: {(time.perf_counter() - start) * 1000:.0f} ms ({len(watches.probes)} fit the store)")
    kept, restarted = list(watches.probes), Watches(hass, "x")
    _timed("loading a full probe store", lambda: [restarted._keep_probe(p) for p in kept], rounds=1)

    longest, stop = 0.0, False

    async def watch_the_loop():
        nonlocal longest
        while not stop:
            start = time.perf_counter()
            await asyncio.sleep(0.001)
            longest = max(longest, time.perf_counter() - start)

    watcher = hass.async_create_task(watch_the_loop())
    start = time.perf_counter()
    await async_get_config_entry_diagnostics(hass, setup_entry)
    took, stop = time.perf_counter() - start, True
    await watcher
    print(f"diagnostics: {took * 1000:.0f} ms, the loop held for {longest * 1000:.0f} ms at most")
