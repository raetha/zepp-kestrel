# Audits

Quality scale, performance and security reviews of every part of Kestrel: the watch app (`watch/page`, `watch/lib`), the phone side service (`watch/lib/side.js`, `watch/lib/ha-client.js`), the settings page (`watch/setting`), the Home Assistant integration (`custom_components/kestrel`) and CI. Repeat before each release, and whenever asked for a full review; record what changed below.

## Checklist for a full review

The steps are the `repo-review` skill's; this list adds what's particular to Kestrel.

1. **Open pull requests and outdated versions.** For each pull request: its diff, its CI run (`gh api repos/raetha/zepp-kestrel/commits/<sha>/check-runs`), and for an action pinned to a branch (hassfest), what changed since. Then what Dependabot doesn't track: `npm outdated`, the Zeus CLI (`build.yml`, `emulator.yml`, `CLAUDE.md`, `docs/development.md`), zepp-devkit, Python versions. ZML and Zeus go together: a new ZML may not build on an old Zeus, and either can grow the package (compare sizes) and changes how the watch talks to a phone part that, on an iPhone, stays at its first build.
2. **Security alerts.** Dependabot's can be read in some sessions (`gh api "repos/raetha/zepp-kestrel/dependabot/alerts?state=open"`); code scanning and secret scanning can't (403), so ask the owner for their titles and run CodeQL here (the `codeql-bundle` release of github/codeql-action; `codeql database create --build-mode=none` over `git archive HEAD`; the `<language>-security-and-quality` suites for actions, javascript and python). Also `npm audit`, `pip-audit -r tools/requirements.txt`, and `ha/requirements_test.txt` (test-only).
3. **Tests:** `npm test`; `cd ha && ../.venv/bin/pytest -q --cov=custom_components.kestrel` (≥95%); `mypy --config-file ha/mypy.ini custom_components/kestrel`; `ruff check --select F,B,UP custom_components ha/tests tools`. CI's runs on `dev` since the last review, scheduled ones included. The tests on the minimum Home Assistant in `hacs.json` as well as the newest.
4. **The app on the emulator:** the Emulator check workflow (`docs/development.md` → "The emulator on GitHub"): look at every screen, with the full house's long names; no errors in the firmware's log. If screens changed, redo the store's and README's pictures (`docs/store.md`).
5. **Performance**, against the figures in the last review:
   - Home Assistant's side: `cd ha && KESTREL_BENCHMARK=1 ../.venv/bin/pytest -q -s tests/test_benchmark.py` (a large home: 1000 devices, full paints and probe store).
   - Watch: package sizes (in the CI run's summary), bytes per sync, what runs per aim tick, and battery per hour of pointing from real diagnostics (`tools/replay.mjs`).
6. **Quality scale:** every rule in `quality_scale.yaml` still true of the code, and Home Assistant's own changes since (the [contributors' blog](https://contributors.home-assistant.io/blog/)).
7. **Security of the design:** home network only (`_from_home` on every endpoint), only offered devices fire, every watch-sent value cleaned (`watchdata.py`), the relay's limits (`relayable()`), diagnostics safe to post publicly (tokens, addresses, hardware ids redacted; Bluetooth addresses pseudonymised), nothing secret in logs (CI masks the Zepp login; never print the Zepp app's log, which holds the pairing token).
8. **Upstream:** Home Assistant's releases, [zeppos-docs](https://github.com/zepp-health/zeppos-docs), ZML, and the report on the phone part ([zeppos-samples#91](https://github.com/zepp-health/zeppos-samples/issues/91)).
9. **Workflows and `repo-workflow`:** `ha/tests/test_workflows.py` checks permissions, pins, scripts, credentials and the gate; compare the rest with the current skill.
10. **Leftovers and docs:** finished experiments, compatibility with builds nobody runs any more (none before the first release), unused code (CodeQL's "unused" findings), stale comments and docs (`CLAUDE.md`, `docs/`, README, `PRIVACY.md`, the store listing).
11. **Record it:** a dated section below naming every step with its outcome, and changelog lines for anything users notice.

## 2027-01-01: IPv6 addresses at home

| Severity | Finding | Outcome |
| --- | --- | --- |
| Info | A phone at home that reached Home Assistant over IPv6 was refused, since its address there is usually public. Kestrel now accepts an IPv6 address in a network one of Home Assistant's interfaces is on (`home.py`). This widens who can reach the endpoints to devices on the same segment, which IPv4 already let in. | Fine: only networks of /64 or smaller count (a 6to4 tunnel's /16 would hold addresses from all over the internet), they're read again after a minute so a network the provider took back stops counting, a failed read refuses, public IPv4 stays refused, and Home Assistant Cloud is refused first. Tested. |

