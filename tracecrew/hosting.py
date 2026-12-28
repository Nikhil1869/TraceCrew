"""Public demo configuration and bounded anonymous browser sessions."""
import os
from collections import deque
from dataclasses import dataclass, field
from secrets import token_urlsafe
from time import monotonic
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import HTTPException

from .engine import Network
from .trust import Policy


@dataclass(frozen=True)
class Settings:
    origin: str = ""
    host: str = "127.0.0.1"
    port: int = 8000
    secure_cookie: bool = True
    lifetime: int = 7200
    session_limit: int = 40
    task_limit: int = 20
    read_rate: int = 240
    write_rate: int = 24
    admission_rate: int = 24
    require_frontend: bool = False

    @classmethod
    def from_env(cls):
        render_host = os.getenv("RENDER_EXTERNAL_HOSTNAME")
        origin = os.getenv("TRACECREW_PUBLIC_ORIGIN") or (f"https://{render_host}" if render_host else "")
        if origin:
            parsed = urlsplit(origin)
            if parsed.scheme != "https" or not parsed.hostname or origin != f"https://{parsed.hostname}":
                raise ValueError("TRACECREW_PUBLIC_ORIGIN must be an HTTPS origin without a path or port")
        host = os.getenv("TRACECREW_HOST", "127.0.0.1")
        if not origin and host not in {"127.0.0.1", "::1", "localhost"}:
            raise ValueError("A non-loopback bind requires an HTTPS public origin")
        return cls(origin=origin, host=host, port=int(os.getenv("PORT", "8000")),
                   require_frontend=os.getenv("TRACECREW_REQUIRE_FRONTEND", "0") == "1")

    @property
    def allowed_hosts(self):
        return [urlsplit(self.origin).hostname] if self.origin else ["localhost", "127.0.0.1"]


def throttle(bucket: deque, limit: int, now: float) -> None:
    while bucket and now - bucket[0] >= 60:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(429, "Demo rate limit reached. Try again in a minute.",
                            headers={"Retry-After": "60"})
    bucket.append(now)


@dataclass
class Session:
    default: Network
    expires: float
    tasks: dict[str, Network] = field(default_factory=dict)
    requests: dict[UUID, tuple[str, str]] = field(default_factory=dict)
    reads: deque = field(default_factory=deque)
    writes: deque = field(default_factory=deque)
    halted: bool = False

    def close(self):
        for task, network in self.tasks.items():
            network.stop(task)


class Sessions:
    """Callers own the API lock while accessing the registry."""
    def __init__(self, settings: Settings, policy: Policy):
        self.settings = settings
        self.policy = policy
        self.local = None if settings.origin else Session(Network(policy), float("inf"))
        self.items: dict[str, Session] = {}
        self.admissions = deque()

    def expire(self, now: float):
        for token, session in list(self.items.items()):
            if session.expires <= now:
                session.close()
                del self.items[token]

    def obtain(self, token: str, create: bool = False) -> tuple[Session, str | None]:
        if self.local:
            return self.local, None
        now = monotonic()
        self.expire(now)
        if token in self.items:
            return self.items[token], None
        if not create:
            raise HTTPException(401, "Browser session expired. Reload the dashboard to start a new session.")
        throttle(self.admissions, self.settings.admission_rate, now)
        if len(self.items) >= self.settings.session_limit:
            raise HTTPException(503, "Demo is at capacity. Please try again later.")
        token = token_urlsafe(32)
        session = Session(Network(self.policy), now + self.settings.lifetime)
        self.items[token] = session
        return session, token
