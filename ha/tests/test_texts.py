"""Texts Kestrel builds in code follow Home Assistant's language (texts.py)."""

import json
import shutil

import pytest
from homeassistant import loader
from homeassistant.components import persistent_notification

from custom_components.kestrel.const import DOMAIN
from custom_components.kestrel.texts import async_option_text, async_texts

from .common import pair


@pytest.fixture
async def german(hass, setup_entry, tmp_path):
    """Kestrel with a made-up, partly translated German file."""
    integration = await loader.async_get_integration(hass, DOMAIN)
    folder = tmp_path / DOMAIN
    shutil.copytree(integration.file_path / "translations", folder / "translations")
    (folder / "translations" / "de.json").write_text(
        json.dumps(
            {
                "common": {
                    "pairing_message": "Code für **{watch}**: **{code}** ({minutes} min)",
                    "paint_label": "{device} ({spots} Stellen)",
                },
                "selector": {"gesture_kind": {"options": {"flick": "Handgelenk"}}},
            }
        ),
        encoding="utf-8",
    )
    original = integration.file_path
    integration.file_path = folder
    hass.config.language = "de"
    yield setup_entry
    integration.file_path = original


async def test_english_by_default(hass, setup_entry):
    text = await async_texts(hass)
    assert text("paint_label", device="Lamp", spots=2) == "Lamp (spots: 2)"
    assert await async_option_text(hass, "gesture_kind", "snap") == "Finger snap"


async def test_texts_follow_home_assistants_language(hass, german, hass_client_no_auth):
    text = await async_texts(hass)
    assert text("paint_label", device="Lampe", spots=2) == "Lampe (2 Stellen)"
    assert text("paint_map_any_room") == "Any room"  # not translated yet: in English
    assert await async_option_text(hass, "gesture_kind", "flick") == "Handgelenk"

    client = await hass_client_no_auth()
    await client.post("/api/kestrel/pair", json={"watch_name": "Balance 3"})
    shown = persistent_notification._async_get_or_create_notifications(hass)  # noqa: SLF001
    assert [n["title"] for n in shown.values()] == ["Kestrel pairing code"]
    assert next(iter(shown.values()))["message"].startswith("Code für **Balance 3**")


async def test_configures_lists_are_translated(hass, german):
    watch, _ = await pair(hass, german)
    await german.runtime_data.async_save_paints(watch["id"], {"light.lamp": [{"heading": 10, "pitch": 1}]})
    flow = await hass.config_entries.options.async_init(german.entry_id)
    flow = await hass.config_entries.options.async_configure(flow["flow_id"], {"next_step_id": "watch"})
    flow = await hass.config_entries.options.async_configure(flow["flow_id"], {"next_step_id": "paints"})
    options = flow["data_schema"].schema["device"].config["options"]
    assert [o["label"] for o in options] == ["light.lamp (1 Stellen)"]
