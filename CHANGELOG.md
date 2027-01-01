# Changelog

All notable changes to Kestrel: the watch app and its Home Assistant integration, which are released together under one version. Entries are grouped by the part they change, **Watch app** or **Home Assistant integration**; a change to both says so. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

The first release of Kestrel. Point your Amazfit watch at a light, a lock or a speaker and trigger it, through Home Assistant. It has two parts, installed together: the watch app and the Kestrel integration for Home Assistant (2026.8 or later). To start, install both, pair the watch with the code Home Assistant shows, paint a device by sweeping your arm across it, then point at it.

### Added

**Watch app**

- **Paint and point:** paint each device once from where you use it, then hold your arm out at it. The screen turns green when Kestrel has locked on. Scenes, scripts and buttons can be painted on any spot you like.
- **Trigger your way:** the select button (the upper one on watches with two), a tap, a wrist flick, a finger snap or finger tap (calibrated to you), or just by holding the aim. Locks always ask for a confirming tap, and "Not it?" fixes a wrong pick.
- **Dimming and volume:** roll your wrist to dim a light or change a media player's volume.
- **Rooms:** Kestrel tells which room you're in from nearby Bluetooth devices, or from a room sensor in Home Assistant, so it doesn't pick the lamp next door.
- **Gets better with use:** clear triggers you didn't correct slowly refine where each device is.
- **Watches:** Amazfit watches on Zepp OS 4 or later with a compass, round or square. The [README](https://github.com/raetha/zepp-kestrel#supported-devices) lists the models. Watches on Zepp OS 3.x aren't supported.

- **Ready for your language:** Kestrel, the watch app and the integration, is in English, and [anyone can add another language](https://github.com/raetha/zepp-kestrel/blob/main/docs/translating.md).

**Home Assistant integration**

- **Works on your home network only,** over IPv4 or IPv6, never through Home Assistant Cloud. Each watch gets its own key, limited to Kestrel, and can only trigger the devices you offer it.
- **What watches can use:** lights, switches, fans, media players, locks, covers, climate, scenes, scripts, buttons and input buttons and booleans. Offer all of them, or choose devices under Configure.
- **Each watch is a device** with sensors, settings and a paint map. For your automations, its Trigger event entity and the `kestrel_fired` event say what was triggered, how and from which room.
- **Your setup is kept in Home Assistant:** paints, rooms and settings survive a watch reset, and a new watch can take them over.
- **Diagnostics you can share:** downloads leave out keys and addresses. Detailed diagnostics, off by default, record how pointing went for a week to help tune it.
