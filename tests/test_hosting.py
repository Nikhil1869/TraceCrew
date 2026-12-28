from collections import deque

import pytest
from fastapi import HTTPException

from tracecrew.api import build_app
from tracecrew.hosting import Sessions, Settings, throttle
from tracecrew.trust import Policy


def test_host_config(monkeypatch):
    monkeypatch.delenv("TRACECREW_PUBLIC_ORIGIN", raising=False)
    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "tracecrew.example")
    monkeypatch.setenv("TRACECREW_HOST", "0.0.0.0")
    monkeypatch.setenv("PORT", "10000")
    settings = Settings.from_env()
    assert settings.origin == "https://tracecrew.example"
    assert settings.allowed_hosts == ["tracecrew.example"] and settings.port == 10000
    monkeypatch.setenv("TRACECREW_PUBLIC_ORIGIN", "https://tracecrew.example/path")
    with pytest.raises(ValueError):
        Settings.from_env()


def test_session_expiry_cancels_work():
    settings = Settings(origin="https://tracecrew.example", session_limit=1)
    sessions = Sessions(settings, Policy())
    session, token = sessions.obtain("", create=True)
    task = session.default.create("database")
    session.tasks[task] = session.default
    with pytest.raises(HTTPException) as error:
        sessions.obtain("", create=True)
    assert error.value.status_code == 503
    sessions.expire(session.expires)
    assert session.default.store.get(task)["status"] == "cancelled"
    with pytest.raises(HTTPException) as error:
        sessions.obtain(token)
    assert error.value.status_code == 401
    other, other_token = sessions.obtain("", create=True)
    assert not other.tasks and other_token != token


def test_throttle_window():
    bucket = deque()
    throttle(bucket, 1, 1)
    with pytest.raises(HTTPException) as error:
        throttle(bucket, 1, 60)
    assert error.value.status_code == 429 and error.value.headers["Retry-After"] == "60"
    throttle(bucket, 1, 61)


def test_missing_bundle_fails_startup(tmp_path):
    with pytest.raises(RuntimeError):
        build_app(frontend=tmp_path)
