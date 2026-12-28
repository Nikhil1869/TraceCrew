"""Scout, multinomial Naive Bayes analyst and independent evidence checks."""
import json
import math
import re
from collections import Counter
from pathlib import Path

from .incidents import BOOKS

TRAIN = json.loads(Path(__file__).with_name("training.json").read_text(encoding="utf-8"))


def tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


class Classifier:
    """Laplace smoothing, empirical priors, binary term counts at inference."""

    def __init__(self, corpus: dict[str, list[str]]):
        counts = {k: Counter(tokens(" ".join(rows))) for k, rows in corpus.items()}
        self.vocab = set().union(*counts.values())
        total = sum(map(len, corpus.values()))
        self.priors = {k: math.log(len(rows) / total) for k, rows in corpus.items()}
        self.weights = {
            k: {t: math.log((c[t] + 1) / (c.total() + len(self.vocab))) for t in self.vocab}
            for k, c in counts.items()
        }

    def predict(self, text: str) -> dict:
        terms = sorted(set(tokens(text)) & self.vocab)
        scores = {k: self.priors[k] + sum(w[t] for t in terms) for k, w in self.weights.items()}
        best, runner, *_ = sorted(scores, key=scores.get, reverse=True)
        z = sum(math.exp(s - scores[best]) for s in scores.values())
        contributions = {t: round(self.weights[best][t] - self.weights[runner][t], 3) for t in terms}
        return {"category": best, "confidence": round(1 / z, 5), "runner_up": runner,
                "log_odds_by_term": contributions}


MODEL = Classifier(TRAIN)
# Independent operational indicators, never used to fit or score the classifier.
INDICATORS = {
    "database": r"\b(pool|postgres|sql|connections?|database)\b",
    "upstream": r"\b(upstream|504|gateway|rpc|deadline|proxy)\b",
    "memory": r"\b(oom(?:killed)?|heap|memory|rss|allocation)\b",
}
# Category words alone (e.g. a database schema error) do not establish a failure mode.
SYMPTOMS = {
    "database": r"\b(exhausted|saturated|no idle|capacity|too many|slots|acquire|checkout|limit)\b",
    "upstream": r"\b(504|timeout|timed out|deadline|slow)\b",
    "memory": r"\b(oom(?:killed)?|out of memory|pressure|exhausted|allocation failed|limit)\b",
}


def indicators(text: str) -> dict:
    return {k: sorted(set(matches)) for k, pattern in INDICATORS.items()
            if (matches := re.findall(pattern, text.lower()))}


def scout(lines: list[str]) -> dict:
    evidence = []
    for i, line in enumerate(lines, 1):
        parts = line.split(maxsplit=3)
        if len(parts) == 4 and parts[1] in {"ERROR", "FATAL"}:
            evidence.append({"line": i, "time": parts[0], "service": parts[2], "message": parts[3]})
    bursts = Counter(e["service"] for e in evidence)
    affected = sorted(s for s, n in bursts.items() if n >= 2)
    evidence = [e for e in evidence if e["service"] in affected]
    signals = indicators(" ".join(e["message"] for e in evidence))
    return {"services": affected, "counts": dict(bursts), "evidence": evidence,
            "specialty": next(iter(signals)) if len(signals) == 1 else "general"}


def evidence_text(facts: dict) -> str:
    return " ".join(e["message"] for e in facts["evidence"])


def work(stage: str, payload: dict) -> dict:
    if stage == "scout":
        return scout(payload["logs"])
    if stage == "analyse":
        return MODEL.predict(evidence_text(payload))
    diagnosis = payload["diagnosis"]
    return {"services": payload["facts"]["services"], "evidence": payload["facts"]["evidence"],
            "diagnosis": diagnosis, "runbook": BOOKS[diagnosis["category"]], "mode": "advisory only"}


def verify(stage: str, payload: dict, result: dict, threshold: float) -> tuple[str, str]:
    if stage == "scout":
        if result != scout(payload["logs"]):
            return "incorrect", "Extracted evidence does not match the source lines"
        if not result["services"]:
            return "review", "No repeated service errors"
        return "verified", "Source line numbers, service counts and evidence agree"
    if stage == "analyse":
        text = evidence_text(payload)
        signals = indicators(text)
        baseline = MODEL.predict(text)
        if len(signals) > 1:
            return "review", f"Conflicting incident indicators {signals}"
        if baseline["confidence"] < threshold or len(baseline["log_odds_by_term"]) < 2:
            return "review", "Insufficient model confidence or known terms"
        if not signals or baseline["category"] not in signals:
            return "review", "Model lacks independent corroboration"
        category = baseline["category"]
        for service in payload["services"]:
            messages = " ".join(e["message"] for e in payload["evidence"] if e["service"] == service)
            if category not in indicators(messages) or not re.search(SYMPTOMS[category], messages, re.I):
                return "review", f"Insufficient symptom evidence for {service}"
        if result.get("category") != category:
            return "incorrect", f"Diagnosis conflicts with independent evidence {signals}"
        if result != baseline:
            return "incorrect", "Prediction details differ from recomputed model scores"
        return "verified", f"Model agrees with independent indicators {signals}"
    if result != work("report", payload):
        return "incorrect", "Report does not preserve evidence or match approved runbook"
    return "verified", "Diagnosis, cited evidence and local runbook match"
