# Backlog

Ideas and work deliberately left for later, with what's known so far. Pick from here when planning a release.

## Battery

With Detailed diagnostics on, Point notes the battery level as it opens and closes, and `tools/replay.mjs` turns that into % per hour of pointing. Once there's a week of real numbers, candidates if pointing costs too much:

- **Gyroscope off when it isn't needed**: it's the hungriest motion sensor. Only the wrist flick needs it; stillness can come from the accelerometer (already the fallback on watches without one, `tiltBetween()`). Changes how steady aim feels: test on the watch first.
- **Darker "locked" colour**: on an AMOLED screen, a full bright green screen draws more than a dark one. It's on only while locked, and was chosen to be seen at arm's length.
- **Room checks while pointing**: a 3 s Bluetooth scan every 60 s (only with rooms calibrated on the watch). Could skip while the arm hasn't been lowered since a clear match.

Already done: sensors and the aim loop run only while Point or Paint is open; the screen goes off as usual when the wrist drops; buzzes cut to two per action; diagnostics data isn't even sent unless asked for; syncs and saves send only what changed.

## Pointing and rooms: waiting on detailed diagnostics

Detailed diagnostics now record what's needed to decide these (`docs/design.md` → aim traces):

- **What a week of a real Balance 3 showed (Oct 31).** Pitch barely moves the heading (under 2.5° from 16° below level to 24° above). Rolling the wrist throws it 7–13° (thumb up), and it stays 17–21° off four seconds after the wrist is flat again: the compass's own filter is slow to recover, so an aim that starts with the wrist turned (or right after a twist to dim) is off. Two paints of the same light a week apart, from the same room, both moved 6–7° (277.6→271.7, 128.3→121.3): a shift common to every direction, which one correction would fix for every device (a step or two to the side, the owner said: a light 3–4 m away moves 7–10° for half a metre, so this is likely where they stood, not the compass). Ideas: an offset per visit, learned from each clean trigger and applied to all devices; the aim gate waiting for the roll to have been flat for a moment; gyro fusion (next).
- **Steadier heading: gyro + compass.** The compass updates about 4 times a second and was 7–12° out between visits. The gyro (25 Hz) is smooth and quick but drifts; a complementary filter (gyro for short-term turns, compass for the long-term direction) would smooth and speed up the heading, but can't fix an offset the compass has for minutes. Zepp OS gives apps only the fused compass angle and whether it's calibrated, no raw magnetometer. Traces now carry `yaw` (the integrated gyro turn) next to the compass heading, and the Compass tilt probe records it at the gyro's full rate (its 10 Hz rows were too coarse to follow a wrist roll), with a Turn recording: check how they differ while the arm is still, turns and rolls.
- **Compass or standing place?** The same device read 12° apart from "the same spot". A metre to the side changes the bearing to a light 3 m away by about 18°, so some of that may be where you stood. Missed-aim traces with steps since opening tell the two apart.
- **Keep the room while you haven't walked.** Step count since the last clear room match: no steps, same room, no scan needed (faster, and saves the 3 s scan every minute). Traces now carry steps per room check.
- **Room probabilities instead of a pick.** Weight other rooms' spots by how well each room matched instead of all-or-half. A probability model was right more often in one home's held-out scans (12 of 18 against a few) but also confidently wrong more often; retest after recalibrating with Bermuda's proxies in place.
- **Floors from the barometer.** Relative air pressure tells floors apart within minutes, but weather moves it by several metres' worth over hours: it would need a reference (a pressure sensor in Home Assistant).

## Home Assistant side

