# Developing Kestrel

This is the canonical guide for the repository. Read it before changing anything. What holds for every Zepp OS project is kept in the owner's `zepp-os` skill, which Claude sessions load; this guide has the parts Kestrel depends on. The working model (branches, test builds, release pull requests) follows [raetha/zepp-watch-faces](https://github.com/raetha/zepp-watch-faces).

## Layout

| Path | What it is |
| --- | --- |
| `watch/` | The Zepp OS mini program (Zeus CLI project): watch app, side service, settings page. |
| `watch/app.json` | Manifest: app ID 1132466, version, permissions (accelerometer, gyroscope, compass, BLE, device info, step count), API level. |
| `watch/page/` | Watch screens (`home.js`, `point.js`, `paint.js`, `pair.js`, `rooms.js`, `more.js`, `gesture.js`; `probes.js` and `test.js` host the M0 probes in `probes/`) and their helpers: `ui.js` (widgets, `ask()` to the phone), `store.js` and `kv.js` (storage), `sync.js`, `trail.js`, `sensors.js`. |
| `watch/lib/` | The app's pure-JS logic, unit-tested in Node: aim maths and the classifier, gestures, rooms from Bluetooth, sync, the watch ↔ phone protocol and the Home Assistant requests (`ha-api.js`), the phone side's transport (`ha-client.js`). No `@zos/*` imports. |
| `watch/app-side/` | Side service, running in the Zepp phone app: finds Home Assistant, pairs, and relays the watch's requests. Its behaviour is in `lib/side.js` (with `lib/ha-client.js`), tested in Node; `index.js` only hands it to ZML. Keep it minimal ("The phone side doesn't update on an iPhone"). |
| `watch/setting/` | Settings page in the Zepp phone app (preview and store installs only). |
| `watch/page/i18n/`, `watch/setting/i18n/` | The watch app's texts, one `.po` file per language, kept in step with the code by `tools/texts.mjs` ([translating.md](translating.md)). |
| `watch/test/` | `node --test` suites for `watch/lib/`. |
| `watch/docs/` | Install QR code and emulator screenshots. |
| `custom_components/kestrel/` | The Home Assistant component (MIT): the watch API (`http.py`), which IPv6 addresses count as home (`home.py`), paired watches and their devices (`watches.py`), targets and service mapping (`targets.py`), config flow, diagnostics, and `quality_scale.yaml` (the status of every quality-scale rule). At the repo root because HACS expects it there. |
| `ha/` | The component's tests (`ha/tests/`, pytest against a real HA core) and `requirements_test.txt`. |
| `CHANGELOG.md` | Kestrel's version history (watch app and integration, one version); its sections become release notes. |
| `DRAFT` | Keeps Kestrel from being released until the owner says the first release is ready. |
| `hacs.json` | HACS metadata for installing the component as a custom repository. |
| `tools/` | Packaging, release and site helpers, diagnostics replay (`replay.mjs`), `emu_check.sh` (every screen on the emulator), `store/` (the store's images) and `compat/` (a sweep over watch models' emulator images). |
| `docs/` | This guide, `translating.md`, `design.md`, `audits.md`, `backlog.md` and `store.md` (Zepp store submission). |
| `PRIVACY.md` | The privacy statement (README and the Zepp store). |
| `watch/docs/store/` | The Zepp store listing (`listing.md`), icon and screenshots (`tools/store/`). |

## One-time setup

```bash
npm install                                  # @zeppos/zml, device types, ws
pip install -r tools/requirements.txt        # pillow, qrcode
npm install -g @zeppos/zeus-cli@1.10.3        # builds the watch app

# the HA component's tests need Python 3.14
uv venv .venv --python 3.14
uv pip install --python .venv/bin/python -r ha/requirements_test.txt
```

## Everyday loop

1. Change code in `watch/`. Keep logic that doesn't need the Zepp runtime in `watch/lib/`, with tests.
2. `npm test`, and for component changes `cd ha && ../.venv/bin/pytest -q`.
3. `npm run build` (or `cd watch && zeus build`) to check it compiles.
4. Run it on the emulator (below): open the screens you changed, look at screenshots, and check `tools/.emu/serial.log` for `Mini Program Error`.
5. Push to `dev` and test on the watch from the test-build page.

### Checking other watch models

`python3 tools/compat/make_variant.py`, `(cd watch-compat && zeus build)`, then `node tools/compat/sweep.mjs [model ...]` runs the app on each model's emulator image that Zeus builds a package for (Zepp publishes images for about 30 models). Each model gets its firmware downloaded into `tools/.emu-m/<model>/` (deleted afterwards), the package for its screen installed, and the app opened from the app list; `watch-compat` then logs what the firmware offers (`KCOMPAT cap ...`: sensors start, display and Bluetooth APIs) and walks itself through Home, Point, Paint and More. Results and screenshots land in `tools/compat/out/` (not committed). About 10–25 minutes per model, unattended. The emulator feeds made-up sensor data on every model, so whether a watch really has a compass or gyroscope comes from its specifications. Record the outcome in `watch/models.json`, then run `python3 tools/models_table.py` (the README table; CI checks it's current). The install pages' watch picker lists the models from it that aren't `unsupported`. A model marked `tested` or `emulator` needn't be checked again; `untested` ones (no usable emulator image) and `unsupported` ones are worth another look when Zepp publishes new images or firmware.

