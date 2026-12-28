"""Synthetic log fixtures and local, read-only operational knowledge."""
from typing import Literal

Incident = Literal["database", "upstream", "memory", "unknown", "ambiguous", "weak"]
Scenario = Literal["impersonation", "fake-reviews", "bad-work"]

SAMPLES = {
    "database": ("checkout", "SQL pool exhausted on checkout", "no idle database connections available"),
    "upstream": ("gateway", "upstream deadline exceeded on billing RPC", "gateway returned 504 awaiting headers"),
    "memory": ("indexer", "container OOMKilled under pressure", "heap allocation failed with rising RSS"),
    "unknown": ("dispatch", "parcel routing checksum drift", "invalid delivery zone manifest"),
    "ambiguous": ("orders", "database pool exhausted", "upstream gateway timeout 504"),
    "weak": ("billing", "slow operation", "timeout"),
}


def logs_for(name: str) -> list[str]:
    service, first, second = SAMPLES[name]
    return [
        "12:00:00 INFO auth health check passed",
        f"12:00:01 INFO {service} request received",
        f"12:00:02 ERROR {service} {first}",
        "12:00:03 INFO monitor heartbeat ok",
        f"12:00:04 ERROR {service} {second}",
        f"12:00:05 ERROR {service} {first}",
    ]


BOOKS = {
    "database": {
        "reference": "DB-01 / Connection exhaustion",
        "checks": [
            "Compare checked-out connections and waiters with the configured pool limit.",
            "Inspect long transactions and missing release paths before changing capacity.",
        ],
        "confirm": "Waiters rise while idle connections approach zero.",
    },
    "upstream": {
        "reference": "NET-02 / Upstream latency",
        "checks": [
            "Correlate gateway 504 timestamps with downstream request traces.",
            "Compare dependency p99 latency with caller deadlines and inspect retry volume.",
        ],
        "confirm": "Dependency response times exceed the caller deadline.",
    },
    "memory": {
        "reference": "MEM-03 / Memory pressure",
        "checks": [
            "Compare resident memory with the container limit around the failure.",
            "Inspect termination reasons and heap growth across garbage collections.",
        ],
        "confirm": "Memory approaches the limit before allocation failures or an OOM termination.",
    },
}
