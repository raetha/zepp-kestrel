# Contributing

Thanks for helping with Kestrel. Bug reports, ideas and results from other watch models are all welcome.

- **Issues:** say which watch you have and which build it runs (at the bottom of Kestrel's home screen). A diagnostics download helps a lot (Settings → Devices & services → Kestrel → your watch → ⋮ → Download diagnostics): it leaves out keys and addresses, but holds your device and room names, so look it over first.
- **Before proposing a feature,** check [docs/backlog.md](docs/backlog.md) and [docs/design.md](docs/design.md): they record what's planned, and what was tried or set aside and why.
- **Pull requests:** open them against the `dev` branch, not `main` (`main` only receives releases). Before you do:
  - `npm test` passes, and for the integration `cd ha && ../.venv/bin/pytest -q` and `mypy --config-file ha/mypy.ini custom_components/kestrel` (Python 3.14).
  - Add a line under `## [Unreleased]` in `CHANGELOG.md` for people using Kestrel. Don't change versions or date a changelog section: that's the release step.
  - New logic for the watch goes in `watch/lib/` with a test. Nothing goes in the phone part (`watch/lib/side.js`) unless it can't be done anywhere else: on an iPhone it doesn't update.
- **Translations:** Kestrel is in English, and other languages are welcome. [docs/translating.md](docs/translating.md) says how; no programming needed.
- **Name and icon:** forks are welcome; please give them a different name and icon.

Setup, the emulator, the changelog rules and how releases work are in [docs/development.md](docs/development.md).
