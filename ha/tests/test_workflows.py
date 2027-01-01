"""The rules every GitHub Actions workflow here follows (docs/development.md)."""

import re
from pathlib import Path

import yaml

WORKFLOWS = {
    path.name: yaml.safe_load(path.read_text(encoding="utf-8"))
    for path in (Path(__file__).resolve().parents[2] / ".github" / "workflows").glob("*.yml")
}
JOBS = [(f"{name}/{job_id}", job) for name, workflow in WORKFLOWS.items() for job_id, job in workflow["jobs"].items()]
STEPS = [(name, step) for name, job in JOBS for step in job["steps"]]


def test_every_job_states_its_permissions() -> None:
    assert {name for name, workflow in WORKFLOWS.items() if workflow.get("permissions") != {"contents": "read"}} == set()
    assert [name for name, job in JOBS if not isinstance(job.get("permissions"), dict)] == []


def test_actions_are_pinned_to_commits() -> None:
    assert [step["uses"] for _, step in STEPS if "uses" in step and not re.fullmatch(r"[^@]+@[0-9a-f]{40}", step["uses"])] == []


def test_no_expressions_inside_scripts() -> None:
    """${{ }} in run: lets a value become code; pass it through env: instead."""
    assert [name for name, step in STEPS if "${{" in step.get("run", "")] == []


def test_checkouts_drop_credentials_unless_the_job_pushes() -> None:
    kept = {
        name
        for name, job in JOBS
        for step in job["steps"]
        if step.get("uses", "").startswith("actions/checkout@")
        and step.get("with", {}).get("persist-credentials") is not False
        and not any("git push" in s.get("run", "") for s in job["steps"])
    }
    assert kept == set()


def test_the_gate_covers_every_check_job() -> None:
    """The ruleset requires only "CI passed", so it depends on every job that always runs."""
    jobs = WORKFLOWS["build.yml"]["jobs"]
    assert jobs["ci"]["name"] == "CI passed"
    assert set(jobs["ci"]["needs"]) == {job_id for job_id, job in jobs.items() if "if" not in job}


def test_resetting_dev_never_loses_newer_work() -> None:
    pushes = [line for name, step in STEPS for line in step.get("run", "").splitlines() if "git push" in line]
    assert pushes
    assert [line for line in pushes if "--force-with-lease=" not in line] == []


def test_the_watch_test_build_is_renewed_in_time() -> None:
    """Zepp's codes last 7 days: a run at least every 3 leaves room for one to fail. GitHub runs the default
    branch's schedules, so the schedule only starts dev's build.yml, and works from any branch."""
    triggers = {name: workflow[True] for name, workflow in WORKFLOWS.items()}  # YAML reads "on" as true
    assert [name for name, on in triggers.items() if "schedule" in on] == ["renew.yml"]
    assert [entry["cron"].split()[2] for entry in triggers["renew.yml"]["schedule"]] == ["*/3"]
    assert "workflow_dispatch" in triggers["build.yml"]
    renew = WORKFLOWS["renew.yml"]["jobs"]["renew"]
    assert renew["permissions"] == {"actions": "write"}
    assert "workflows/build.yml/dispatches\" -f ref=dev" in renew["steps"][-1]["run"]
    jobs = WORKFLOWS["build.yml"]["jobs"]
    assert "workflow_dispatch" in jobs["preview-check"]["if"]
    audit = next(step for step in jobs["build"]["steps"] if "npm audit" in step.get("run", ""))
    assert audit["if"] == "github.event_name != 'workflow_dispatch'"
