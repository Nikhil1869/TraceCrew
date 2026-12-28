"""Executable links between the demo, CLI and saved evidence."""
import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

from tracecrew.audit import check

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("case", ["teamwork", "impersonation", "fake-reviews", "bad-work", "no-penalty"])
def test_recordings(case):
    data = json.loads((ROOT / "evidence" / f"{case}.json").read_text(encoding="utf-8"))
    assert check(data)["status"] == "completed"
    assert data["report"]["diagnosis"]["category"] == "database"
    if case in ("bad-work", "no-penalty"):
        assert data["replays"][0]["changed"] == (case == "bad-work")
        assert data["attempts"][0]["recovery"] == "Reassigned to atlas"
    elif case != "teamwork":
        assert all(a["validation"] == "rejected" and a["before"] == a["after"] for a in data["attempts"])


def test_judge_material():
    demo = (ROOT / "Demo.html").read_text(encoding="utf-8")
    assert demo.count("<article hidden>") == 6 and "http://" not in demo and "https://" not in demo
    assert (ROOT / "docs/Design.pdf").read_bytes().count(b"/Type /Page ") == 1
    guide = (ROOT / "docs/INTERVIEW.md").read_text(encoding="utf-8")
    assert len(re.findall(r"^### \d+\.", guide, re.M)) == 25
    for path in re.findall(r"\]\(([^)]+)\)", (ROOT / "README.md").read_text(encoding="utf-8")):
        if not path.startswith("http"):
            assert (ROOT / path).is_file()


@pytest.mark.parametrize("case", ["impersonation", "fake-reviews", "bad-work"])
def test_independent_cli(case, tmp_path):
    path = tmp_path / "report.json"
    command = [sys.executable, "-m", "tracecrew"]
    subprocess.run([*command, "attack", case, "--out", str(path)],
                   check=True, capture_output=True, cwd=ROOT, timeout=30)
    job = json.loads(path.read_text(encoding="utf-8"))
    assert check(job)["status"] == "completed" and job["scenario"] == case
    assert len(job["attempts"]) == (3 if case == "fake-reviews" else 1)