What the first sweep (2026-10-24) found: every model on Zepp OS 4 or later ran through all four screens. Every model whose image is Zepp OS 3.x (API 3.6: Falcon, Cheetah round, square and Pro, T-Rex Ultra, Active) crashed the whole watch (`configASSERT` in the firmware log) the moment a screen called one of the app's `async` functions: Paint's room lookup, Point's sync, whichever ran first. Home has none, so it worked. Narrowed down on the Falcon by moving calls around and logging each step: not the sensors, files, buttons, battery or requests. Making those watches work would mean writing the app without `async`/`await`; they're documented as unsupported instead. Zeus can't leave them out of the build: it builds per screen and chip, and the Balance (Zepp OS 4) shares a package with the Cheetah Pro. When submitting the `.zab` to the store, choose only the supported models.

Older firmware (Zepp OS 3.x) gives itself a fixed address (192.168.166.188) instead of taking QEMU's; `zepp-devkit emu start` notices and restarts with the port forwarded there.

### Packages per watch

A QR install sends one `.zpk`, and the Zepp app can't install a `.zab`, so CI splits the build into one package per screen and chip (`zepp-devkit packages`, with `packages.json` listing the device IDs each is for). The install pages list the models from `watch/models.json` and show the QR code of the package for the one picked (`tools/model_picker.py`). The `.zab` itself is what the Zepp store takes: releases attach it (`kestrel-<version>.zab`, the one to submit), and the test page links the DEV one.

### Replaying diagnostics