## 2027-01-01: `repo-workflow`, with `main` as the default branch

The repository, its GitHub settings and every rule in the skill's current version, compared after the switch; ha-dockhand, zepp-watch-faces and HoardStuff for the settings. Not a full review.

- **The same as the others:** the `main` ruleset (active, on the default branch: squash only, `CI passed`, CodeQL, code quality), `dev`'s protection (force pushes allowed, deletion not), squash merging with branches deleted, private vulnerability reporting, secret scanning with push protection, Dependabot's security updates, CodeQL's default setup. Not readable from a session: whether Actions' own settings and the Pages environment are right, but a renewal started from `main` built `dev`, uploaded the preview and deployed the page.
- **Fixed:** sync-dev resets `dev` with a lease, so work pushed meanwhile stops it instead of being lost; CI runs `npm audit`; the settings list names the Security page.
- **`main` has more than HoardStuff's**, until the first release: what the Marketplace needs, `renew.yml` with a small `build.yml` (the preview code expires, and GitHub runs schedules from the default branch), and an empty `watch/app.js`, without which the JavaScript half of code scanning fails there.
- **Open:** GitHub took JavaScript out of the code scan before that file was merged, so `dev`'s watch app isn't scanned on GitHub until it's ticked again. Run CodeQL by hand until then.
- **Kept, from the owner's decision of 2026-12-31:** a manual run refreshes only the watch app, and publishes the integration only when it changed.

## 2027-01-01: ZML 0.0.50

Not a review: the update the one below held, taken before the first release at the owner's wish, with Zeus CLI 1.10.3 (which it needs) and zepp-devkit 0.3.0.

