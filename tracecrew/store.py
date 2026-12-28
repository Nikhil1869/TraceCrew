"""Session-scoped SQLite. A single writer lock also linearizes emergency stop."""
import hashlib
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from threading import RLock
from typing import Iterator

from .peers import FaultyAnalyst, Peer
from .trust import Agent, Identity, Policy, Rejected, authenticate, digest, roster

SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE agents(
    id TEXT PRIMARY KEY, name TEXT UNIQUE, owner TEXT, capabilities TEXT, permissions TEXT,
    specialty TEXT, available INTEGER, public TEXT UNIQUE, reputation INTEGER NOT NULL
);
CREATE TABLE tasks(id TEXT PRIMARY KEY, request_key TEXT UNIQUE, state TEXT NOT NULL);
CREATE TABLE snapshots(task TEXT PRIMARY KEY REFERENCES tasks, data TEXT NOT NULL);
CREATE TABLE nonces(sender TEXT REFERENCES agents, nonce TEXT, PRIMARY KEY(sender,nonce));
CREATE TABLE ledger(
    task TEXT REFERENCES tasks, stage TEXT, attempt INTEGER, agent TEXT REFERENCES agents,
    reviewer TEXT REFERENCES agents, outcome TEXT, previous INTEGER, updated INTEGER, reason TEXT,
    PRIMARY KEY(task,stage,attempt), CHECK(agent <> reviewer),
    CHECK(outcome IN ('verified','incorrect'))
);
CREATE TABLE events(seq INTEGER PRIMARY KEY, task TEXT REFERENCES tasks, time TEXT, kind TEXT, data TEXT);
CREATE INDEX task_events ON events(task,seq);
"""


class Store:
    def __init__(self, policy: Policy, sandbox: str | None):
        self.policy = policy
        self.lock = RLock()
        self.db = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)
        self.peers: dict[str, Peer] = {}
        for agent in roster():
            self.register(agent)
        if sandbox in {"fake-reviews", "impersonation"}:
            for i in range(3):
                self.register(Agent(f"test-{i}", f"Tester {i}", "Lab 0", (), ()))
        if sandbox == "fake-reviews":
            self.register(Agent("farm", "Review farm", "Lab 0", (), ()))
        if sandbox == "bad-work":
            self.register(Agent("ash", "Ash", "Lab Faults", ("analyse",),
                                ("submit:analyse", "delegate:report"), "database"), peer_type=FaultyAnalyst)

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        with self.lock:
            self.db.execute("BEGIN IMMEDIATE")
            try:
                yield self.db
                self.db.commit()
            except BaseException:
                self.db.rollback()
                raise

    def register(self, profile: Agent, identity: Identity | None = None, *,
                 peer_type: type[Peer] = Peer) -> None:
        identity = identity or Identity()
        if not profile.id.strip() or not profile.name.strip():
            raise ValueError("Missing identity")
        with self.lock:
            try:
                with self.transaction() as db:
                    db.execute("INSERT INTO agents VALUES(?,?,?,?,?,?,?,?,?)",
                               (profile.id, profile.name, profile.owner, json.dumps(profile.capabilities),
                                json.dumps(profile.permissions), profile.specialty, profile.available,
                                identity.public, self.policy.initial))
            except sqlite3.IntegrityError as error:
                raise Rejected("Duplicate ID, name or public key") from error
            self.peers[profile.id] = peer_type(profile, identity)

    def profiles(self, history: bool = False) -> list[dict]:
        with self.lock:
            agents = []
            for record in self.db.execute("SELECT * FROM agents ORDER BY id"):
                row = dict(record)
                row["fingerprint"] = hashlib.sha256(bytes.fromhex(row["public"])).hexdigest()
                row["available"] = bool(row["available"])
                for key in ("capabilities", "permissions"):
                    row[key] = json.loads(row[key])
                entries = [dict(r) for r in self.db.execute(
                    "SELECT * FROM ledger WHERE agent=? ORDER BY rowid", (row["id"],))]
                row["failures"] = sum(e["outcome"] == "incorrect" for e in entries)
                row["completed"] = len(entries) - row["failures"]
                if history:
                    row["history"] = entries
                agents.append(row)
            return agents

    def consume(self, packet: dict, expected: dict, permission: str) -> dict:
        """Called inside the same transaction as the action it authorizes."""
        if not isinstance(packet, dict) or not isinstance(packet.get("body"), dict):
            raise Rejected("Malformed envelope")
        sender = packet["body"].get("sender")
        if not isinstance(sender, str):
            raise Rejected("Malformed sender")
        row = self.db.execute("SELECT * FROM agents WHERE id=?", (sender,)).fetchone()
        if not row:
            raise Rejected("Unregistered sender")
        body = authenticate(packet, row["public"])
        if not isinstance(body.get("payload"), dict):
            raise Rejected("Malformed payload")
        if self.db.execute("SELECT 1 FROM nonces WHERE sender=? AND nonce=?",
                           (sender, body["nonce"])).fetchone():
            raise Rejected("Replay of consumed nonce")
        if permission not in json.loads(row["permissions"]) or not row["available"]:
            raise Rejected(f"Missing permission {permission} or unavailable")
        if any(body.get(k) != v for k, v in expected.items()):
            raise Rejected("Message does not match the active assignment")
        self.db.execute("INSERT INTO nonces VALUES(?,?)", (sender, body["nonce"]))
        return body["payload"]

    def event(self, task: str, kind: str, **data) -> None:
        self.db.execute("INSERT INTO events(task,time,kind,data) VALUES(?,?,?,?)",
                        (task, datetime.now(timezone.utc).isoformat(), kind, json.dumps(data)))

    def get(self, task: str) -> dict:
        row = self.db.execute("SELECT state FROM tasks WHERE id=?", (task,)).fetchone()
        if not row:
            raise KeyError(task)
        return json.loads(row[0])

    def save(self, state: dict) -> None:
        self.db.execute("UPDATE tasks SET state=? WHERE id=?", (json.dumps(state), state["id"]))
        if state["status"] != "running":
            snapshot = self.snapshot(state["id"])
            snapshot["seal"] = self.peers["control"].sign({
                "sender": "control", "recipient": "operator", "task": state["id"],
                "stage": "archive", "kind": "seal", "digest": digest(snapshot)})
            self.db.execute("INSERT INTO snapshots VALUES(?,?)", (state["id"], json.dumps(snapshot)))

    def snapshot(self, task: str) -> dict:
        with self.lock:
            frozen = self.db.execute("SELECT data FROM snapshots WHERE task=?", (task,)).fetchone()
            if frozen:
                return json.loads(frozen[0])
            state = self.get(task)
            state["events"] = [
                {"seq": r["seq"], "time": r["time"], "kind": r["kind"], **json.loads(r["data"])}
                for r in self.db.execute("SELECT * FROM events WHERE task=? ORDER BY seq", (task,))]
            state["ledger"] = [dict(r) for r in self.db.execute(
                "SELECT * FROM ledger WHERE task=? ORDER BY rowid", (task,))]
            state["agents"] = self.profiles()
            state["policy"] = self.policy.model_dump()
            return state
