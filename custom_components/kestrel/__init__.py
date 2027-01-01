"""Kestrel: point an Amazfit / Zepp OS watch at a device and trigger it.

Placeholder until the first release; test builds carry the integration.
"""

from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

DOMAIN = "kestrel"

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Nothing to set up yet."""
    return True