- **What it changes for Kestrel**, read in its code, since it has no release notes. The messages between watch and phone have the same form. New: losing Bluetooth fails waiting requests at once (before, they hung until Kestrel's own timeout); so do requests still waiting when the phone part restarts; a closed page's requests end with it; messages in parts are checked.
- **What it doesn't:** the iPhone Zepp app still keeps the first phone part it installed. That's decided before ZML runs, so a phone gets the new ZML only when the Zepp app is reinstalled.
- **Checked:** the new watch half against the phone halves of 0.0.43 and 0.0.50 (`watch/test/zml.test.mjs`: answers, the largest messages, a phone that doesn't answer, restarts, lost Bluetooth); every screen on the emulator's Balance 2, and the sweep on the other models. Packages are about 29% bigger (near 250 kB per screen), most of it ZML.

## 2026-12-31: full review

Everything in the repository on `dev` at 1a6d595, against the whole `repo-review` checklist. Released: nothing yet (`DRAFT` stays).

1. **Pull requests and versions: done, one update held.** Everything is current except ZML (0.0.43, newest 0.0.50) and the Zeus CLI (1.9.3, newest 1.10.3), held for the reasons and figures in `docs/backlog.md` → "Zepp's libraries and tools"; pull request 18 (ZML) stays open for that decision. Hassfest's pin moved to the current commit (the only change there is another action). zepp-devkit stays at its newest release, 0.2.0.
2. **Security: fixed.** CodeQL 2.27.7 (security-and-quality; actions, javascript, python): nothing in security; unused imports and variables in tests removed; the settings page's `Text(...)` calls still look like the DOM's. `npm audit`: none. `pip-audit`: pillow 13.0.0 (CVE-2026-137940, Dependabot alert 42) has no fixed release, is used only to draw store images and QR codes, and the affected ImageMath isn't used; the Home Assistant test package pins an affected orjson (test-only). Requests whose body isn't a JSON object are refused instead of failing with an error 500. Third-party licences are now listed (`THIRD-PARTY-NOTICES.md`). Code scanning alert titles on GitHub couldn't be read.
3. **Correctness: fixed**, each with a test where one can reach it (the fixes inside watch pages, for closed pages, pairing errors and calibration, only ran on the emulator):
   - A removed watch's setup, kept 30 days, was left out of the file by the next status save, so it was gone after a restart.
   - A device slower than the phone's 2.5 s made the watch show a failure although the command ran, and the phone's retry was answered as done without knowing. Slow commands are answered as sent and carry on; a retry gets the command's real result.
   - On the watch, a setting, paint or room changed again while its save was on the way was overwritten or stayed unsent. Learned spots counted as painted and could push painted ones out. Answers arriving after a page closed could draw on the next page. Any pairing error read "Wrong code". Closing a calibration left its sensors running.
   - Home Assistant 2026.1, the minimum `hacs.json` named, can't pair a watch; neither can 2026.7. It's 2026.8 now (the whole suite passes on 2026.8.1 and 2026.12.4).
   - CI on `dev`: the scheduled runs of Dec 21 and 26 failed in the Home Assistant tests (a Bluetooth library moved), so the preview QR code lapsed until Dec 31. The guides now say to check CI after each push and to look at the scheduled runs.
4. **Tests and tooling: fixed.** Shared helpers in `ha/tests/common.py`; tests for the workflows' rules and for `quality_scale.yaml` being valid YAML (it wasn't, and the checker didn't notice); the emulator check on GitHub.
5. **Performance: measured, one fix.** A large home (1000 devices, full paints, 500 probe results), on a cloud computer with a test Home Assistant:

   | What | Time | Size |
   | --- | --- | --- |
   | Device list | 3.5 ms | |
   | Full sync | 9.9 ms | 207.8 kB |
   | Sync with nothing changed | 7.2 ms | 126 bytes, plus about 207 of headers |
   | Status update | 1.9 ms | |
   | Paint map | 4.2 ms | 131 kB |
   | 500 probe results | 58 ms | |
   | Loading a full probe store | 26 ms | |
   | Diagnostics download | 329 ms, on the event loop | |

   The diagnostics work now runs off the event loop. Watch packages are about 196 kB per screen. Battery per hour of pointing needs diagnostics from the real watch.
6. **Quality scale: done.** All 54 rules still done or exempt (Platinum). No deprecated Home Assistant API is used, through the December posts on the contributors' blog. The manifest gained `categories` and `connectivity`. No file access on the event loop. Entity model: one point to decide (`matches_watch`, in the backlog).
7. **Upstream: done.** Home Assistant 2026.12 (current) and its announced changes; Zepp's documentation (API 5.0 adds a list view and storage helpers, not needed); the report to Zepp about the phone part has no answer yet.
8. **Translations: English only, needs a decision.** What a translation would take is in the backlog.
9. **Documentation: fixed.** README (one badge row, Marketplace steps, minimum Home Assistant, which VPNs work, the phone part's build, the settings page, logging), `PRIVACY.md`, the store listing's licences, `docs/`, `CLAUDE.md`, and the changelog's first section as a first-release announcement. `CONTRIBUTING.md` is new.
10. **Leftovers: removed.** Unused code (`Dedupe`, a "saved on the phone only" message, imports), history in comments, layout notes for folders that are gone.
11. **Design: fine as is.** `page/point.js` (780 lines) is the largest file, but its parts share one state machine; the maths is already in `watch/lib/`. Ideas are in the backlog.
12. **As users run it: fixed.** Every screen on the emulator (Balance 2 image) with a normal home, with 1000 devices, 24 rooms and long names, and without a phone, and the Bip 6's square 390×450 screen: no errors in the firmware's log. With long names, devices whose names start alike were all cut to the same text, and Home Assistant's name and address could run onto the first button; names are now cut in the middle, and both lines are kept short. The README's and store's pictures still show the app as it is. *Accessibility:* no checker exists for Zepp OS. By hand: text contrast is at least 3.7:1 (white on the orange button, large text) and mostly far above, every state on Point is told in words as well as colour, painted devices are marked with a dot, and the main actions work from the select button. Zepp OS has no screen reader to try. The settings page (in the Zepp app) and the real watch can only be checked by the owner.
13. **`repo-workflow`: fixed.** Brought in line: badges, CONTRIBUTING, Markdown on one line per paragraph, workflow test, sync-dev after a dated release branch, test builds deleted at a release, the newer rules in `CLAUDE.md`. Test builds were numbered by workflow run and came with every push; the owner agreed the same day to publish them only when something changed, provided the watch app's never expires with none to replace it, and the integration's never comes out unchanged (`docs/development.md` → "Test builds"). `dev` stays the default branch until the first release. Settings read through the API are as the skill asks.
14. **Before a release:** not a release review.

## 2026-11-01: review after the test-install experiments

- **GitHub security alerts.** The repository's alerts aren't readable from a session, so CodeQL 2.23.3 ran locally over the tracked files (actions, javascript, python; security-and-quality suites). Fixed: an "incomplete URL substring sanitization" pair in a test (`m1.test.mjs`, now an exact comparison) and an unused import. Left: the emulator tool sends a local file to the local emulator (now `zepp-devkit emu`, by design), and the settings page's `Text(...)` calls look like the DOM's `Text` to CodeQL. `npm audit`: no vulnerabilities; `pip-audit` on `tools/requirements.txt`: none. The HA test harness pins an older Pillow and uv inside Home Assistant core (test-only, never shipped).
- **Leftovers removed:** the watch's fallback to asking an old phone side by name (every phone side since build 79 relays), Home Assistant's "older (not reported)" phone version and the `s=` sync parameter, the bridge-install experiment (its first run published the Zepp app's log, with the pairing token, in a public Actions log; the logs were deleted and re-pairing replaces the token), and our own `.zpk` QR codes on the test page whenever a Zepp preview exists.
- **Relay:** the phone side's logic moved to `watch/lib/side.js` and is now tested in Node (`watch/test/side.test.mjs`): status and build, relaying with the token and `X-Kestrel-Side`, refusing other paths, methods and bodies over 100 kB (both sides check: `relayable()`), unpairing on 401, the settings page's copies, and storage that fails never failing a request.
- **Tokens:** a watch not heard from in 30 days gets a Repairs notice whose fix removes it and its token (`repairs.py`; `repair-issues` is now done).
- **Workflows:** top-level `contents: read`, write only where a job needs it, every action pinned to a commit, no `${{ }}` expansions inside `run:` scripts.
- **Dependabot pull requests** (reviewed the next morning; missed in the first pass):
  #2 `actions/setup-python` 7.0.0 → 7.1.0 (pin matches the v7.1.0 tag), #3 hassfest
  pinned to a newer `home-assistant/actions` master commit (the only change there is in `helpers/version-push`, which we don't use), #4 `pytest-homeassistant-custom-component` 0.13.373 → 0.13.375 (test harness). CI green on each; all three merged into `dev`.

## 2026-10-31: the phone side became a relay

The watch now builds its Home Assistant requests (`watch/lib/ha-api.js`) and the phone side relays them (`METHOD.RELAY` in `watch/lib/side.js`). Checked: the relay only sends to the paired Home Assistant's home-network addresses (unchanged `component()`), only paths under `/api/kestrel/` with GET or POST, and refuses `..`, encoded dots, slashes and backslashes, whitespace and `#` (`relayable()`, tested), so a watch can't use the phone's token, or the phone, to reach Home Assistant's own API or anything else. Every Home Assistant endpoint still checks the token, the home network and each value as before; repeated fires are still dropped (by `seq`, in Home Assistant). The `X-Kestrel-Side` header is a build string, cut to 40 characters.

## 2026-10-24

### Quality scale

All 54 rules (developers.home-assistant.io → Integration quality scale → Rules) checked against the code; the result is in `custom_components/kestrel/quality_scale.yaml`. Every rule is done or exempt with a reason; none is left to do.

Done in this audit:

- Documentation (README → "The Home Assistant integration"): use cases, supported devices and functions, events (triggers), automation examples, how data updates, known limitations, troubleshooting, removal.
- `action-exceptions`, `exception-translations`: entity actions on a watch that was unpaired raise a translated `HomeAssistantError`.
- `entity-device-class`: the instant-toggle delay is a duration.
- `entity-disabled-by-default`: the gesture threshold numbers.
- `strict-typing`: `mypy --strict` passes (`ha/mypy.ini`) and runs in CI. Home Assistant 2026.10 types forms with probatio (voluptuous is aliased to it); config flow schemas go through one loosely typed helper so 2026.1+ keeps working.
- Every setting the watch syncs has an entity or (for lists of entities) a Configure field.

Exempt, with reasons in the file: service actions (none of its own), polling and `log-when-unavailable` (watches push), discovery (watches find Home Assistant), reauthentication and reconfiguration (nothing to re-enter), async dependency and web session (no library, no client).

### Performance

| Where | Finding | Outcome |
| --- | --- | --- |
| Watch storage | Every `get()` read the file from flash: a sync read the sync state a dozen times, and the device list (up to about 60 kB with 1000 entities) was re-read for every count shown. | Fixed: `page/kv.js` keeps each file's text in memory per page (pages don't overlap) and skips writes that change nothing. Checked on the emulator: data written on Home still reaches Rooms. |
| Watch trail | Each button press wrote the trail file three times (press, release, click). | Fixed: clicks only. |
| Watch, Point | Room check: a 3 s Bluetooth scan every 45 s while pointing. | Every 60 s. Only when rooms are calibrated on the watch (not with a Home Assistant room sensor). |
| Watch, Point | Aim loop at 10 Hz, sensors at 25 Hz: scoring is a few Gaussians per painted spot; widgets change only when the state does; the screen-on renewal is throttled to every 5 s; dwell and gesture detection are constant time. | Fine as is. |
| Watch ↔ phone | Sync sends only what changed (revisions and a device-list hash, about 60 bytes); the full device list moves only when it changes. | Fine as is. |
| Phone | Requests try the last address that worked first; an address Home Assistant refuses as not home is skipped. | Fine as is. |
| HA, triggering | Checking that a target is offered rebuilt the whole device list on every trigger. | Fixed: `is_offered()` checks the one entity and the labelled entries. A test compares it with the list in every label situation. |
| HA, probes | Kept probe results are rewritten to disk as one file; 500 large traces could make it several MB. | Fixed: also capped at 2 million characters together (oldest dropped). |
| HA, status | "Last seen" moves at most once a minute; status saves are delayed 30 s. | Fine as is. |

### Security

| Severity | Finding | Outcome |
| --- | --- | --- |
| High | Pairing worked from anywhere, including through Home Assistant Cloud. A stranger could keep starting pairings and guess codes (6 digits, 5 tries per pairing, 10 pairings per 10 minutes per address); a hit gives a watch token, which can trigger devices, locks included. | Fixed: pairing (start and confirm) only from the home network: not through Home Assistant Cloud, and only from private or loopback addresses. At most 5 pairings wait at once. |
| Medium | A watch token could trigger any supported entity that exists, including ones left out of the list, hidden or disabled ones, and devices' configuration entities. | Fixed: only what the watch is offered. |
| Low | The watch name (sent before pairing) went into the pairing notification as markdown, so it could carry links. | Fixed: letters, digits, spaces and `-_.'()` only, 40 characters. |
| Low | Probe results had no size limit: a paired watch could fill the probe store. | Fixed: 100 kB per result, 2 million characters kept in all. |
| Info | Watch tokens: 32 random bytes, stored only as SHA-256 hashes, compared in constant time; only valid on Kestrel's own endpoints; deleting the watch's device revokes it. | Fine. |
| Info | Every watch request is checked (paints, rooms and settings are cleaned field by field and capped). | Fine. |
| Info | `/api/kestrel/info` is unauthenticated (the phone needs it to find Home Assistant) and returns the location name and integration version. | Accepted. |
| Info | Behind a reverse proxy without `trusted_proxies`, every request looks local, so the home-network check can't tell. | Documented here; set up `trusted_proxies` for your proxy. |
| Info | On the phone, the watch token sits in the Zepp app's settings storage, like any Zepp app's settings. The settings page never shows a saved token. | Accepted (the platform offers nothing safer). |
| Info | Typed local addresses use plain HTTP on the home network, so the token crosses the LAN unencrypted. | Accepted for local use. |
| Info | Diagnostics contain Bluetooth MAC addresses of nearby devices (room calibration), the watch's address and person entity ids, but no tokens. | Accepted: needed to debug; diagnostics are only downloaded by the owner. |
| Info | The watch holds no secrets: the token lives on the phone. | Fine. |
| Info | CI: least-privilege `permissions`, actions pinned to commits (Dependabot proposes updates), no stored secrets (the Zepp preview tokens are gone), builds published over HTTPS. | Fine. |

## 2026-10-24, later: home network only

| Severity | Finding | Outcome |
| --- | --- | --- |
| High | A watch token worked from anywhere through Home Assistant Cloud: a lost phone or a copied token could switch things (locks included, with a confirm) from outside. | Fixed: every Kestrel endpoint (not just pairing) refuses requests through Home Assistant Cloud or from a public address. Pairing hands out only the home-network URL; the phone skips addresses Home Assistant refuses. Away mode, which existed for this, is gone. Use a VPN (WireGuard, Tailscale) to use Kestrel from outside. |
| Info | Direct mode (store installs without the integration: a URL and a long-lived token in the Zepp app) talked to Home Assistant's own API, so Kestrel couldn't hold it to the home network. | Fixed: direct mode removed; the integration is required, and the phone never holds a long-lived token. |
| Info | Which devices watches can use is now an explicit choice in Configure (devices and entities) rather than a label anyone with the label registry could change; `is_offered()` and `list_targets()` share one rule (`Offered`), tested against each other. | Fine. |

## 2026-10-24, full review before a week of testing

Everything changed since the audits above: colour screens, calibration dots, fewer buzzes, direct mode removed, close-device scoring, crowding and room hints, Open on Point, twist volume, virtual spots, the paint map, learning from use, square watches, per-watch packages and the emulator sweep.

### Quality scale

Still all 54 rules done or exempt. New entities (Open on Point, Learn from use, Volume limit, Volume change per twist, Paint map) have translations, icons and entity categories (configuration; the paint map is diagnostic); 70 component tests, 99% coverage, `mypy --strict` clean.

### Security

| Severity | Finding | Outcome |
| --- | --- | --- |
| Medium | A watch could send any action name; anything other than `dim` on a light was carried out as a toggle (a `dim` on a switch toggled it, and so would a made-up action). | Fixed: toggle anything offered, dim only lights, volume only media players; anything else is refused (400). Tested. |
| Info | Twist volume: Home Assistant, not the watch, enforces the limits (per twist, the ceiling, one twist a second per watch), so a modified watch app can't get round them. | Fine. |
| Info | The paint map is an SVG built from entity, area and room names: every name is escaped, and it holds no scripts or links. | Fine. |
| Info | Paints sent by a watch keep only known spot fields (numbers, room, kind); learned spots count towards the 12-spot cap per device. | Fine. |
| Info | Per-watch packages and the test page's watch list are static files built by CI from this repo; no secrets involved. | Fine. |

### Performance

| Where | Finding | Outcome |
| --- | --- | --- |
| Watch, Point | Learning: one vote per trigger after 5.5 s, a few dozen operations; room learning at most every 10 minutes per room. Scoring adds a division per device per tick. | Fine as is. |
| Watch, Point | A pending vote was cancelled when another device was triggered within 5.5 s. | Fixed: one pending vote per device. |
| Watch, aim without a gyroscope | Readings arriving in a burst made the tilt rate look huge, so the arm never counted as still. | Fixed: readings are treated as at least 20 ms apart. |
| Watch, Point | Compass calibration lost again within a second of being regained left the dots green and stopped counting. | Fixed: they start counting again. |
| HA, paint map | The picture's hash is recomputed on each update from the watch (a JSON dump of its paints, under 100 kB); the SVG is drawn only when asked for. | Fine as is. |

## 2026-10-25: diagnostics and privacy

| Severity | Finding | Outcome |
| --- | --- | --- |
| Medium | Diagnostics downloads (meant for public issues) held the Bluetooth addresses of every device the watch heard when calibrating rooms, neighbours' included, and the watch's and Home Assistant's network addresses. | Fixed: addresses redacted; Bluetooth addresses replaced by salted pseudonyms, consistent within one download and different in the next. Token hashes were already redacted; the token itself is never stored in Home Assistant. Tested. |
| Low | The watch sent debug-level records all the time: an aim trace with every trigger, every run's screen and button trail, raw room scans. Each also became a `kestrel_probe` event, so Home Assistant's event history grew with every trigger. | Fixed: only with Detailed diagnostics on (per watch, off after a week); without it only probes run on purpose and trails with an error are kept. Automatic records never become events. Results older than 14 days are dropped. |
| Info | The phone's settings storage kept a summary of every aim trace and trail. | Fixed: only of probes run on purpose. |
| Info | Logging: one info line when a watch pairs (its name and id); nothing else. | Fine. |
