"""Local actors receive public candidate data and own one signing identity."""
from dataclasses import dataclass

from .incidents import BOOKS
from .intelligence import work
from .trust import Agent, Identity, Policy, Rejected, digest, rank


@dataclass(frozen=True)
class Peer:
    profile: Agent
    identity: Identity

    def discover(self, candidates: list[dict], stage: str, specialty: str,
                 policy: Policy, excluded: tuple) -> dict:
        if f"delegate:{stage}" not in self.profile.permissions:
            raise Rejected("Peer cannot issue this delegation")
        return rank(candidates, stage, specialty, policy, excluded)

    def sign(self, body: dict) -> dict:
        if body["sender"] != self.profile.id:
            raise Rejected("Cannot sign for another identity")
        return self.identity.sign(body)

    def compute(self, stage: str, payload: dict) -> dict:
        return work(stage, payload)

    def reply(self, address: dict, payload: dict) -> dict:
        stage = address["stage"]
        if stage not in self.profile.capabilities or digest(payload) != address["input_digest"]:
            raise Rejected("Unsupported stage or changed input")
        result = self.compute(stage, payload)
        return self.sign({**address, "payload": result})


class FaultyAnalyst(Peer):
    """Only instantiated in the isolated bad-work experiment."""

    def compute(self, stage: str, payload: dict) -> dict:
        result = super().compute(stage, payload)
        wrong = next(k for k in BOOKS if k != result["category"])
        return {**result, "category": wrong}