- **Which addresses count as home.** Home Assistant's own test for a local address (loopback, private and link-local) is what Kestrel uses, so a phone at home that reaches Home Assistant over a public IPv6 address is refused, and so is one on Tailscale (100.64.0.0/10). For IPv6, comparing with the networks Home Assistant itself is on (`network.async_get_adapters`) would let in exactly the home's own prefix. For Tailscale, the range is also what some internet providers use between customers, so it should be a choice in Configure, off by default. Both loosen the rule that keeps a lost watch or phone from working from outside: decide with the owner.
- **An event entity per watch** for triggers, next to the `kestrel_fired` event: easier to pick in the automation editor, and it shows in the logbook. Last triggered would stay, since its state is the device.
- **"Matches the watch" on the Phone app version sensor.** On an iPhone the phone part usually runs an older build, so `matches_watch: false` is normal and means nothing to act on. Report whether the phone part is too old for the watch instead, or drop the attribute.
- **Translations.** The watch app and the integration are English only. The integration's forms, entities and errors already go through Home Assistant's translations; a few texts are built in code (spot counts and "removed" in Configure's lists, the paint map's titles, the pairing notification, and the messages the watch shows from Home Assistant). The watch app has its texts in the pages: Zepp OS has a translation system (`getText`), and each language needs checking on the round screen.

## More watches

The emulator sweep (docs/development.md → "Checking other watch models"; results in `watch/models.json` and the README table) found every model on Zepp OS 4 or later working. None of this holds up the first release, which lists the Zepp OS 3.x watches as not supported:

- **Zepp OS 3.x watches** (Falcon, Cheetah round, square and Pro, T-Rex Ultra, Active). Their firmware crashes the whole watch when a screen calls one of the app's `async` functions. The fix changes form, not features: the same steps in the same order, so these watches would get the full app, limited only by their hardware (the Active has no gyroscope: no wrist flick, slightly less steady aim).
  1. First try having the build convert `async`/`await` into something the older firmware accepts, so the source stays as it is. Test on the Falcon image (about half an hour).
  2. If that crashes too, rewrite the `async` functions as promise chains (about a dozen files in `watch/page/`; the phone side, `watch/lib/ha-client.js`, runs in the Zepp app and is unaffected).
  3. Rerun the sweep on the six models: other problems may be hiding behind this crash. Update `watch/models.json`, then `python3 tools/models_table.py`.
  4. Some of these watches may have had a Zepp OS 4 update since; if so they may already work.
- **Cheetah 2 Ultra** (Zepp OS 5): Zeus builds no package for the device IDs Zepp's docs give it (9961728, 9961729). The Balance 3's package (round 480, ZPS) also carries IDs no listed model claims (9978112, 9978113, 10486016–10486019, 11092224, 11092225); one may be the Ultra. Needs an emulator image or an owner to confirm.
- **Not yet run in the emulator** (no usable image): Balance Ultra, Cheetah 2 Pro, T-Rex 3 Pro 48 mm. Each shares a package with a model that ran; rerun the sweep when Zepp publishes images.
- **Sensors** marked "not confirmed" in the table: check the manufacturer's specifications.
- **API level 5.0: weighed on January 1, 2027, and left for when something needs it.** Kestrel keeps `minVersion` 3.6 and target 4.0. Asking for 5.0 would drop the Balance (3.7), both Active 2 and the Bip 6 (4.2), which all work today, and any watch whose firmware isn't updated yet, for little:
  - The Balance 3's fifth button (`KEY_MIDDLE`) works without raising `minVersion`: compare with the constant only where it's defined.
  - `LIST_VIEW` allows rows with their own buttons and switches, which no screen needs (lists that scroll have been possible all along, with `SCROLL_LIST`). `LocalTransferFile` needs a new phone side, which an iPhone doesn't take. The storage, encoding and random-number helpers replace things that already work.
  - Kestrel runs the same either way on Zepp's second emulator, which offers API level 5.0 on a generic 480×480 watch (zepp-devkit's `docs/backlog.md`): Home, Point, Paint and More, built for 4.0 and for 5.0. The other screens were not opened there.

## The phone side on an iPhone

- **Zepp's answer**: follow up on the report to Zepp ([zeppos-samples#91](https://github.com/zepp-health/zeppos-samples/issues/91); `docs/development.md` → "The phone side doesn't update on an iPhone"). If nothing comes of it and the phone side has to change, set up the spare DEV app ID described there.
- **The Bluetooth route**: a watch → ESP32 → Home Assistant bridge with no phone (same section). Only worth it if the phone side keeps getting in the way.
- **Store installs**: at the first release, check that updating from the store replaces the phone side (Phone app version after an update).
