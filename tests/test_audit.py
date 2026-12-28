import pytest

from tracecrew.audit import check
from tracecrew.engine import Network
from tracecrew.trust import Rejected


@pytest.mark.parametrize("scenario,packets", [(None, 9), ("bad-work", 12),
                                               ("impersonation", 10), ("fake-reviews", 12)])
def test_sealed_snapshot_and_offline_verification(scenario, packets):
    n = Network(sandbox=scenario)
    job = n.run(n.create("database"))
    assert check(job)["packets"] == packets
    n.run(n.create("database"))
    assert n.store.snapshot(job["id"]) == job
    job["ledger"][0]["updated"] += 1
    with pytest.raises(Rejected, match="changed"):
        check(job)


def test_review_and_cancelled_snapshot():
    n = Network()
    assert check(n.run(n.create("unknown")))["verified_adjustments"] == 1
    t = n.create("database")
    n.stop(t)
    assert check(n.store.snapshot(t))["verified_adjustments"] == 0


def test_malformed_packets_do_not_change_task():
    n = Network()
    task = n.create("database")
    original = n.store.snapshot(task)
    for packet in ({}, {"body": []}, {"body": {"sender": []}}, {"body": {"sender": "unknown"}}):
        with pytest.raises(Rejected):
            n.submit(task, packet)
    assert n.store.snapshot(task) == original
