"""Which public IPv6 addresses are in the home.

With IPv6, a phone on the home Wi-Fi usually has a public address, so the test for a
private address (http.py) isn't enough. What tells the home apart is the network the
address is in: one Home Assistant itself is on.

The provider can change the home's networks at any time, so they're read again when
they're needed and older than REREAD_AFTER. An old one then stops counting too: it may be
someone else's by now. Read with ifaddr, which Home Assistant's network integration (a
dependency in manifest.json) brings: its own list is read at startup, and the call to
renew it isn't in Home Assistant 2026.8, the oldest version Kestrel supports.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from ipaddress import IPv6Address, IPv6Network
import logging
import time

import ifaddr

_LOGGER = logging.getLogger(__name__)

REREAD_AFTER = 60  # seconds
# A home network segment is a /64. Anything wider isn't one: a 6to4 tunnel's 2002::/16 holds
# the whole internet's 6to4 addresses.
WIDEST_PREFIX = 64


def _own_networks() -> list[IPv6Network]:
    """The IPv6 networks Home Assistant's network interfaces are on."""
    try:
        return [
            IPv6Network((ip.ip[0], ip.network_prefix), strict=False)
            for adapter in ifaddr.get_adapters()
            for ip in adapter.ips
            if ip.is_IPv6 and ip.network_prefix >= WIDEST_PREFIX
        ]
    except (OSError, ValueError) as err:
        _LOGGER.warning("Could not read Home Assistant's IPv6 networks: %s", err)
        return []


@dataclass
class HomeNetworks:
    """The IPv6 networks Home Assistant is on, as last read."""

    networks: list[IPv6Network] = field(default_factory=list)
    read_at: float | None = None

    def has(self, address: IPv6Address, now: float | None = None) -> bool:
        """Whether an address is in a network Home Assistant is on."""
        now = time.monotonic() if now is None else now
        if self.read_at is None or now - self.read_at >= REREAD_AFTER:
            self.networks = _own_networks()
            self.read_at = now
        return any(address in network for network in self.networks)
