"""Assignment-bound signed messages and the single reputation write path."""
from .intelligence import verify
from .store import Store
from .trust import Rejected, digest


def route(job: dict, kind: str) -> dict:
    a = job["assignment"]
    sender, recipient = {
        "delegate": (a["delegator"], a["agent"]),
        "result": (a["agent"], "control"),
        "review": ("judge", "control"),
    }[kind]
    return {"task": job["id"], "stage": a["stage"], "attempt": a["attempt"],
            "kind": kind, "sender": sender, "recipient": recipient,
            "input_digest": digest(a["input"])}


def signed(store: Store, job: dict, kind: str, payload: dict) -> dict:
    body = route(job, kind)
    return store.peers[body["sender"]].sign({**body, "payload": payload})


def evaluate(store: Store, job: dict, result: dict) -> dict:
    a = job["assignment"]
    outcome, reason = verify(a["stage"], a["input"], result, store.policy.confidence)
    return {"subject": a["agent"], "outcome": outcome, "reason": reason,
            "result_digest": digest(result)}


def reputation(store: Store, agent: str) -> int:
    return store.db.execute("SELECT reputation FROM agents WHERE id=?", (agent,)).fetchone()[0]


def settle(store: Store, job: dict, packet: dict) -> dict:
    """Caller holds transaction. A signed review is necessary but insufficient."""
    a = job["assignment"]
    target = a["agent"]
    if packet["body"]["sender"] == target:
        raise Rejected("Self-review prohibited")
    verdict = store.consume(packet, route(job, "review"), "review")
    if "result" not in a:
        raise Rejected("No authenticated work to review")
    if verdict != evaluate(store, job, a["result"]):
        raise Rejected("Review does not match independent verification")
    key = (job["id"], a["stage"], a["attempt"])
    if store.db.execute("SELECT 1 FROM ledger WHERE task=? AND stage=? AND attempt=?", key).fetchone():
        raise Rejected("Already scored this attempt")
    store.event(job["id"], "verification", packet=packet, **verdict)
    old = new = reputation(store, target)
    if verdict["outcome"] != "review":
        policy = store.policy
        delta = policy.reward if verdict["outcome"] == "verified" else -policy.penalty
        new = min(policy.maximum, max(policy.minimum, old + delta))
        store.db.execute("INSERT INTO ledger VALUES(?,?,?,?,?,?,?,?,?)",
                         (*key, target, packet["body"]["sender"], verdict["outcome"],
                          old, new, verdict["reason"]))
        store.db.execute("UPDATE agents SET reputation=? WHERE id=?", (new, target))
        store.event(job["id"], "reputation", agent=target, previous=old, updated=new,
                    reason=verdict["reason"])
    return {**verdict, "before": old, "after": new}
