"""Fixtures for the Kestrel component tests."""

import pytest
from pytest_homeassistant.common import MockConfigEntry

from custom_components.kestrel.const import DOMAIN


@pytest.fixture
def hass_config_dir(hass_tmp_config_dir):
    """A fresh configuration folder per test, never one in the repository."""
    return hass_tmp_config_dir


@pytest.fixture
async def setup_entry(hass):
    """Kestrel set up, with the http component running."""
    from homeassistant.setup import async_setup_component

    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "homeassistant", {})
    entry = MockConfigEntry(domain=DOMAIN, title="Kestrel", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry
