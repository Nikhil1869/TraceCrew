"""Offline evidence checks. Embedded public keys prove internal consistency only."""
from .intelligence import verify
from .trust import Policy, Rejected, authenticate, digest


def require(condition: bool, message: str) -> None:
    if not condition:
        raise Rejected(message)


def check(snapshot: dict) -> dict:
    data = dict(snapshot)
    keys = {a["id"]: a["public"] for a in data["agents"]}
    seal = authenticate(data.pop("seal"), keys["control"])
    require(seal["digest"] == digest(data) and seal["task"] == data["id"], "Snapshot changed")
    policy = Policy.model_validate(data["policy"])
    seen = set()
    pending = {}
    scores = []
    previous = 0
    for event in data["events"]:
        require(event["seq"] > previous, "Event order invalid")
        previous = event["seq"]
        if "packet" not in event:
            continue
        packet = event["packet"]
        body = packet["body"]
        sender = body["sender"]
        if event["kind"] == "probe":
            # Independently confirm which synthetic key signed the test input.
            authenticate(packet, keys[event["actor"]])
            if sender != event["actor"]:
                try:
                    authenticate(packet, keys[sender])
                except Rejected:
                    pass
                else:
                    raise Rejected("Unexpectedly valid identity claim")
        else:
            authenticate(packet, keys[sender])
        require(body["task"] == data["id"] and body["nonce"] not in seen, "Wrong task or replay")
        seen.add(body["nonce"])
        if event["kind"] == "probe":
            continue
        key = (body["stage"], body["attempt"])
        payload = body["payload"]
        if body["kind"] == "delegate":
            require(key not in pending and body["input_digest"] == digest(payload), "Bad input")
            pending[key] = {"agent": body["recipient"], "input": payload}
            continue
        a = pending[key]
        require(body["input_digest"] == digest(a["input"]) and body["recipient"] == "control",
                "Wrong destination or assignment")
        if body["kind"] == "result":
            require(sender == a["agent"] and "result" not in a, "Unassigned or duplicate result")
            a["result"] = payload
            continue
        require(sender == "judge" and body["kind"] == "review" and sender != a["agent"],
                "Invalid reviewer")
        outcome, reason = verify(key[0], a["input"], a["result"], policy.confidence)
        require(payload == {"subject": a["agent"], "outcome": outcome, "reason": reason,
                            "result_digest": digest(a["result"])}, "Verdict mismatch")
        if outcome != "review":
            scores.append((*key, a["agent"], outcome, reason))
        if key[0] == "report" and outcome == "verified":
            require(data["report"] == a["result"], "Report differs from signed result")
        del pending[key]
    require(len(scores) == len(data["ledger"]), "Missing or extra adjustment")
    for score, entry in zip(scores, data["ledger"]):
        require(score == tuple(entry[k] for k in ("stage", "attempt", "agent", "outcome", "reason")),
                "Ledger disagrees with verified work")
        delta = policy.reward if entry["outcome"] == "verified" else -policy.penalty
        target = max(policy.minimum, min(policy.maximum, entry["previous"] + delta))
        require(entry["updated"] == target, "Incorrect reputation delta")
    require(data["events"][-1]["kind"] == data["status"], "Terminal status mismatch")
    require((data["status"] == "completed") == bool(data["report"]), "Publication mismatch")
    return {"task": data["id"], "status": data["status"], "packets": len(seen),
            "verified_adjustments": len(scores), "snapshot": "consistent"}
