#!/usr/bin/env python3
"""Decide what a CI run publishes as test builds (build.yml; docs/development.md -> "Test builds").

  python3 tools/test_build.py plan --event push --ref refs/heads/dev --record last.json [--github]
  python3 tools/test_build.py keep --record last.json --changed false --failed "<why the upload failed>" [--github]

The two parts are published apart, each only when something people install of it changed:

- the watch app, as a Zepp preview on the test-build page (`watch`, `watch_changed`,
  `watch_version`). Zepp's codes stop working after 7 days, so every run but a push to dev
  uploads it again, changed or not: a manual run, which renew.yml starts every 3 days, always
  leaves a fresh code.
- the integration, as a pre-release (`ha`, `ha_version`). It never expires, so a refresh
  doesn't offer Home Assistant's users an update that changes nothing.

Versions are X.Y.Z-dev.N with one count for both parts, so a higher N is always newer code, and
the parts' newest builds can have different N: neither compares itself with the other. A refresh
keeps the name (the watch's version code is the run number, which always rises).

What's out: the integration's newest build is the newest X.Y.Z-dev.N or X.Y.Z tag; the watch
app's is in the page's builds.json (--record), or else taken to be the newest dev tag.

keep: whether to leave the page as it is, because a refresh's upload failed and the code that's
on the page still works. `sha` is the commit the builds are made from: the tip of dev.
"""
import argparse
import json
import os
import re
import subprocess
from datetime import UTC, datetime
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
# what people install: the watch app with the libraries bundled into it; the integration
WATCH = re.compile(r"^(watch/(?!docs/|test/).+|package(-lock)?\.json)$")
HA = re.compile(r"^(hacs\.json|custom_components/kestrel/(?!quality_scale\.yaml$).+)$")
MANIFEST = "custom_components/kestrel/manifest.json"
RELEASE = re.compile(r"^v?\d+\.\d+\.\d+$")
DEV_VERSION = re.compile(r"^(\d+)\.(\d+)\.(\d+)-dev\.(\d+)$")


def git(*args, repo=REPO):
    """git's output, or None if it failed."""
    done = subprocess.run(["git", *args], cwd=repo, capture_output=True, text=True, check=False)
    return done.stdout.strip() if done.returncode == 0 else None


def read_record(path):
    """The page's builds.json ({} for anything else: a missing page, an error page)."""
    try:
        record = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return record if isinstance(record, dict) and DEV_VERSION.match(str(record.get("version"))) else {}


def order(version):
    """Sorts versions, a release after its own test builds."""
    numbers, _, n = version.removeprefix("v").partition("-dev.")
    return (*(int(x) for x in numbers.split(".")), int(n) if n else float("inf"))


def next_version(version, released, builds):
    """The next test build of `version` (X.Y.Z, from dev): of the next patch once it's released, so
    that it sorts above the release; one past the newest of `builds`, or 1 for a new X.Y.Z."""
    major, minor, patch = (int(n) for n in version.split("."))
    base = (major, minor, patch + 1) if released else (major, minor, patch)
    n = max((order(b)[3] for b in builds if order(b)[:3] == base), default=0) + 1
    return f"{'.'.join(map(str, base))}-dev.{n}"


def changed_files(last_sha, tip, repo=REPO):
    """The files that differ between two commits, or None if that can't be told."""
    if not last_sha:
        return None
    if git("cat-file", "-e", f"{last_sha}^{{commit}}", repo=repo) is None:
        git("fetch", "-q", "--depth=1", "origin", last_sha, repo=repo)  # dev was reset since: still on GitHub
    files = git("diff", "--name-only", "--no-renames", last_sha, tip, repo=repo)
    return None if files is None else files.splitlines()


def watch_changed(last_sha, tip, repo=REPO):
    files = changed_files(last_sha, tip, repo)
    return files is None or any(WATCH.match(name) for name in files)


def ha_changed(last_sha, tip, repo=REPO):
    """The two parts share X.Y.Z, so a change to the watch app alone can raise the manifest's version:
    that by itself is nothing new for Home Assistant."""
    files = changed_files(last_sha, tip, repo)
    if files is None:
        return True
    ours = [name for name in files if HA.match(name)]
    if ours != [MANIFEST]:
        return bool(ours)
    before, after = (json.loads(git("show", f"{sha}:{MANIFEST}", repo=repo) or "{}") for sha in (last_sha, tip))
    return {**before, "version": None} != {**after, "version": None}


def plan(event, ref, record, repo=REPO):
    tip = "HEAD"
    if ref != "refs/heads/dev" and git("rev-parse", "-q", "--verify", "origin/dev", repo=repo):
        tip = "origin/dev"  # a run on main publishes dev's test build too, so the page never goes backwards
    tags = (git("tag", "--list", repo=repo) or "").split()
    dev_tags = [t for t in tags if DEV_VERSION.match(t)]
    releases = [t for t in tags if RELEASE.match(t)]

    def commit(tag):
        return git("rev-list", "-n1", tag, repo=repo) if tag else ""

    last_ha = max(dev_tags + releases, key=order, default="")
    last_watch, watch_sha = max(dev_tags, key=order, default=""), ""
    if record:
        last_watch, watch_sha = record["version"], str(record.get("sha") or "")
    elif last_watch:
        watch_sha = commit(last_watch)

    watch = watch_changed(watch_sha, tip, repo)
    ha = ha_changed(commit(last_ha), tip, repo)
    version = json.loads(git("show", f"{tip}:watch/app.json", repo=repo))["app"]["version"]["name"]
    released = version in releases or f"v{version}" in releases
    name = next_version(version, released, dev_tags + ([last_watch] if last_watch else []))
    push_to_dev = event == "push" and ref == "refs/heads/dev"
    return {
        "watch": watch or not push_to_dev,
        "watch_changed": watch,
        "watch_version": name if watch else last_watch,
        # a push to main releases, or brings main up to date: test builds come from dev's own runs
        "ha": ha and (push_to_dev or event != "push"),
        "ha_version": name if ha else last_ha,
        "sha": git("rev-parse", tip, repo=repo),
    }


def keep(record, changed, failed, now=None):
    if changed or not failed:
        return False
    try:
        expires = datetime.strptime(str(record.get("expires")), "%Y-%m-%d %H:%M UTC").replace(tzinfo=UTC)
    except ValueError:
        return False
    return expires > (now or datetime.now(UTC))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan")
    p.add_argument("--event", required=True)
    p.add_argument("--ref", required=True)
    k = sub.add_parser("keep")
    k.add_argument("--changed", required=True, choices=["true", "false"])
    k.add_argument("--failed", default="")
    for s in (p, k):
        s.add_argument("--record", required=True, help="the page's builds.json, as downloaded")
        s.add_argument("--github", action="store_true", help="also write the answers to $GITHUB_OUTPUT")
    args = ap.parse_args()
    record = read_record(args.record)
    if args.cmd == "plan":
        out = plan(args.event, args.ref, record)
    else:
        out = {"keep": keep(record, args.changed == "true", args.failed)}
    lines = [f"{key}={str(value).lower() if isinstance(value, bool) else value}" for key, value in out.items()]
    print("\n".join(lines))
    if args.github:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
