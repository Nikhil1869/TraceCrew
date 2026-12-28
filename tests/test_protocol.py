from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import Event, Thread

import pytest
from pydantic import ValidationError

from tracecrew.engine import Network
from tracecrew.intelligence import work
from tracecrew.protocol import evaluate, route, settle, signed
from tracecrew.store import Store
from tracecrew.trust import Agent, Identity, Policy, Rejected, authenticate, rank


def test_registration_and_unique_keys():
    s = Store(Policy(), None)
    key = Identity()
    a = Agent("new", "New", "Test", ("report",), ("submit:report",))
    s.register(a, key)
    p = next(x for x in s.profiles() if x["id"] == "new")
    assert p["public"] == key.public and len(p["fingerprint"]) == 64
    assert p["reputation"] == 50 and p["failures"] == p["completed"] == 0
    with pytest.raises(Rejected):
        s.register(a)
    with pytest.raises(Rejected):
        s.register(Agent("other", "Other", "Lab", (), ()), key)
    with pytest.raises(Rejected):
        s.register(Agent("another", "New", "Lab", (), ()))
    assert s.peers["new"].identity is key


@pytest.fixture
def active():
    n = Network()
    t = n.create("memory")
    j = n.store.get(t)
    return n, j, signed(n.store, j, "result", work("scout", j["assignment"]["input"]))


@pytest.mark.parametrize("key", ["payload", "stage", "task", "recipient", "sender", "attempt", "nonce", "input_digest"])
def test_signature_integrity(active, key):
    n, j, packet = active
    public = n.store.peers["scout"].identity.public
    assert authenticate(packet, public)["task"] == j["id"]
    packet["body"][key] = "changed"
    with pytest.raises(Rejected):
        n.submit(j["id"], packet)
    assert not n.store.snapshot(j["id"])["ledger"]


@pytest.mark.parametrize("key", ["stage", "task", "recipient", "attempt", "input_digest", "kind"])
def test_valid_signature_wrong_assignment(active, key):
    n, j, packet = active
    changed = n.store.peers["scout"].sign({**packet["body"], key: "elsewhere"})
    with pytest.raises(Rejected, match="assignment"):
        n.submit(j["id"], changed)


def test_permission_and_unassigned_agent(active):
    n, j, packet = active
    s = n.store
    with pytest.raises(Rejected, match="permission"):
        n.submit(j["id"], s.peers["atlas"].sign({**packet["body"], "sender": "atlas"}))
    n.submit(j["id"], packet)
    job = s.get(j["id"])
    assert job["assignment"]["agent"] == "birch"
    spoof = s.peers["atlas"].sign({**route(job, "result"), "sender": "atlas", "payload": {}})
    with pytest.raises(Rejected, match="assignment"):
        n.submit(j["id"], spoof)


def test_nonce_replay_and_idempotency(active):
    n, j, packet = active
    n.submit(j["id"], packet)
    with pytest.raises(Rejected, match="Replay"):
        n.submit(j["id"], packet)
    assert len(n.store.snapshot(j["id"])["ledger"]) == 1
    a = n.create("memory", request_key="abc")
    assert n.create("memory", request_key="abc") == a
    with pytest.raises(Rejected):
        n.create("database", request_key="abc")


def test_self_review_and_no_work(active):
    n, j, packet = active
    s = n.store
    with pytest.raises(Rejected, match="Self-review"), s.transaction():
        settle(s, j, packet)
    with pytest.raises(Rejected, match="No authenticated work"), s.transaction():
        settle(s, j, signed(s, j, "review", {"outcome": "verified"}))


def test_duplicate_reward_and_fabricated_verdict(active):
    n, j, packet = active
    s = n.store
    n.submit(j["id"], packet)
    j["assignment"]["result"] = packet["body"]["payload"]
    verdict = evaluate(s, j, j["assignment"]["result"])
    with pytest.raises(Rejected, match="Already scored"), s.transaction():
        settle(s, j, signed(s, j, "review", verdict))
    with pytest.raises(Rejected, match="independent"), s.transaction():
        settle(s, j, signed(s, j, "review", {**verdict, "outcome": "incorrect"}))
    assert len(s.snapshot(j["id"])["ledger"]) == 1


def test_transaction_rolls_back_every_side_effect(active, monkeypatch):
    n, j, packet = active
    before = n.store.snapshot(j["id"])
    with monkeypatch.context() as patch:
        def interrupted(*args):
            raise RuntimeError("interrupt after scoring")
        patch.setattr(n, "_advance", interrupted)
        with pytest.raises(RuntimeError):
            n.submit(j["id"], packet)
    assert n.store.snapshot(j["id"]) == before
    n.submit(j["id"], packet)  # nonce was rolled back too
    assert n.store.db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert not n.store.db.execute("PRAGMA foreign_key_check").fetchall()


def test_concurrent_scoring_and_cap():
    n = Network()
    ids = [n.create("upstream") for _ in range(16)]
    with ThreadPoolExecutor(8) as pool:
        jobs = list(pool.map(n.run, ids))
    assert all(j["status"] == "completed" and len(j["ledger"]) == 3 for j in jobs)
    scout = next(a for a in n.store.profiles(True) if a["id"] == "scout")
    assert scout["completed"] == 16 and scout["reputation"] == 100
    assert [e["updated"] for e in scout["history"]] == [min(50 + 5 * i, 100) for i in range(1, 17)]


def test_cancel_during_computation_rejects_late_result(active, monkeypatch):
    n, j, packet = active
    entered, release = Event(), Event()

    def blocked(stage, payload):
        entered.set()
        assert release.wait(5)
        return work(stage, payload)

    monkeypatch.setattr("tracecrew.peers.work", blocked)
    thread = Thread(target=n.run, args=(j["id"],))
    thread.start()
    try:
        assert entered.wait(5)
        assert n.stop(j["id"])["status"] == "cancelled"
        stopped = n.store.snapshot(j["id"])
    finally:
        release.set()
        thread.join(5)
    assert not thread.is_alive()
    n.stop(j["id"])
    with pytest.raises(Rejected, match="cancelled"):
        n.submit(j["id"], packet)
    assert n.store.snapshot(j["id"]) == stopped
    assert not stopped["ledger"] and not stopped["report"] and stopped["assignment"] is None


def test_discovery_filters_and_ranks():
    pool = Store(Policy(), None).profiles()
    agents = {a["id"]: a for a in pool}
    agents["atlas"]["reputation"] = 19
    agents["cirrus"]["permissions"] = []
    agents["birch"]["failures"] = 1
    original = deepcopy(pool)
    r = rank(pool, "analyse", "database", Policy())
    reasons = {a["agent"]: str(a["reasons"]) for a in r["candidates"]}
    assert r["selected"] == "delta" and pool == original
    assert "offline" in reasons["echo"] and "threshold" in reasons["atlas"]
    assert "permission" in reasons["cirrus"] and "capability" in reasons["scout"]
    assert rank(pool, "analyse", "memory", Policy())["selected"] == "birch"


def test_policy_validation():
    with pytest.raises(ValidationError):
        Policy(initial=102)
    with pytest.raises(ValidationError):
        Policy(penality=5)
