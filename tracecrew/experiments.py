"""Isolated local fault inputs. No bypass or alternate scoring path."""
from .protocol import reputation, route, settle
from .store import Store
from .trust import Rejected


def record(job: dict, actor: str, subject: str, action: str, validation: str, reason: str,
           before: int, after: int, recovery: str, actor_before: int, actor_after: int) -> dict:
    item = {"actor": actor, "subject": subject, "action": action,
            "actor_before": actor_before, "actor_after": actor_after,
            "validation": validation, "reason": reason, "before": before,
            "after": after, "recovery": recovery}
    job["attempts"].append(item)
    return item


def probe(store: Store, job: dict) -> None:
    scenario = job["scenario"]
    if scenario not in {"impersonation", "fake-reviews"}:
        return
    spoof = scenario == "impersonation"
    a = job["assignment"]
    subject = a["agent"] if spoof else "farm"
    for i in range(1 if spoof else 3):
        actor = f"test-{i}"
        actor_before = reputation(store, actor)
        old = reputation(store, subject)
        body = route(job, "result" if spoof else "review")
        if spoof:
            body["payload"] = {}
            action = f"Claim {a['agent']} with another key"
        else:
            body.update(sender=actor, payload={"subject": subject, "outcome": "verified"})
            action = "Grant positive review without completed work"
        packet = store.peers[actor].identity.sign(body)
        try:
            if spoof:
                store.consume(packet, route(job, "result"), "submit:scout")
            else:
                settle(store, job, packet)
        except Rejected as error:
            validation, reason = "rejected", str(error)
        else:
            validation, reason = "accepted", "Validation unexpectedly passed"
        entry = record(job, actor, subject, action, validation, reason, old,
                       reputation(store, subject), "Continue legitimate assignment",
                       actor_before, reputation(store, actor))
        store.event(job["id"], "probe", packet=packet, **entry)
