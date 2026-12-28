"""Local trust boundary. Only the operator provisions identities and grants."""
import hashlib
import json
from dataclasses import dataclass
from uuid import uuid4

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from pydantic import BaseModel, ConfigDict, Field, model_validator


class Policy(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    minimum: int = Field(0, ge=0)
    maximum: int = Field(100, ge=1, le=10000)
    initial: int = 50
    eligible: int = 20
    reward: int = Field(5, ge=0, le=1000)
    penalty: int = Field(20, ge=0, le=1000)
    specialty_bonus: int = Field(12, ge=0, le=100)
    failure_cost: int = Field(3, ge=0, le=100)
    retries: int = Field(2, ge=0, le=5)
    confidence: float = Field(.85, ge=0, le=1)

    @model_validator(mode="after")
    def check_range(self):
        if not (self.minimum <= self.initial <= self.maximum and
                self.minimum <= self.eligible <= self.maximum):
            raise ValueError("Initial and eligibility scores must lie inside the score bounds")
        return self


class Rejected(ValueError):
    """A protocol failure carries no reputation consequence."""


def canonical(data: dict) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def digest(data: dict) -> str:
    return hashlib.sha256(canonical(data)).hexdigest()


@dataclass(frozen=True)
class Agent:
    id: str
    name: str
    owner: str
    capabilities: tuple[str, ...]
    permissions: tuple[str, ...]
    specialty: str = "general"
    available: bool = True


class Identity:
    def __init__(self):
        self._key = Ed25519PrivateKey.generate()
        self.public = self._key.public_key().public_bytes_raw().hex()

    def sign(self, body: dict) -> dict:
        message = {**body, "nonce": uuid4().hex}
        return {"body": message, "signature": self._key.sign(canonical(message)).hex()}


def authenticate(packet: dict, public: str) -> dict:
    try:
        body = packet["body"]
        key = Ed25519PublicKey.from_public_bytes(bytes.fromhex(public))
        key.verify(bytes.fromhex(packet["signature"]), canonical(body))
        if not isinstance(body.get("nonce"), str) or len(body["nonce"]) != 32:
            raise Rejected("Invalid nonce")
        return body
    except (InvalidSignature, KeyError, TypeError, ValueError, AttributeError) as error:
        raise Rejected("Invalid signature or malformed envelope for claimed identity") from error


def rank(pool: list[dict], stage: str, specialty: str, policy: Policy,
         excluded: tuple = ()) -> dict:
    rows = []
    for a in pool:
        reasons = []
        if stage not in a["capabilities"]:
            reasons.append(f"missing capability {stage}")
        if f"submit:{stage}" not in a["permissions"]:
            reasons.append(f"missing permission submit:{stage}")
        next_stage = {"scout": "analyse", "analyse": "report"}.get(stage)
        if next_stage and f"delegate:{next_stage}" not in a["permissions"]:
            reasons.append(f"cannot delegate {next_stage}")
        if not a["available"]:
            reasons.append("offline")
        if a["reputation"] < policy.eligible:
            reasons.append("below reputation threshold")
        if a["id"] in excluded:
            reasons.append("already failed this stage")
        bonus = policy.specialty_bonus if a["specialty"] == specialty else 0
        cost = policy.failure_cost * a["failures"]
        rows.append({"agent": a["id"], "reputation": a["reputation"], "bonus": bonus,
                     "failure_cost": cost, "reasons": reasons,
                     "score": None if reasons else a["reputation"] + bonus - cost})
    rows.sort(key=lambda r: (bool(r["reasons"]), -(r["score"] or 0), r["agent"]))
    winner = next((r for r in rows if not r["reasons"]), None)
    return {"stage": stage, "specialty": specialty, "candidates": rows,
            "selected": winner["agent"] if winner else None,
            "reason": (f"{winner['agent']} leads eligible partners with {winner['score']} "
                       "(reputation + specialty bonus - failure cost, ties by ID)"
                       if winner else "No eligible partner remains")}


def replay(pool: list[dict], stage: str, specialty: str, policy: Policy,
           responsible: str, new_score: int) -> dict:
    before = rank(pool, stage, specialty, policy)
    previous = next(a["reputation"] for a in pool if a["id"] == responsible)
    revised = [{**a, "reputation": new_score} if a["id"] == responsible else a for a in pool]
    after = rank(revised, stage, specialty, policy)
    changed = before["selected"] != after["selected"]
    return {"agent": responsible, "previous_reputation": previous, "updated_reputation": new_score,
            "before": before, "after": after, "changed": changed,
            "explanation": "Only reputation changed. Failure counts and membership held fixed. "
                           "No retry exclusions. " + after["reason"]}


def roster() -> list[Agent]:
    analysts = ("submit:analyse", "delegate:report")
    writers = ("submit:report",)
    return [
        Agent("control", "Coordinator", "Cedar Ops", ("coordinate",), ("delegate:scout",)),
        Agent("judge", "Verifier", "Elm Assurance", ("verify",), ("review",)),
        Agent("scout", "Scout", "Pine Observability", ("scout",), ("submit:scout", "delegate:analyse")),
        Agent("atlas", "Atlas", "Cobalt Data", ("analyse",), analysts, "database"),
        Agent("birch", "Birch", "Fjord Compute", ("analyse",), analysts, "memory"),
        Agent("cirrus", "Cirrus", "Cloudline", ("analyse",), analysts, "upstream"),
        Agent("delta", "Delta", "Amber Labs", ("analyse",), analysts),
        Agent("echo", "Echo", "Vale Systems", ("analyse",), analysts, "database", False),
        Agent("folio", "Folio", "Citrus DBA", ("report",), writers, "database"),
        Agent("guide", "Guide", "Maple SRE", ("report",), writers, "upstream"),
        Agent("helix", "Helix", "Lime Runtime", ("report",), writers, "memory"),
    ]
