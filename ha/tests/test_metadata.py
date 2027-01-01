"""The integration's own files: quality_scale.yaml and the translations."""

import json
import re
from pathlib import Path

import pytest
import yaml

COMPONENT = Path(__file__).resolve().parents[2] / "custom_components" / "kestrel"
LANGUAGES = sorted((COMPONENT / "translations").glob("*.json"))


def _flat(strings, prefix=""):
    """{"a": {"b": "text"}} -> {"a.b": "text"}"""
    out = {}
    for key, value in strings.items():
        out |= _flat(value, f"{prefix}{key}.") if isinstance(value, dict) else {f"{prefix}{key}": value}
    return out


def _problems(strings, source):
    """What's wrong with a translation. A missing text isn't: Home Assistant shows that one in English."""
    out = []
    for key, text in _flat(strings).items():
        if key not in source:
            out.append(f"{key}: not a text Kestrel has (see strings.json)")
        elif not isinstance(text, str) or not text.strip():
            out.append(f"{key}: empty (leave it out to show it in English)")
        elif set(re.findall(r"{(.*?)}", text)) != set(re.findall(r"{(.*?)}", source[key])):
            out.append(f"{key}: its {{placeholders}} have to be the English text's")
    return out


def test_quality_scale_is_valid_yaml():
    """tools/check_quality_scale.py reads the file line by line, so it wouldn't notice."""
    rules = yaml.safe_load((COMPONENT / "quality_scale.yaml").read_text())["rules"]
    assert all(r["status"] in ("done", "todo", "exempt") for r in rules.values())
    assert all(r.get("comment") for r in rules.values() if r["status"] != "done")


def test_the_english_translation_is_the_source():
    """Home Assistant loads a custom integration's texts from translations/, never strings.json."""
    source = json.loads((COMPONENT / "strings.json").read_text())
    assert json.loads((COMPONENT / "translations" / "en.json").read_text()) == source


@pytest.mark.parametrize("path", LANGUAGES, ids=lambda p: p.stem)
def test_each_language_fits_the_english_texts(path):
    assert re.fullmatch(r"[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?", path.stem), "named like de.json or pt-BR.json"
    source = _flat(json.loads((COMPONENT / "strings.json").read_text()))
    assert _problems(json.loads(path.read_text(encoding="utf-8")), source) == []


def test_mistakes_in_a_translation_are_found():
    source = {"a.b": "Hello {name}", "a.c": "Bye"}
    assert _problems({"a": {"b": "Hallo {name}"}}, source) == []
    assert len(_problems({"a": {"b": "Hallo {naam}", "c": " ", "d": "x"}}, source)) == 3
