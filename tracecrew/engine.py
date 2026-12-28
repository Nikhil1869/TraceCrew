"""Sequential workflow per task. Computation never owns the database lock."""
import logging
from threading import Event
from uuid import uuid4

from .experiments import probe, record
from .incidents import logs_for
from .protocol import evaluate, route, settle, signed
from .store import Store
from .trust import Policy, Rejected, replay

LOG = logging.getLogger(__name__)


class Network:
    def __init__(self, policy: Policy = Policy(), sandbox: str | None = None):
        self.store = Store(policy, sandbox)
        self.sandbox = sandbox
        self.stops: dict[str, Event] = {}

    def create(self, incident: str,
               request_key: str | None = None, lines: list[str] | None = None) -> str:
        scenario = self.sandbox
        if scenario and (incident != "database" or lines is not None):
            raise ValueError("Controlled scenarios use the database fixture")
        source = logs_for(incident) if lines is None else lines
        with self.store.transaction() as db:
            row = db.execute("SELECT id FROM tasks WHERE request_key=?", (request_key,)).fetchone()
            if row:
                original = self.store.get(row[0])
                if (original["incident"], original["scenario"], original["logs"]) != (incident, scenario, source):
                    raise Rejected("Idempotency key already used for different input")
                return row[0]
            task = uuid4().hex
            state = {"id": task, "incident": incident, "scenario": scenario, "logs": source,
                     "status": "running", "assignment": None, "report": None,
                     "attempts": [], "replays": [], "excluded": []}
            db.execute("INSERT INTO tasks VALUES(?,?,?)", (task, request_key, "{}"))
            self.store.event(task, "start", incident=incident, scenario=scenario)
            self._delegate(state, "control", "scout", {"logs": source}, "general")
            if state["assignment"]:
                probe(self.store, state)
            self.store.save(state)
            self.stops[task] = Event()
            return task

    def _finish(self, job: dict, status: str, reason: str) -> None:
        job.update(status=status, reason=reason, assignment=None)
        for attempt in job["attempts"]:
            attempt["final_status"] = status
        self.store.event(job["id"], status, reason=reason)

    def _delegate(self, job: dict, sender: str, stage: str, payload: dict, specialty: str) -> None:
        store = self.store
        decision = store.peers[sender].discover(store.profiles(), stage, specialty,
                                                store.policy, tuple(job["excluded"]))
        store.event(job["id"], "discovery", delegator=sender, **decision)
        if not decision["selected"]:
            self._finish(job, "human_review", decision["reason"])
            return
        a = {"agent": decision["selected"], "stage": stage, "delegator": sender,
             "attempt": len(job["excluded"]) + 1, "specialty": specialty, "input": payload}
        job["assignment"] = a
        packet = signed(store, job, "delegate", payload)
        a["input"] = store.consume(packet, route(job, "delegate"), f"delegate:{stage}")
        store.event(job["id"], "assigned", packet=packet, agent=a["agent"], stage=stage,
                    attempt=a["attempt"])

    def submit(self, task: str, packet: dict) -> None:
        """The active assignment is reloaded under lock, even for delayed workers."""
        store = self.store
        with store.transaction():
            job = store.get(task)
            if job["status"] != "running":
                raise Rejected(f"Task is {job['status']}")
            a = job["assignment"]
            result = store.consume(packet, route(job, "result"), f"submit:{a['stage']}")
            a["result"] = result
            store.event(task, "result", agent=a["agent"], stage=a["stage"], packet=packet)
            pool = store.profiles()
            verdict = settle(store, job, signed(store, job, "review", evaluate(store, job, result)))
            if verdict["outcome"] == "incorrect":
                self._retry(job, pool, verdict)
            elif verdict["outcome"] == "review":
                self._finish(job, "human_review", verdict["reason"])
            else:
                self._advance(job, result)
            store.save(job)

    def _advance(self, job: dict, result: dict) -> None:
        a = job["assignment"]
        job["excluded"] = []
        if a["stage"] == "scout":
            self._delegate(job, a["agent"], "analyse", result, result["specialty"])
        elif a["stage"] == "analyse":
            payload = {"facts": a["input"], "diagnosis": result}
            self._delegate(job, a["agent"], "report", payload, result["category"])
        else:
            job["report"] = result
            self._finish(job, "completed", "Verified incident report ready")

    def _retry(self, job: dict, pool: list[dict], verdict: dict) -> None:
        a = job["assignment"]
        decision = replay(pool, a["stage"], a["specialty"], self.store.policy,
                          a["agent"], verdict["after"])
        job["replays"].append(decision)
        self.store.event(job["id"], "replay", index=len(job["replays"]) - 1)
        job["excluded"].append(a["agent"])
        if len(job["excluded"]) > self.store.policy.retries:
            self._finish(job, "human_review", "Retry budget exhausted")
        else:
            self._delegate(job, a["delegator"], a["stage"], a["input"], a["specialty"])
        next_agent = job["assignment"]
        recovery = f"Reassigned to {next_agent['agent']}" if next_agent else job["reason"]
        action = "Signed an incorrect diagnosis" if a["stage"] == "analyse" else f"Signed incorrect {a['stage']} work"
        item = record(job, a["agent"], a["agent"], action,
                      "signature verified, work rejected", verdict["reason"],
                      verdict["before"], verdict["after"], recovery, verdict["before"], verdict["after"])
        if not next_agent:
            item["final_status"] = job["status"]

    def stop(self, task: str) -> dict:
        with self.store.transaction():
            job = self.store.get(task)
            if job["status"] == "running":
                self._finish(job, "cancelled", "Operator stop acknowledged")
                self.store.save(job)
                self.stops[task].set()
            return job

    def run(self, task: str, delay: float = 0) -> dict:
        try:
            while True:
                with self.store.lock:
                    job = self.store.get(task)
                if job["status"] != "running" or self.stops[task].wait(delay):
                    break
                a = job["assignment"]
                worker = self.store.peers[a["agent"]]
                self.submit(task, worker.reply(route(job, "result"), a["input"]))
        except Exception as error:
            with self.store.transaction():
                current = self.store.get(task)
                if current["status"] == "running":
                    LOG.exception("Worker failed for task %s", task)
                    self._finish(current, "human_review", f"Worker failed ({type(error).__name__})")
                    self.store.save(current)
        return self.store.snapshot(task)
