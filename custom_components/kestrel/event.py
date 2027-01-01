"""An event for each paired watch: it triggered, dimmed or changed the volume of something."""

from __future__ import annotations

from typing import Any

from homeassistant.components.event import EventEntity, EventEntityDescription
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import signal_watch_fired
from .entity import KestrelEntity, add_per_watch
from .targets import ACTIONS
from .watches import Watches

PARALLEL_UPDATES = 0

TRIGGER = EventEntityDescription(key="trigger", translation_key="trigger", event_types=list(ACTIONS))


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry[Watches], async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    add_per_watch(hass, entry, async_add_entities, lambda watches, wid: [WatchEvent(watches, wid, TRIGGER)])


class WatchEvent(KestrelEntity, EventEntity):
    """The same moments as the kestrel_fired event: the action is the event type, and the
    attributes have that event's names."""

    entity_description: EventEntityDescription

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            async_dispatcher_connect(self.hass, signal_watch_fired(self.watch_id), self._async_fired)
        )

    @callback
    def _async_fired(self, action: str, attributes: dict[str, Any], context: Context) -> None:
        self._trigger_event(action, attributes)
        self.async_set_context(context)  # the device's own change has it too
        self.async_write_ha_state()
