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
