"""Exercise real loopback HTTP, middleware, routing and the worker pool."""
import json
import socket
import time
from http.client import HTTPConnection
from threading import Thread
from uuid import uuid4

import pytest
import uvicorn

from tracecrew.api import build_app


@pytest.fixture(scope="module")
def request_api():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(build_app(delay=.15), ws="none",
                                               proxy_headers=False, log_level="error"))
        thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        for _ in range(200):
            if server.started:
                break
            time.sleep(.02)
        assert server.started

        def call(path, method="GET", data=None, expected=200, headers=None):
            c = HTTPConnection("127.0.0.1", port, timeout=5)
            if headers is None:
                headers = {"X-TraceCrew": "local"}
            c.request(method, path, None if data is None else json.dumps(data),
                      {"Content-Type": "application/json", **headers})
            res = c.getresponse()
            raw = res.read()
            c.close()
            assert res.status == expected, raw
            return json.loads(raw) if "application/json" in res.getheader("Content-Type", "") else raw

        yield call
        server.should_exit = True
        thread.join(5)
        assert not thread.is_alive()


def test_operator_controls(request_api):
    call = request_api
    assert b"TraceCrew" in call("/")
    assert "/api/tasks" in call("/openapi.json")["paths"]
    for body in ({"incident": "bogus"}, {"incident": "memory", "agent": "ash"}, {}):
        call("/api/tasks", "POST", body, 422)
    call("/api/tasks/missing", expected=404)
    call("/api/scenarios/other", "POST", expected=422)
    call("/api/tasks", "POST", {"incident": "memory"}, 403, {})
    call("/api/tasks", "POST", {"incident": "memory"}, 403,
         {"Origin": "https://elsewhere.invalid", "X-TraceCrew": "local"})
    call("/api/tasks", headers={"Host": "other.invalid"}, expected=400)
    assert not call("/api/tasks")


def test_stop_and_idempotency(request_api):
    call = request_api
    headers = {"Idempotency-Key": str(uuid4()), "X-TraceCrew": "local"}
    data = {"incident": "memory"}
    task = call("/api/tasks", "POST", data, 202, headers)["id"]
    assert call("/api/tasks", "POST", data, 202, headers)["id"] == task
    call("/api/tasks", "POST", {"incident": "database"}, 409, headers)
    path = f"/api/tasks/{task}"
    call(path + "/export", expected=409)
    assert call(path + "/stop", "POST")["status"] == "cancelled"
    assert call(path + "/export")["report"] is None


@pytest.mark.parametrize("scenario", ["bad-work", "fake-reviews", "impersonation", None])
def test_http_end_to_end(request_api, scenario):
    call = request_api
    before = call("/api/agents")
    uri = "/api/scenarios/" + scenario if scenario else "/api/tasks"
    task = call(uri, "POST", None if scenario else {"incident": "memory"}, 202)["id"]
    path = f"/api/tasks/{task}"
    for _ in range(100):
        job = call(path)
        if job["status"] != "running":
            break
        time.sleep(.04)
    assert job["status"] == "completed" and job["report"]
    assert job == call(path + "/export")
    assert bool(job["attempts"]) == bool(scenario)
    assert (call("/api/agents") == before) == bool(scenario)
    assert "private" not in json.dumps(job).lower()
