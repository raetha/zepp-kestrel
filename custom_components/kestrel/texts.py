"""Texts Kestrel builds itself, from the translations.

Home Assistant translates forms, entities and errors on its own. What's put together in code
(list labels, the paint map, the pairing notification) comes from the `common` part of
translations/<language>.json, in the language Home Assistant is set to. A text a language
doesn't have yet is in English.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.translation import async_get_translations

from .const import DOMAIN

type Text = Callable[..., str]


async def async_texts(hass: HomeAssistant) -> Text:
    """text(key, **placeholders) -> the text under `common` in Home Assistant's language."""
    strings = await async_get_translations(hass, hass.config.language, "common", {DOMAIN})

    def text(key: str, **placeholders: Any) -> str:
        return strings[f"component.{DOMAIN}.common.{key}"].format(**placeholders)

    return text


async def async_option_text(hass: HomeAssistant, selector: str, option: str) -> str:
    """The name a selector's option has in the forms."""
    strings = await async_get_translations(hass, hass.config.language, "selector", {DOMAIN})
    return strings[f"component.{DOMAIN}.selector.{selector}.options.{option}"]
