"""The integration's own files: quality_scale.yaml and the translations."""

import json
from pathlib import Path

import yaml

COMPONENT = Path(__file__).resolve().parents[2] / "custom_components" / "kestrel"


def test_quality_scale_is_valid_yaml():
    """tools/check_quality_scale.py reads the file line by line, so it wouldn't notice."""
    rules = yaml.safe_load((COMPONENT / "quality_scale.yaml").read_text())["rules"]
    assert all(r["status"] in ("done", "todo", "exempt") for r in rules.values())
    assert all(r.get("comment") for r in rules.values() if r["status"] != "done")


def test_the_english_translation_is_the_source():
    """Home Assistant loads a custom integration's texts from translations/, never strings.json."""
    source = json.loads((COMPONENT / "strings.json").read_text())
    assert json.loads((COMPONENT / "translations" / "en.json").read_text()) == source
