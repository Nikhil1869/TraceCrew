"""HTTP operator surface for loopback and isolated public browser sessions."""
import asyncio
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .engine import Network
from .hosting import Session, Sessions, Settings, throttle
from .incidents import Incident
from .trust import Policy

STATIC = Path(__file__).with_name("static")
FRONTEND = STATIC.parents[1] / "frontend" / "dist"
COOKIE = "__Host-tracecrew"
MAX_BODY = 8192
LaunchScenario = Literal["impersonation", "fake-reviews", "bad-work", "no-penalty"]


class Investigation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    incident: Incident


class Control(BaseModel):
    model_config = ConfigDict(extra="forbid")
    autonomy: Literal["halted", "autonomous"]


class LimitBody:
    """Buffer only bounded API POST bodies, including chunked requests."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST" or not scope["path"].startswith("/api/"):
            return await self.app(scope, receive, send)
        data = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(data) + len(chunk) > MAX_BODY:
                return await JSONResponse({"detail": "Request body too large"}, 413)(scope, receive, send)
            data.extend(chunk)
            if not message.get("more_body"):
                break
        sent = False

        async def replay_body():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(data), "more_body": False}

        return await self.app(scope, replay_body, send)


def build_app(policy: Policy = Policy(), delay: float = 1.5, *,
              settings: Settings = Settings(), frontend: Path | None = None) -> FastAPI:
    if frontend is None and settings.require_frontend:
        frontend = FRONTEND
    if frontend and (not (frontend / "index.html").is_file() or not (frontend / "assets").is_dir()):
        raise RuntimeError("Build the React frontend before starting the bundled server")
    sessions = Sessions(settings, policy)
    pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="tracecrew")
    lock = Lock()

    async def cleanup():
        while True:
            await asyncio.sleep(30)
            with lock:
                sessions.expire(monotonic())

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        janitor = asyncio.create_task(cleanup())
        try:
            yield
        finally:
            janitor.cancel()
            await asyncio.gather(janitor, return_exceptions=True)
            with lock:
                for session in sessions.items.values():
                    session.close()
                if sessions.local:
                    sessions.local.close()
            await asyncio.to_thread(pool.shutdown, wait=True)

    app = FastAPI(title="TraceCrew", version="1.1", lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None if settings.origin else "/openapi.json")
    app.add_middleware(LimitBody)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)

    @app.middleware("http")
    async def operator(request: Request, call_next):
        origin = request.headers.get("origin")
        post = request.method == "POST"
        external_navigation = (
            settings.origin and request.method in {"GET", "HEAD"}
            and request.headers.get("sec-fetch-mode") == "navigate"
            and request.headers.get("sec-fetch-dest") == "document"
            and not request.url.path.startswith("/api/")
        )
        permitted = (external_navigation
                     or request.headers.get("sec-fetch-site") not in {"cross-site", "same-site"})
        expected = settings.origin or f"http://{request.headers.get('host')}"
        if not settings.origin:
            permitted = permitted and request.client and request.client.host in {"127.0.0.1", "::1"}
        if (not permitted or (origin is not None and origin != expected)
                or (post and request.headers.get("x-tracecrew") != "local")
                or (post and settings.origin and origin != expected)):
            response = JSONResponse({"detail": "Use the same-origin operator dashboard"}, 403)
        else:
            response = await call_next(request)
        response.headers["Cache-Control"] = (
            "public, max-age=31536000, immutable"
            if request.url.path.startswith("/assets/") and response.status_code == 200 else "no-store")
        # The supplied React notification library injects its stylesheet.
        styles = "style-src 'self' 'unsafe-inline'; " if frontend else ""
        response.headers["Content-Security-Policy"] = (
            f"default-src 'self'; {styles}frame-ancestors 'none'; "
            "object-src 'none'; base-uri 'self'; form-action 'self'")
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if settings.origin:
            response.headers["Strict-Transport-Security"] = "max-age=86400"
        return response

    def session_for(request: Request) -> Session:
        # All route handlers hold the registry lock, including lookup and mutation.
        session, _ = sessions.obtain(request.cookies.get(COOKIE, ""))
        if settings.origin:
            post = request.method == "POST"
            throttle(session.writes if post else session.reads,
                     settings.write_rate if post else settings.read_rate, monotonic())
        return session

    def task_list(session: Session) -> list[dict]:
        result = []
        for task, network in reversed(session.tasks.items()):
            with network.store.lock:
                state = network.store.get(task)
            result.append({k: state[k] for k in ("id", "incident", "scenario", "status", "assignment")})
        return result

    def find(session: Session, task: str) -> Network:
        if task not in session.tasks:
            raise HTTPException(404, "Unknown task")
        return session.tasks[task]

    def launch(session: Session, incident: str, scenario: LaunchScenario | None, key: UUID | None) -> dict:
        action = scenario or incident
        if key and key in session.requests:
            previous, task = session.requests[key]
            if previous != action:
                raise HTTPException(409, "Idempotency key already used")
            return {"id": task}
        if session.halted:
            raise HTTPException(409, "Enable new runs in Controls before starting an investigation.")
        if settings.origin and len(session.tasks) >= settings.task_limit:
            raise HTTPException(429, "This session reached its investigation limit. Export your reports before opening a fresh private window.")
        own = sum(row["status"] == "running" for row in task_list(session))
        active = (sum(row["status"] == "running" for other in sessions.items.values()
                      for row in task_list(other)) if settings.origin else own)
        if active >= 4 or (settings.origin and own >= 2):
            raise HTTPException(429, "Active investigation limit reached. Stop a run or wait for completion.")
        if scenario == "no-penalty":
            network = Network(policy.model_copy(update={"penalty": 0}), sandbox="bad-work")
        else:
            network = Network(policy, sandbox=scenario) if scenario else session.default
        task = network.create(incident)
        session.tasks[task] = network
        if key:
            session.requests[key] = action, task
        pool.submit(network.run, task, delay)
        return {"id": task}

    def page(request: Request):
        with lock:
            _, token = sessions.obtain(request.cookies.get(COOKIE, ""), create=True)
        response = FileResponse((frontend or STATIC) / "index.html")
        if token:
            response.set_cookie(COOKIE, token, max_age=settings.lifetime, httponly=True,
                                secure=settings.secure_cookie, samesite="strict")
        return response

    @app.get("/")
    def home(request: Request):
        return page(request)

    @app.get("/healthz")
    @app.head("/healthz", include_in_schema=False)
    def health():
        return {"status": "ok", "frontend": "react" if frontend else "classic"}

    @app.get("/api/agents")
    def agents(request: Request):
        with lock:
            session = session_for(request)
            return {"agents": session.default.store.profiles(history=True), "policy": policy.model_dump()}

    @app.get("/api/tasks")
    def tasks(request: Request):
        with lock:
            return task_list(session_for(request))

    @app.get("/api/activity")
    def activity(request: Request):
        """Compact per-session data for the React graph and decision feed."""
        with lock:
            session = session_for(request)
            jobs = []
            edges = Counter()
            latest_events = []
            for row in task_list(session):
                job = session.tasks[row["id"]].store.snapshot(row["id"])
                events = []
                for event in job["events"]:
                    packet = event.get("packet", {}).get("body", {})
                    event = {k: v for k, v in event.items() if k not in {"packet", "candidates"}}
                    if packet:
                        event.update(sender=packet["sender"], recipient=packet["recipient"])
                    if event["kind"] == "assigned":
                        edges[event["sender"], event["recipient"], "hire"] += 1
                    elif event["kind"] == "verification":
                        edges[event["sender"], event["subject"], "verify"] += 1
                    elif event["kind"] == "probe" and event["validation"] == "rejected":
                        edges[event["actor"], event["subject"], "blocked"] += 1
                    events.append(event)
                jobs.append({**row, "scenario": ("no-penalty" if job["scenario"] == "bad-work"
                             and job["policy"]["penalty"] == 0 else job["scenario"]),
                             "started": events[0]["time"], "report": job["report"],
                             "reason": job.get("reason"), "updated": events[-1]["time"]})
                latest_events.extend({**e, "task": job["id"], "label": row["incident"]} for e in events)
            links = [{"source": a, "target": b, "kind": k, "count": n} for (a, b, k), n in edges.items()]
            return {"jobs": jobs, "links": links, "events": sorted(
                latest_events, key=lambda e: (e["time"], e["seq"]), reverse=True)[:200]}

    @app.post("/api/tasks", status_code=202)
    def investigate(request: Request, body: Investigation, idempotency_key: Annotated[UUID | None, Header()] = None):
        with lock:
            return launch(session_for(request), body.incident, None, idempotency_key)

    @app.post("/api/scenarios/{scenario}", status_code=202)
    def experiment(request: Request, scenario: LaunchScenario, idempotency_key: Annotated[UUID | None, Header()] = None):
        with lock:
            return launch(session_for(request), "database", scenario, idempotency_key)

    @app.get("/api/tasks/{task}")
    def inspect(request: Request, task: str):
        with lock:
            return find(session_for(request), task).store.snapshot(task)

    @app.post("/api/tasks/{task}/stop")
    def stop(request: Request, task: str):
        with lock:
            return find(session_for(request), task).stop(task)

    @app.get("/api/tasks/{task}/export")
    def export(request: Request, task: str):
        snapshot = inspect(request, task)
        if snapshot["status"] == "running":
            raise HTTPException(409, "Task is still running")
        return JSONResponse(snapshot, headers={
            "Content-Disposition": f'attachment; filename="tracecrew-{task}.json"'})

    @app.get("/api/operator")
    def operator_status(request: Request):
        with lock:
            return {"halted": session_for(request).halted}

    @app.post("/api/operator")
    def control(request: Request, body: Control):
        with lock:
            session = session_for(request)
            session.halted = body.autonomy == "halted"
            if session.halted:
                session.close()
            return {"halted": session.halted}

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    if frontend:
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="assets")

        @app.get("/favicon.svg")
        def favicon():
            path = frontend / "favicon.svg"
            if not path.is_file():
                raise HTTPException(404)
            return FileResponse(path)

        @app.get("/{route}/{rest:path}")
        @app.get("/{route}")
        def frontend_route(request: Request, route: str, rest: str = ""):
            if route not in {"recovery", "network", "discovery", "decisions", "reputation", "attacks", "reports", "controls"}:
                raise HTTPException(404, "Unknown route")
            return page(request)

    return app
