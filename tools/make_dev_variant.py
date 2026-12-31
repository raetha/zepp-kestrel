#!/usr/bin/env python3
"""Make Kestrel's side-by-side test build: watch-dev/ (ignored by git), "Kestrel DEV".

Kestrel's settings for zepp-devkit's dev-variant: its own app ID, registered in Zepp's
developer console as "Kestrel Dev" (the preview upload needs it), the build stamped into
lib/version.js (both halves report it), and docs and tests left out. The copy sits next to
watch/, so ../node_modules resolution keeps working.

  python3 tools/make_dev_variant.py <build-number> [<short-sha> [<version>]]

The build number is the watch's version code, which has to rise with every upload. The version is
what people see (X.Y.Z-dev.N, tools/test_build.py); without one it's X.Y.Z-dev.<build-number>.
"""
import json
import sys
from pathlib import Path

from zepp_devkit.devvariant import make_variant

REPO = Path(__file__).resolve().parents[1]
DEV_APPID = 1134161  # "Kestrel Dev" in the Zepp Console (Oct 31, 2026); the release is 1132466

build = int(sys.argv[1])
sha = sys.argv[2] if len(sys.argv) > 2 else ""
meta = make_variant(REPO / "watch", REPO / "watch-dev", DEV_APPID, build, sha, ignore=["docs", "test"], stamp=["lib/version.js"])
if len(sys.argv) > 3:
    # zepp-devkit 0.2.0 names builds after the build number; from 0.3.0 its make_variant() takes the version
    app = REPO / "watch-dev" / "app.json"
    for path in (app, REPO / "watch-dev" / "lib" / "version.js"):
        text = path.read_text()
        if meta["version"]["name"] not in text:
            sys.exit(f"{path}: no {meta['version']['name']} to rename")
        path.write_text(text.replace(meta["version"]["name"], sys.argv[3]))
    meta = json.loads(app.read_text())["app"]
print(f"watch-dev: {meta['appName']} {meta['version']['name']} (appId {meta['appId']})")