`node tools/replay.mjs <diagnostics.json>` (the integration's diagnostics download) runs the current `watch/lib` against what a real watch recorded: each room calibration scan against all rooms, rooms that sound alike, each paint and what crowds it, each trigger's aim trace through the Aimer (which device it would pick today, its lead, and how long it took to lock then and now), aims held out that never triggered, Paint sweeps (readings and the biggest heading jump), learned spots, and battery use per hour of pointing. In Home Assistant, each watch's Paint map image shows the same paints as compass dials per room. Use it before and after changing the classifier or room matching; turn a case worth keeping into a test (`watch/test/m1.test.mjs` has one from a real kitchen).

## Dependencies

**Shared Zepp tooling** (DEV variants, Zepp previews, releases from changelogs, packages and QR codes, store images, the emulator) comes from [raetha/zepp-devkit](https://github.com/raetha/zepp-devkit), pinned once, in `tools/requirements.txt`, so CI and sessions run the same commit (`pip install -r tools/requirements.txt` gives the `zepp-devkit` command). Change shared behaviour there, not here; to try a devkit change, point the pin at its `dev` commit on a branch here, and once a devkit release is tagged, pin the tag. Kestrel keeps only its own settings and texts: `zepp-devkit.json` (one component, both version files), `tools/make_dev_variant.py` (the DEV app ID), `tools/release_notes.py` (install texts), the pages (`dev_site.py`, `build_site.py`).

Prefer a maintained library over our own code; write our own when nothing maintained fits. Pin exact versions (Dependabot proposes updates weekly). Everything bundled into the watch app runs in Zepp's QuickJS and counts against the package size, so check the bundled size too.

| Need | Choice | Why |
| --- | --- | --- |
| Watch ↔ phone messaging, side-service HTTP | `@zeppos/zml` | Zepp's official library. 0.0.50 needs Zeus CLI 1.10.3 (older ones stop at "invalid property name"), and `tools/patch_zml.mjs`, which `npm install` runs, renames one field of it that `zeus preview` can't compile. `watch/test/zml.test.mjs` runs its watch and phone halves against each other; run it with the phone half of older builds too (`ZML_PHONE`), since an iPhone keeps the first one. |
| Mean, median, quantiles, standard deviation | `simple-statistics` (ISC) | Maintained; about 3.4 KB bundled for what we use. `watch/lib/stats.js` wraps it. |
| Circular statistics (compass headings) | Our own `watch/lib/circular.js` | `angles` (MIT, maintained) has normalising, distances and a plain average, but no weighted mean and no spread measure, which the paint model needs; it also keeps a global scale setting. |
| Pitch and roll from gravity | Our own `watch/lib/aim.js` | Two textbook formulas. Sensor-fusion libraries (for example `ahrs`, unmaintained since 2023) need raw magnetometer readings, which Zepp OS doesn't expose (the compass API gives only a heading). |
| Snap / tap / flick detection | Our own `watch/lib/spike.js` | Nothing maintained exists for this; it will be tuned on our own recordings. |
| Bluetooth scanning | Zepp's `@zos/ble` directly | We only scan and read signal strength. `@silver-zepp/easy-ble` (MIT, last published 2024) helps with connecting to devices, which we don't do. |
| Storing paint data (M2) | To decide | Candidates: Zepp's built-in storage, or `@silver-zepp/easy-storage` (MIT, published 2025). |

## The Home Assistant component and the quality scale

We aim for the [integration quality scale](https://developers.home-assistant.io/docs/core/integration-quality-scale/) as we go, so the final compliance check finds little to change. `custom_components/kestrel/quality_scale.yaml` lists every rule as done, todo or exempt (with the reason); update it in the same change as the code. `manifest.json` declares the tier those statuses support as `quality_scale` (a standard manifest key, checked by hassfest), and the README's Quality Scale badge reads it from `main`. The tier is our own assessment: Home Assistant doesn't review custom integrations. `tools/check_quality_scale.py` (CI, `validate` job) fetches Home Assistant core's current rule list (through GitHub's API with the workflow's token in CI, since the raw file server rate-limits the shared runners; retrying a rate limit or server error twice) and fails when a rule is missing or retired, a `todo` or `exempt` rule has no comment, or the manifest declares a tier other than the highest one the rules support. Rules that shape everyday code:

- State lives on the config entry (`entry.runtime_data`, typed `KestrelConfigEntry`), never in `hass.data`. The HTTP views find it with `hass.config_entries.async_loaded_entries(DOMAIN)`.
- Each paired watch is a device (`identifiers={(DOMAIN, watch_id)}`); deleting it unpairs the watch (`async_remove_config_entry_device`), and setup removes devices of watches that are gone.
- Tests run with HA's deprecation checks, which raise on deprecated APIs (for example `async_get_device` and `DeviceEntry.config_entries`, replaced in 2026 by `async_get_device_by_identifier` and `config_entry_id`). Fix them rather than silencing them.
- Coverage stays at or above 95% (CI fails below).
- Strings live in `strings.json`, copied to `translations/en.json` (custom integrations load translations from there). That includes what code puts together (list labels, the paint map, the pairing notification): under `common`, read with `async_texts()` in `texts.py`. See [translating.md](translating.md).
- The manifest's `categories` and `connectivity` are what the Marketplace sorts and filters by ([allowed values](https://contributors.home-assistant.io/core/integrations/categories/)).
- **The oldest Home Assistant that works is in `hacs.json`** (2026.8: pairing needs its device registry). The tests run on the newest; when using a newer API, run them on the minimum too (a scratch virtual environment with that version of `pytest-homeassistant-custom-component`) and raise it, in the README as well, if they fail.
- **Answer a watch within two seconds** (`FIRE_ANSWER_WITHIN`): the phone part gives up on an address after 2.5 s, tries the next one, and repeats the command. `run_once()` in `watches.py` makes a repeat join the command it repeats.

**Options-flow menu titles take no placeholders.** Home Assistant's frontend fills `{placeholders}` in a menu's description and its options, but not in an options-flow menu step's title: a title of `{watch}` showed "Translation [formatjs Error: MISSING_VALUE…]" on a real install, though the flow passed the value (and tests can't see it). Keep titles plain.

## Platform behaviour to know about

Zepp OS behaviour that shaped the code, seen on the emulator or the watch:

- **Timers end with their page,** and pages don't stay open underneath others (Home is rebuilt on the way back). ZML's phone handshake and request timeouts run on the asking page's timers, so leaving a page mid-request left the handshake pending forever and hung every later request. `ask()` in `page/ui.js` adds a backup timer and resets a stuck handshake: always go through it. ZML's `request` waits up to 60 s unless told otherwise.
- **LocalStorage loses data.** Each page (and the app context) gets its own copy and writes it back later, so what Home's sync saved never reached Paint or Rooms, and a reinstall then lost it all. `page/kv.js` keeps files instead.
- **The app closes about 10 s after its screen goes off,** and the watch wakes to the watch face. Back pressed after that ends the app. Point uses `setWakeUpRelaunch` to come back.
- **Permissions:** an `@zos/*` API that needs one throws "PERMISSION DENIED <code>" at runtime without it in `app.json` (`getDeviceInfo()` needs `data:os.device.info`). The emulator catches these.
- **A build passing says nothing about the preview.** `zeus build` compresses the code before compiling it, `zeus preview` compiles it as it is, and Zepp's compiler refuses class fields called `set`, `get` or `async`.
- **The watch's own vibration** looks like a snap or tap to the accelerometer: `haptics.onBuzz()` lets gesture detection ignore it.

## Testing on the emulator

`zepp-devkit emu` (from [zepp-devkit](https://github.com/raetha/zepp-devkit), shared with the watch faces) runs the app on the real Zepp OS firmware, headless, using the QEMU emulator that ships with Zepp's simulator. The image is the Amazfit Balance 2 (480×480 round, Zepp OS 5, API 4.2), the closest Zepp publishes to the Balance 3.

One-time setup (Linux x86_64, about 5 minutes, about 240 MB from Zepp's CDN into `tools/.emu/`, which isn't committed):

```bash
apt-get update && apt-get install -y libvte-2.91-0 libaio1t64 libsdl2-2.0-0 xvfb xdotool
zepp-devkit emu setup
zepp-devkit emu start                  # boots in about 40 s
```

Everyday commands, from the repository's folder (`npm run emu -- <command>` works too):

```bash
zepp-devkit emu install watch          # zeus build + install (or watch-dev for a test build)
zepp-devkit emu apps                   # open the app list
zepp-devkit emu tap 240 362            # Kestrel's row (below Settings on a fresh watch)
zepp-devkit emu tap 240 148            # tap anything; long-press: tap x y 2.5
zepp-devkit emu swipe 5 240 300 240    # back
zepp-devkit emu key home               # upper button of a two-button watch (KEY_HOME)
zepp-devkit emu key ret                # select button of a four- or five-button watch (KEY_SELECT)
zepp-devkit emu key backspace          # lower button
zepp-devkit emu shot out.png           # 480x480 screenshot
zepp-devkit emu stop
```

What the emulator can and can't tell you:

- **It shows** real widget layout and text, page navigation, permission checks, and JavaScript errors (in `tools/.emu/serial.log`).
- **Buttons.** Every image takes both `home` and `ret`, whatever buttons the watch has, so try both: on a two-button watch the upper button is `home`, which leaves the app on every screen but Point (`home: true` in `listenKeys()`). Tried on January 1, 2027 on the Balance, Balance 2, Active 2, Active Max, Bip 6 and Bip Max images. `keyNumber` and `keyType` don't tell reliably which watch it is: the Balance 2 image says it has one button.
- **No phone.** The side service and settings page don't run, so every watch → phone request fails. The probes show "Phone not reachable"; that's the expected result.
- **Sensors are synthetic.** Accelerometer and gyro report about 25 Hz in every frequency mode, the compass wanders, and Bluetooth scans find nothing. Measure on the watch.
- **Startup log line.** Every launch logs `Mini Program Error TypeError: cannot set property 'exports' of undefined` from `app.js`, after ZML's `BaseApp` has registered the app. Everything keeps working. Check whether the real watch logs it too.
- `zeus build` converts images to the watch's compressed format, which the emulator can't decode. `zepp-devkit emu install` swaps the original PNGs back in for the emulator only.

### The emulator on GitHub

Where Zepp's servers can't be reached (most sessions), run the **Emulator check** workflow (`.github/workflows/emulator.yml`) by pushing the commit to check to `try/emulator` (`git push -f origin <branch>:try/emulator`). It runs `tools/emu_check.sh`: every screen with a pretend phone, again with 1000 devices and long names, in a made-up longer language and every one Kestrel has, and with no phone. Each screen is a `SHOT <name> <base64 JPEG>` line in the job log, followed by the firmware's errors; an error fails the run. To sweep other watch models, run it by hand with the `model` input once `main` has the file (from the first release on); until then, give the `model` job a matrix in a commit on `try/emulator` only.

## Branches and releases

`main` holds releases only: each commit on it is one release, squash-merged from a pull request, so its history reads release by release. Day-to-day work happens on other branches. Until the first release it holds the bare minimum instead: a README pointing to `dev`, the licence, what the Marketplace needs to find the repository (`hacs.json`, the integration's manifest and a placeholder), an empty `watch/app.js` for code scanning, Dependabot's settings, `renew.yml`, and a `build.yml` that only checks those (GitHub starts `dev`'s by hand only when `main` has a file of that name).

| Branch | What goes there | What a push does |
| --- | --- | --- |
| `main` | The default branch. One squash-merged commit per release. Never pushed to directly. | Releases the version if it has no tag yet, and rebuilds the install site. |
| `dev` | Work that's been adopted, ready for the next release. The changelogs' `## [Unreleased]` sections are kept up to date here. | Publishes the DEV test build on the [test-build page](https://raetha.github.io/zepp-kestrel/dev/). |
| `try/<topic>` | Experiments that may be dropped. Branched from `dev`. | CI checks only (tests and Zeus build). |

Day to day:

1. Claude runs `dev`: small, settled changes go straight onto it, and `dev` must stay releasable.
2. Anything exploratory or larger starts on `try/<topic>` with a pull request into `dev`, so CI runs first. If it's adopted, Claude squash-merges it into `dev` (one commit with a clear message) once CI is green; a change that needs the owner's decision waits on its branch until they've seen it. Never open a draft pull request (a session can't mark one ready). If it's dropped, delete the branch and note the idea in `docs/design.md`.
3. Each adopted change adds a line under `## [Unreleased]` in `CHANGELOG.md`, written for someone installing Kestrel, under **Watch app** or **Home Assistant integration** (a change to both says so).
4. After each push to `dev`, check that its CI run passed, and the "Renew the watch test build" runs since the last look (`gh api repos/raetha/zepp-kestrel/actions/runs`): a failed run publishes no test build, and lets the preview QR code expire. Then test on the watch from the test-build page.
5. A change taken from someone else's pull request or issue credits them in its changelog line: `thanks to @login ([#N](link))`.

**One version for both parts.** The watch app and the integration are released together under one version (`watch/app.json`, `watch/lib/version.js` and `custom_components/kestrel/manifest.json` hold the same `X.Y.Z`; CI checks), with one changelog and one tag, `X.Y.Z`. A release that changes only one part still bumps the shared version; its notes say which part changed. `dev` holds the expected next version: with the first change after a release, set it to what that change calls for under semver, and raise it when a later change calls for more. Changes users don't get (docs, CI, tooling) don't move it.

Releasing (only when the owner asks):

1. On `dev`: rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` (with a fresh empty `## [Unreleased]` above it) and check the version is `X.Y.Z` everywhere (`watch/app.json`: `version.name`, with `version.code` + 1; `watch/lib/version.js`; `custom_components/kestrel/manifest.json`). The first release has more to do: "The first release" below. Check the notes as they'll appear: `python3 tools/release_notes.py X.Y.Z`.
2. Open a pull request from `dev` into `main`, titled with what it releases ("Kestrel 0.2.0"). The description is the new changelog section.
3. The owner squash-merges it, keeping the title as the commit message and the changelog section as its body.
4. CI on `main` creates the release (tag `X.Y.Z`, no leading "v" since HACS shows tag names, with the watch app's `.zpk`, `.zab` and per-watch packages, and `kestrel.zip` for the integration, which HACS offers: see "The integration's releases and HACS"), deletes the integration's test builds, then resets `dev` to `main` (the `sync-dev` job) if everything on `dev` was in the pull request. If it does, reset by hand once that work is released: `git checkout dev && git reset --hard origin/main && git push --force-with-lease`.
5. Submit the release's `.zab` to the Zepp store: [docs/store.md](store.md) (the listing text, images, permissions and privacy statement are ready in `watch/docs/store/`).

### The first release (0.1.0)

Rehearsed on December 31, 2026 without publishing: `release-plan` gives "RELEASE 0.1.0", and the notes, `kestrel.zip` and the install page come out right.

**Blocked by Zepp's bug** (the owner, January 1, 2027): no release until the iPhone Zepp app updates Kestrel's phone part together with the watch app ("The phone side doesn't update on an iPhone" below). Zepp knows about it. To check a fixed Zepp app: update it, install a newer test build over the one that's there, open Kestrel on the watch, and see that Home Assistant's Phone app version sensor shows the new build. Then update the texts that describe the bug (README, the test-build page, this guide, `CLAUDE.md`).

In order, once that works, the owner has tried the newest test build and says to release:

1. On `dev`, with step 1 above: delete `DRAFT`, delete the README's "No release yet" line, and leave `version.code` at 1 (the store has never had a package). None of this publishes a test build.
2. Pull request 8 (`dev` into `main`) becomes the release's: title "Kestrel 0.1.0", description the new changelog section. Until then it stays unmerged, so that Kestrel's code reaches `main` with its first release (the owner, Dec 31, 2026). Until then code scanning looks at `dev` and its pull requests; on `main` it only has the placeholders (`watch/app.js` is there so its JavaScript scan has something to read).
3. After the merge, check the release has the `.zpk`, `.zab`, packages and `kestrel.zip`, that the install page shows 0.1.0, and that `dev` was reset.
4. On the owner's watch: delete any old app called just "Kestrel" from October first (same app ID, higher version code). Install 0.1.0 from the install page, pair it and take over the test build's setup.
5. The store: [docs/store.md](store.md).

Where the changelog shows up: each GitHub release's notes are its changelog section plus install steps for both parts (`tools/release_notes.py`), and HACS shows those for the integration; the install page shows the latest release's section ("What's new"); the test-build page and the integration's dev pre-releases show the `[Unreleased]` section; the store's update notes are copied from the release notes by hand.

Versions follow [Semantic Versioning](https://semver.org/).

**Compatibility between the watch app and the integration.** Until the first release, the two only need to work at the same build: no shims for older test builds. From the first release on, each side should keep working with the other side's last two releases, with the newer features simply missing:
- Add, don't change: new endpoints, new message methods and new optional fields; keep old ones until no supported release uses them, and say in a comment which release that is.
- Every reader ignores fields it doesn't know (Home Assistant's `clean_*` in `watchdata.py` already does) and copes with missing ones (a default).
- A watch method the phone side doesn't know comes back as "unknown method" (the watch reads it as "phone runs another build"); an endpoint Home Assistant doesn't have comes back as 404: treat both as "not supported here" where a feature is optional.
- Both halves report their build (Phone app version sensor; `watch/lib/version.js`), and `InfoView` reports the integration's version: when a feature needs a minimum version on the other side, check it rather than guess.
- Test it: before a release, install the previous two releases of each side against the new one (the emulator for the watch; an older HACS release for Home Assistant).

(A test build of the watch app with an older test build of the integration happened to work in October 2026; there's no guarantee of that before the first release.)

Repository settings (owner, one time):

- **Settings → General → Default branch:** `main`.
- **Settings → Pages → Source: GitHub Actions.** Without this the deploy step fails and no test build is published.
- **Settings → Environments → github-pages → Deployment branches and tags**: add `dev` next to `main`. By default only `main` may deploy, so test builds from `dev` fail with "Branch "dev" is not allowed to deploy to github-pages due to environment protection rules".
- **Settings → Rules → Rulesets**: one for `main` (no deletion, no force pushes, a pull request before merging, squash only). **Require status checks:** `CI passed`. **Require code scanning results:** CodeQL.
- **Settings → Security**: private vulnerability reporting, Dependabot alerts, secret scanning with push protection, and CodeQL's default setup, all on. Its languages must include JavaScript/TypeScript, Python and GitHub Actions: GitHub drops one the default branch has no code in, for `dev` too (it dropped JavaScript on January 1, 2027, when `main` became the default). `gh api repos/raetha/zepp-kestrel/code-scanning/default-setup` shows them.
- **Settings → General → Pull Requests**: allow only squash merging, and **Automatically delete head branches** (merged `try/…` and Dependabot branches go).
- **Settings → Branches → classic branch protection rule for `dev`**: nothing required (work and Dependabot merges land on it directly), deletions not allowed, so auto-delete never removes it after a release pull request, and **force pushes allowed**, because the `sync-dev` job resets `dev` to `main` with one after each release. Use a classic rule, not a ruleset: a ruleset's "Restrict deletions" has been reported not to stop auto-delete when an admin can bypass it.

### What CI does

`.github/workflows/build.yml`:

- **Every push and pull request:** `zepp-devkit release-plan` (fails if the three version files disagree or, once `DRAFT` is gone, if the changelog has no section for the release: `[Unreleased]` is enough on `dev`, `main` and pull requests into it need `## [X.Y.Z]`), `npm test`, `npm audit` (fails only on what's bundled into the watch app, and is left out of refreshes), a Zeus build of the watch app, the HA component's tests with at least 95% coverage (`ha-tests`, Python 3.14; `test_workflows.py` there checks the workflows' own rules), and `validate`: Home Assistant's hassfest and the HACS repository checks.
- **On `main`, when the `X.Y.Z` tag doesn't exist yet:** creates the tag and a GitHub release, with notes from the changelog plus install instructions (`tools/release_notes.py`). The integration's dev pre-releases carry the changelog's `[Unreleased]` section.
- **`CI passed`:** a gate job that passes only when every check above did; it's the one status check the `main` ruleset requires, so jobs can change without touching the ruleset. Every checkout uses `persist-credentials: false` except sync-dev's, the one job that pushes with git.
- **On `dev` and `main`, and by hand:** publishes the test builds that are due, from the tip of `dev`, and redeploys the Pages site with the watch app's ("Test builds" below). The public install page only ever offers released versions.

### The integration's releases and HACS

HACS installs the integration from `kestrel.zip` (`hacs.json`: `zip_release`), which `tools/package_ha.py` builds with the integration's files at the zip's root (HACS extracts it into `custom_components/kestrel/`). HACS's download count is that asset's.

- HACS treats the newest non-pre-release as the integration's latest version; every release carries `kestrel.zip` built from that commit.
- A push to `dev` that changes the integration publishes a `<version>-dev.<n>` pre-release ("Test builds" below) with `kestrel.zip`, its `manifest.json` stamped with that version so Home Assistant and diagnostics show it. HACS offers it once Kestrel's **Pre-release** switch entity (on its device page in the Marketplace or HACS, disabled by default) is enabled and on.

### Test builds

The watch app's test build is on an unlisted page: **https://raetha.github.io/zepp-kestrel/dev/** (not linked from the main site, `noindex`, blocked in `robots.txt`). The integration's is a GitHub pre-release that HACS offers. `tools/test_build.py` decides what each CI run publishes (tests: `ha/tests/test_test_build.py`):

| Run | Watch app | Integration |
| --- | --- | --- |
| Push to `dev` | Only if the watch app (or a library bundled into it) changed | Only if it changed |
| By hand, which `renew.yml` does every 3 days | Always: a fresh QR code, under the same name if nothing changed | Only if it changed and isn't out yet |
| Push to `main` | Always, from the tip of `dev`, with the install page | Never (a release publishes its own) |

**There is always a watch test build to install** (the owner's rule, Dec 31, 2026). Zepp's preview codes stop working 7 days after the upload, so without a refresh a quiet week would leave nobody able to install Kestrel. That holds at least until Kestrel is in Zepp's store and people can go back to a released build there. What keeps it so:

- `.github/workflows/renew.yml` starts Build and publish on `dev` every 3 days and waits for it, which uploads the same code again. Runs often start hours late, so that leaves room for one to fail before the code expires. GitHub runs schedules from the default branch's files, so `main` and `dev` hold the same `renew.yml`: change it on both. Everything it needs is in `dev`'s own workflow and tools, so nothing on `main` can fall behind.
- A refresh doesn't wait for the integration's tests: in December 2026 a change in Home Assistant broke those, and the code lapsed. The run still fails, so it's noticed.
- A refresh whose upload fails leaves the page alone while its code still works, and the run fails (`preview-check`), then `renew.yml`'s too, so GitHub emails the owner. The usual cause is an expired Zepp login.
- Under the preview code, folded away, the page has our own `.zpk` package's QR code. It never expires, but gets no Settings page.
- GitHub pauses a public repository's schedules after 60 days without activity, so `renew.yml` enables itself again each time it runs. If it's paused anyway, open Actions → Renew the watch test build, choose Enable workflow, then Run workflow.

The integration's builds never expire, so nothing refreshes them, and its users aren't offered an update that changes nothing.

**Versions** are `<X.Y.Z>-dev.<n>`: X.Y.Z is the expected next version (the next patch while `dev` still holds a released one), and n counts test builds, one count for both parts. A change to only one part leaves the other at its older number, so the two often differ; neither compares itself with the other. A refresh keeps the name. The watch's version code is the workflow's run number, since Zepp needs it to rise with every upload. The page's `dev/builds.json` holds the watch app's last build, for the next run to compare with; the integration's is its newest tag.

- `tools/make_dev_variant.py` copies `watch/` to `watch-dev/` (ignored by git) as "Kestrel DEV": its own app ID (1134161, registered in Zepp's developer console), the test build's version, and that version stamped into `lib/version.js`.
- It installs **next to** the released app and pairs separately.
- Test builds are made for the watches in `TEST_WATCHES` (`build.yml`: the Balance 3 and 3 Ti, `zeus build -s -t`); releases build every watch.
- **Install:** the page shows a Zepp preview QR code (below). In the Zepp app: Profile → your watch → Developer Mode → + → Scan. Without the preview secrets, or if a new build's upload failed, the page falls back to our own `.zpk` packages (one QR code per screen, `zepp-devkit packages`), which install the watch app but get no Settings page.
- Older test builds used other app IDs (a made-up 2132466 before Oct 31, 2026, and for an October experiment the release ID 1132466, shown as "Kestrel"). Each is a separate app with its own storage and pairing that no longer updates: delete it from the watch.

### The phone side doesn't update on an iPhone

**The iPhone Zepp app keeps the phone side (side service and settings page), and its storage, of the first build it installed for an app ID.** A later install updates the watch app but not the phone side. Seen with every route we have:

- our `.zpk` QR codes over an existing install (from October, builds 60 to 79);
- a Zepp preview over a preview (build 86 over 85, Oct 31): the Zepp app logged `appInstalled` and stopped the old side service, but the one it started next ran build 85's package (`appInfo.version` 85, its `packageInfo.timeStamp` that of build 85's upload), though build 86's package carried 86 on both halves;
- deleting Kestrel in Developer Mode first: the watch app came back empty, but the phone side kept its storage (pairing included) and still ran build 85;
- Zeus's bridge install (`zeus bridge` → `connect` → `install -t <watch>`, through Zepp's servers, no cable; build 90, Nov 1): it builds and uploads the same preview package and pushes it to the Zepp app instead of a QR scan, with the same result. We drove it from a temporary manual GitHub workflow (in git history: `tools/zeus_bridge.sh`).

- waiting: build 85's preview passed its 48-hour `packageInfo.expiredTime` on Nov 2, and on Dec 7 the watch ran build 138 while the phone side still ran 85 (the watch app kept running, too). The preview lifetime doesn't matter;
- turning Developer Mode off and on (Dec 7): the Zepp app restarted its side services, and Kestrel's was still 85.

Only a fresh install of the Zepp app itself has replaced it, which means pairing every device again: not something to ask of anyone, so no text in the app or the docs suggests it. Zepp's documentation and forums say nothing about any of this; a store install may behave differently (check at the first release). ZML can't change it either: it runs inside the phone side, after the Zepp app has chosen which copy to start (below), and nothing in 0.0.50 touches that. Reported to Zepp on Dec 7, 2026: [zepp-health/zeppos-samples#91](https://github.com/zepp-health/zeppos-samples/issues/91). Zepp knows about the bug. Kestrel's first release waits for the fix, and we don't build workarounds for it (the owner, January 1, 2027).

**Where the old copy lives.** By Dec 2026 the Zepp app (iPhone) runs side services in a new runtime (`side-5.0.0-release.3`, built Nov 5, 2026), with structured `event=…` log lines. Starting Kestrel's phone side, it reads the app's stored details before any of our code runs (`event=mini-app.metadata … appName="Kestrel DEV" appVersion=0.1.0-dev.85 appVersionCode=85`), then loads the phone side's code from its own storage (`event=side-service.code.fetch … serviceCodeSize=…`). So the Zepp app's own record of the app is what stays at the first build, not just our code: an install updates the watch app (the log shows `event=app-store.notification … type=appInstalled appId=1134161`) and leaves that record alone.

**No way around the phone side.** A watch app has no network access of its own: Zepp OS's watch APIs (`docs/reference/device-app-api` in zepp-health/zeppos-docs, and `@zeppos/device-types` 4.0.0) have no HTTP, socket or Wi-Fi module, only a read-only `wifiAddr` in the device info. The watch's Wi-Fi is the system's (firmware updates, transfers), not apps'. Every app that reaches the internet, Zepp2Hass included, does it through its side service. Webhooks through Nabu Casa would change nothing here, and would break Kestrel's home-network-only rule.

What follows from it:

- **The side service is a minimal relay** (`docs/design.md` → Architecture): it finds Home Assistant, pairs, keeps the token and relays the requests the watch builds (`watch/lib/ha-api.js`). New features go on the watch and in Home Assistant, never in `watch/app-side/`. A phone side too old to relay answers "unknown method", and the watch says the phone part is outdated instead of asking to pair again.
- **The relay protocol, not the build, is what has to match** (`RELAY` and `RELAY_NEEDED` in `watch/lib/version.js`). The phone side reports the protocol it offers in its status reply (`relay`) and in settings storage (`kestrel.sideRelay`, for the settings page); phone sides from before it existed report none and count as protocol 1. The watch warns ("phone part too old" on Home, an error in the trail) only when the phone side's protocol is below `RELAY_NEEDED`. Raise `RELAY` only when `lib/side.js` changes in a way the watch relies on, and `RELAY_NEEDED` when the watch starts depending on it; such a change doesn't reach an iPhone that already has Kestrel until Zepp fixes this. Everything else ships with a new watch build alone.
- **Both halves still report their build** (`watch/lib/version.js`): the phone side in its status reply and in an `X-Kestrel-Side` header on every request (Home Assistant's Phone app version sensor), the settings page in its Version card. A different build is normal and only recorded: the watch keeps when each half's build changed (`noteBuilds()` in `page/trail.js`, sent with trails; `tools/replay.mjs` lists it). The settings page is part of the phone side too, so it stays at the first build as well; its Version card shows the running phone part's build and protocol.

**Looking at the phone side.** The Zepp app's Developer Mode → App log now keeps about half an hour (it kept a minute or two in Oct–Nov 2026). Install, open Kestrel on the watch, then export the log. In the new runtime's format: `event=side-service.launch … appId=1134161` starts Kestrel's phone side, `event=mini-app.metadata` shows the version the Zepp app thinks it has, and `event=network.request … endpoint=…/api/kestrel/…` lines are its requests to Home Assistant. Everything else with another `appId` is other apps' phone sides (1099035, posting to a Nabu Casa webhook every minute, is Zepp2Hass). Our own "Kestrel side service <build> started" line may not show in the new runtime's log. Before Nov 2026 the format was different (`processInfo list`, `postAppInfo`, "launch reason"). **The log can hold each app's stored settings and request headers, Kestrel's pairing token among them, and other apps' secrets (Zepp2Hass's webhook URL)**: never post it publicly. Zeus's bridge prints the same log once connected, so never run `zeus bridge` where its output is public (the first bridge run published the token in this repository's Actions log until the logs were deleted). After a confused state, the Zepp app once refused a Developer Mode reinstall with "error 12" (`LightAppStoreDeveloperModule.DeveloperMode-Error`) and left the watch without a phone side ("Phone not reachable"); reinstalling the Zepp app cleared it.

### The Settings page

Only store installs and installs from a **real `zeus preview`** QR code get the Settings page (Developer Mode → Kestrel DEV → Settings). Our own `.zpk` QR codes never did, under any app ID, and neither did our earlier copy of Zeus's upload request (`tools/zepp_preview.py`, in git history), which sent a normal all-watch build cut down to one package with the whole build's intermediate products. Real `zeus preview` builds in preview mode for the chosen watches, without intermediate products (`ip = mode === PROD` in Zeus's `buildSupportV3Config`; Zepp's server refused our cut-down bundle without them, HTTP 500). Lifto Companion (PreciselyWrong/Liftosaur-ZeppOs-Companion) and NavGo, whose testers get the Settings page, install the same way. The package format itself wasn't the difference: Lifto's Balance 3 package and ours had the same layout and `app.json` fields. It first worked on Oct 31, 2026 (build 82).

The Zepp app's `Select` shows no value in its field: put the current choice in its label (`choice()` in `watch/setting/index.js`), and use string option values. The watch doesn't depend on the Settings page: it pairs with the Home Assistant component (`docs/design.md` → "Pairing"), and the page only mirrors and changes the watch's settings.

### Preview uploads from CI

CI uploads each `dev` build to Zepp's preview service with the real `zeus preview -s -t "<TEST_WATCHES>"`, through the `preview` action of [raetha/zepp-devkit](https://github.com/raetha/zepp-devkit) (pinned to a commit in `build.yml`; Dependabot proposes updates). The devkit's README explains what it does and why, and how to get the Zepp login: three repository secrets, `ZEPP_APPTOKEN`, `ZEPP_USERID` and `ZEPP_CNAME`, the same in every repository that uses the devkit (when the login expires, update them all). Without them the upload is skipped and the test page shows our own QR codes; a failed or expired login is a warning on a push's run, and fails a scheduled run (`preview-check`), so the expiry gets noticed. Treat the token like a password: never paste it into a chat or a sandbox.

The release QR code (`watch/docs/install-qr.png`) encodes `zpkd1://raetha.github.io/zepp-kestrel/watch/kestrel.zpk`. Regenerate with `npm run qr` if the repo moves.

## Audits

Quality scale, performance and security reviews are in [audits.md](audits.md), which starts with the checklist for a full review. Repeat it before each release.

## Licensing

MIT for everything (`LICENSE`), like Home Assistant and most of its ecosystem: anyone may use, change and share the code, commercially too. Forks are asked (README) to use another name and icon. The libraries bundled into the watch app keep their own licences (`THIRD-PARTY-NOTICES.md`): add one there with each new dependency.
