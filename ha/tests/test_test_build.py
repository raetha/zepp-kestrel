"""When CI publishes a test build, and what it's called (tools/test_build.py)."""

import importlib.util
import json
import subprocess
from datetime import UTC, datetime
from pathlib import Path

import pytest

_spec = importlib.util.spec_from_file_location("test_build_tool", Path(__file__).resolve().parents[2] / "tools" / "test_build.py")
tool = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tool)

DEV, MAIN = "refs/heads/dev", "refs/heads/main"
MANIFEST = "custom_components/kestrel/manifest.json"


class Repo:
    """A repository with a watch app, and origin/dev where its dev is."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.git("init", "-q", "-b", "dev")
        self.version("0.1.0")

    def git(self, *args: str) -> str:
        env = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"]
        return subprocess.run(["git", *env, *args], cwd=self.path, check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, name: str, text: str) -> str:
        path = self.path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        self.git("add", "-A")
        self.git("commit", "-qm", name)
        self.git("update-ref", "refs/remotes/origin/dev", "HEAD")
        return self.git("rev-parse", "HEAD")

    def version(self, version: str) -> str:
        return self.commit("watch/app.json", json.dumps({"app": {"version": {"name": version}}}))

    def plan(self, event: str, ref: str = DEV, record: dict | None = None) -> dict[str, str | None]:
        """What's published: each part's version, or None."""
        out = tool.plan(event, ref, record or {}, self.path)
        assert out["sha"] == self.git("rev-parse", "origin/dev")
        return {"watch": out["watch_version"] if out["watch"] else None, "ha": out["ha_version"] if out["ha"] else None}


@pytest.fixture
def repo(tmp_path: Path) -> Repo:
    repo = Repo(tmp_path)
    repo.commit(MANIFEST, '{"domain": "kestrel", "version": "0.1.0"}')
    repo.git("tag", "0.1.0-dev.167")
    return repo


def test_a_push_publishes_only_the_part_that_changed(repo: Repo) -> None:
    repo.commit("docs/guide.md", "words")
    repo.commit("watch/test/a.test.mjs", "test")
    repo.commit("custom_components/kestrel/quality_scale.yaml", "rules:")
    assert repo.plan("push") == {"watch": None, "ha": None}

    repo.commit("package-lock.json", "a bundled library")
    assert repo.plan("push") == {"watch": "0.1.0-dev.168", "ha": None}
    repo.git("reset", "-q", "--hard", "HEAD~1")

    repo.commit("custom_components/kestrel/http.py", "code")
    assert repo.plan("push") == {"watch": None, "ha": "0.1.0-dev.168"}
    repo.commit("watch/page/home.js", "code")
    assert repo.plan("push") == {"watch": "0.1.0-dev.168", "ha": "0.1.0-dev.168"}


@pytest.mark.parametrize("event", ["schedule", "workflow_dispatch"])
@pytest.mark.parametrize("ref", [DEV, MAIN])
def test_a_refresh_renews_the_watch_app_only(repo: Repo, event: str, ref: str) -> None:
    """Zepp's codes expire: the schedule must replace them, whichever branch is the default. The
    integration's builds don't, so its users aren't offered the same thing again."""
    if ref == MAIN:
        repo.git("checkout", "-q", "--orphan", "main")
        repo.git("commit", "-qm", "an older main")
    assert repo.plan(event, ref) == {"watch": "0.1.0-dev.167", "ha": None}


def test_one_count_for_both_parts(repo: Repo) -> None:
    sha = repo.commit("watch/page/home.js", "code")
    page = {"version": "0.1.0-dev.168", "sha": sha}
    assert repo.plan("schedule", DEV, page) == {"watch": "0.1.0-dev.168", "ha": None}
    repo.commit("custom_components/kestrel/http.py", "code")
    assert repo.plan("push", DEV, page) == {"watch": None, "ha": "0.1.0-dev.169"}
    repo.git("tag", "0.1.0-dev.169")
    assert repo.plan("schedule", DEV, page) == {"watch": "0.1.0-dev.168", "ha": None}
    repo.commit("watch/page/home.js", "more code")
    assert repo.plan("push", DEV, page) == {"watch": "0.1.0-dev.170", "ha": None}


def test_a_refresh_picks_up_a_change_whose_push_failed(repo: Repo) -> None:
    repo.commit("watch/page/home.js", "code")
    repo.commit("custom_components/kestrel/http.py", "code")
    assert repo.plan("schedule") == {"watch": "0.1.0-dev.168", "ha": "0.1.0-dev.168"}


def test_after_a_release(repo: Repo) -> None:
    """The release deletes the test builds' tags and becomes the integration's newest build; the
    page's record is still the watch app's."""
    page = {"version": "0.1.0-dev.167", "sha": repo.git("rev-parse", "HEAD")}
    repo.git("tag", "-d", "0.1.0-dev.167")
    repo.git("tag", "0.1.0")
    assert repo.plan("push", MAIN, page) == {"watch": "0.1.0-dev.167", "ha": None}
    assert repo.plan("schedule", MAIN, page) == {"watch": "0.1.0-dev.167", "ha": None}
    repo.commit("custom_components/kestrel/http.py", "code")  # dev still says 0.1.0: the next patch, above the release
    assert repo.plan("push", DEV, page) == {"watch": None, "ha": "0.1.1-dev.1"}


def test_a_new_version_for_the_watch_app_is_no_update_for_home_assistant(repo: Repo) -> None:
    repo.commit("watch/page/home.js", "code")
    repo.version("0.2.0")
    repo.commit(MANIFEST, '{"domain": "kestrel", "version": "0.2.0"}')
    assert repo.plan("push") == {"watch": "0.2.0-dev.1", "ha": None}
    repo.commit(MANIFEST, '{"domain": "kestrel", "version": "0.2.0", "requirements": ["x"]}')
    assert repo.plan("push") == {"watch": "0.2.0-dev.1", "ha": "0.2.0-dev.1"}


def test_any_doubt_publishes(repo: Repo) -> None:
    unknown = {"version": "0.1.0-dev.168", "sha": "0" * 40}
    assert repo.plan("push", DEV, unknown) == {"watch": "0.1.0-dev.169", "ha": None}
    repo.git("tag", "-d", "0.1.0-dev.167")
    assert repo.plan("push") == {"watch": "0.1.0-dev.1", "ha": "0.1.0-dev.1"}


def test_the_page_record_is_read_carefully(tmp_path: Path) -> None:
    path = tmp_path / "builds.json"
    assert tool.read_record(path) == {}
    for text in ("<html>404</html>", "[]", "{}", '{"version": "latest"}'):
        path.write_text(text)
        assert tool.read_record(path) == {}
    path.write_text('{"version": "0.1.0-dev.3", "sha": "abc"}')
    assert tool.read_record(path)["sha"] == "abc"


def test_a_failed_refresh_leaves_a_working_code_alone() -> None:
    now = datetime(2027, 1, 4, tzinfo=UTC)
    record = {"version": "0.1.0-dev.167", "expires": "2027-01-07 06:23 UTC"}
    assert tool.keep(record, False, "the upload failed", now)
    assert not tool.keep(record, False, "", now)  # it uploaded: publish it
    assert not tool.keep(record, True, "the upload failed", now)  # a new build is worth its own packages
    assert not tool.keep(record, False, "the upload failed", datetime(2027, 1, 8, tzinfo=UTC))  # already expired
    assert not tool.keep({}, False, "the upload failed", now)
