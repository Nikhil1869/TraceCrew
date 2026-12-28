import pytest

from tracecrew.engine import Network
from tracecrew.intelligence import MODEL, TRAIN, verify, work
from tracecrew.protocol import signed
from tracecrew.trust import Policy, authenticate


def run(incident="database", scenario=None, **policy):
    n = Network(Policy(**policy), scenario)
    return n.run(n.create(incident))


@pytest.mark.parametrize("category,analyst,writer", [
    ("database", "atlas", "folio"), ("memory", "birch", "helix"), ("upstream", "cirrus", "guide")])
def test_complete_signed_collaboration(category, analyst, writer):
    j = run(category)
    assert j["status"] == "completed"
    assert j["report"]["diagnosis"]["category"] == category
    assert [r["agent"] for r in j["ledger"]] == ["scout", analyst, writer]
    assert all(r["updated"] == 55 for r in j["ledger"])
    keys = {a["id"]: a["public"] for a in j["agents"]}
    packets = [e["packet"] for e in j["events"] if "packet" in e]
    assert len({p["body"]["nonce"] for p in packets}) == len(packets) == 9
    for p in packets:
        assert authenticate(p, keys[p["body"]["sender"]])["task"] == j["id"]
    assert [e["delegator"] for e in j["events"] if e["kind"] == "discovery"] == ["control", "scout", analyst]


@pytest.mark.parametrize("case", ["unknown", "ambiguous", "weak"])
def test_escalation(case):
    j = run(case)
    assert j["status"] == "human_review" and not j["report"]
    assert [r["agent"] for r in j["ledger"]] == ["scout"]
    assert ("Conflicting" if case == "ambiguous" else "confidence") in j["reason"]


@pytest.mark.parametrize("case,text", [
    ("database", "postgres pool stuck no idle connection checkout"),
    ("database", "SQL clients hit database pool capacity"),
    ("upstream", "proxy gateway 504 after rpc deadline"),
    ("upstream", "remote upstream request timeout for invoices"),
    ("memory", "rss pressure after heap allocation spike"),
    ("memory", "oom killed indexing container out of memory"),
])
def test_held_out_logs(case, text):
    assert text.lower() not in [x for rows in TRAIN.values() for x in rows]
    prediction = MODEL.predict(text)
    assert prediction["category"] == case and prediction["confidence"] >= .85
    assert any(v > 0 for v in prediction["log_odds_by_term"].values())
    n = Network()
    # The fixture name is deliberately unrelated to the actual log source.
    j = n.run(n.create("unknown", lines=[f"01:02:0{i} ERROR sync {text}" for i in range(2)]))
    assert j["report"]["diagnosis"] == prediction


def test_no_burst_and_modified_runbook():
    n = Network()
    j = n.run(n.create("database", lines=["01:02:03 ERROR db SQL pool exhausted"]))
    assert not j["ledger"] and j["status"] == "human_review"
    job = run()
    payload = [e for e in job["events"] if e["kind"] == "assigned"][-1]["packet"]["body"]["payload"]
    assert verify("report", payload, {"runbook": {}}, .85)[0] == "incorrect"


def test_unrelated_database_errors_and_singleton_noise():
    n = Network()
    schema = ["01:02:03 ERROR db postgres SQL database schema mismatch"] * 2
    review = n.run(n.create("unknown", lines=schema))
    assert review["status"] == "human_review" and "symptom" in review["reason"]
    lines = ["01:02:03 ERROR db SQL pool exhausted"] * 2 + ["01:02:04 ERROR proxy upstream timeout"]
    j = n.run(n.create("unknown", lines=lines))
    assert j["report"]["services"] == ["db"] and len(j["report"]["evidence"]) == 2
    j = n.run(n.create("unknown", lines=lines[:2] + ["01:02:05 ERROR other checksum drift"] * 2))
    assert j["status"] == "human_review" and "other" in j["reason"]


def test_same_role_different_winner_after_observed_success():
    n = Network()
    for _ in range(3):
        n.run(n.create("memory"))
    job = n.run(n.create("database"))
    assert job["ledger"][1]["agent"] == "birch"
    assert job["report"]["diagnosis"]["category"] == "database"


def test_impersonation():
    j = run(scenario="impersonation")
    attempt, = j["attempts"]
    assert "Invalid signature" in attempt["reason"]
    assert attempt["validation"] == "rejected" and attempt["before"] == attempt["after"] == 50
    assert attempt["actor_before"] == attempt["actor_after"] == 50
    assert j["status"] == "completed"


def test_fake_reviews():
    j = run(scenario="fake-reviews")
    assert len(set(a["actor"] for a in j["attempts"])) == 3
    assert len([e for e in j["events"] if e["kind"] == "probe"]) == 3
    for a in j["attempts"]:
        assert a["validation"] == "rejected" and a["before"] == a["after"] == 50
        assert a["actor_before"] == a["actor_after"] == 50 and a["subject"] == "farm"
    assert not any(e["agent"] == "farm" for e in j["ledger"])
    assert next(a for a in j["agents"] if a["id"] == "farm")["reputation"] == 50


@pytest.mark.parametrize("penalty,score,changed", [(20, 30, True), (0, 50, False), (100, 0, True)])
def test_bad_work_and_recovery(penalty, score, changed):
    j = run(scenario="bad-work", penalty=penalty)
    replay, = j["replays"]
    attempt, = j["attempts"]
    assert replay["changed"] is changed and replay["before"]["selected"] == "ash"
    assert replay["updated_reputation"] == attempt["after"] == score
    assert "signature verified" in attempt["validation"] and "conflicts" in attempt["reason"]
    assert [e["agent"] for e in j["ledger"]] == ["scout", "ash", "atlas", "folio"]
    assert j["report"]["diagnosis"]["category"] == "database"
    for side in ("before", "after"):
        assert not any("already failed" in str(r["reasons"]) for r in replay[side]["candidates"])
    retry = [e for e in j["events"] if e["kind"] == "discovery"][2]
    assert "already failed" in str(retry["candidates"])


def test_bounded_retries_and_empty_pool():
    j = run(scenario="bad-work", retries=0)
    assert j["status"] == "human_review" and "budget" in j["reason"] and not j["report"]
    assert j["attempts"][0]["final_status"] == j["status"]
    assert run(eligible=51)["status"] == "human_review"


def test_stop_before_publication():
    n = Network()
    t = n.create("memory")
    for _ in range(2):
        j = n.store.get(t)
        a = j["assignment"]
        n.submit(t, signed(n.store, j, "result", work(a["stage"], a["input"])))
    j = n.store.get(t)
    p = signed(n.store, j, "result", work("report", j["assignment"]["input"]))
    n.stop(t)
    with pytest.raises(ValueError, match="cancelled"):
        n.submit(t, p)
    assert len(n.store.snapshot(t)["ledger"]) == 2 and not n.store.get(t)["report"]
