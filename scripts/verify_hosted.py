"""Exercise the deployed synthetic demo with two independent cookie jars."""
import argparse
import http.cookiejar
import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from uuid import uuid4

from tracecrew.audit import check


def verify(origin: str, evidence_dir: Path | None = None) -> None:
    if evidence_dir:
        evidence_dir.mkdir(parents=True, exist_ok=True)

    def save(label, snapshot):
        if evidence_dir:
            (evidence_dir / f"hosted-{label}.json").write_text(
                json.dumps(snapshot, indent=2) + "\n", encoding="utf-8")

    def client():
        jar = http.cookiejar.CookieJar()
        opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

        def request(path, payload=None, status=200, headers=None):
            post = payload is not None
            request_headers = {"User-Agent": "TraceCrew verification"}
            if post:
                request_headers.update({"Content-Type": "application/json", "X-TraceCrew": "local",
                                        "Origin": origin, "Idempotency-Key": str(uuid4())})
            request_headers.update(headers or {})
            r = urllib.request.Request(origin + path,
                                       data=json.dumps(payload).encode() if post else None,
                                       headers=request_headers)
            try:
                response = opener.open(r, timeout=70)
            except urllib.error.HTTPError as error:
                response = error
            with response:
                body = response.read()
                assert response.status == status, (path, response.status, body[:180])
                raw = body.decode("utf-8", errors="replace")
                assert not re.search(r"-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{29,}|rnd_[A-Za-z0-9]{28,}", raw)
                if response.headers.get_content_type() == "application/json":
                    return json.loads(body), response.headers
                return body, response.headers
        return request

    first = client()
    second = client()
    assert first("/healthz")[0]["frontend"] == "react"
    first("/api/tasks", status=401)
    html, hdr = first("/recovery", headers={"Sec-Fetch-Site": "cross-site",
                                          "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"})
    for item in ("Secure", "HttpOnly", "SameSite=strict", "__Host-tracecrew"):
        assert item.lower() in hdr["Set-Cookie"].lower()
    assert "frame-ancestors 'none'" in hdr["Content-Security-Policy"]
    assert hdr["Strict-Transport-Security"]
    asset = re.search(rb'src="(/assets/[^"]+)"', html)
    assert asset
    first(asset[1].decode())
    second("/network")
    assert second("/api/tasks")[0] == []
    first("/api/scenarios/invalid", {}, 422)
    first("/api/tasks", {"incident": "invalid"}, 422)
    first("/api/tasks", {"incident": "database"}, 403, {"Origin": "https://other.invalid"})
    first("/api/tasks", {"incident": "database"}, 403, {"X-TraceCrew": ""})
    first("/api/tasks", {"logs": "x" * 9000}, 413)

    def terminal(task):
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            job = first(f"/api/tasks/{task}")[0]
            if job["status"] != "running":
                export, h = first(f"/api/tasks/{task}/export")
                assert export == job and "attachment" in h["Content-Disposition"]
                assert check(job)["status"] == job["status"]
                return job
            time.sleep(0.55)
        raise AssertionError("Investigation did not finish")

    key = str(uuid4())
    headers = {"Idempotency-Key": key}
    task = first("/api/tasks", {"incident": "database"}, 202, headers)[0]["id"]
    assert first("/api/tasks", {"incident": "database"}, 202, headers)[0]["id"] == task
    second(f"/api/tasks/{task}", status=404)
    second(f"/api/tasks/{task}/stop", {}, 404)
    second(f"/api/tasks/{task}/export", status=404)
    job = terminal(task)
    assert [e["agent"] for e in job["ledger"]] == ["scout", "atlas", "folio"]
    assert job["report"]["diagnosis"]["category"] == "database"
    save("teamwork", job)
    assert all(a["reputation"] == 50 for a in second("/api/agents")[0]["agents"])
    assert next(a for a in first("/api/agents")[0]["agents"] if a["id"] == "atlas")["reputation"] == 55
    assert first("/api/activity")[0]["links"]
    print("HTTPS, SPA, protected cookies, real three-agent collaboration, exports, limits and isolation passed", flush=True)

    cancelled = first("/api/tasks", {"incident": "memory"}, 202)[0]["id"]
    assert first(f"/api/tasks/{cancelled}/stop", {})[0]["status"] == "cancelled"
    stopped = terminal(cancelled)
    time.sleep(2)
    assert first(f"/api/tasks/{cancelled}")[0] == stopped
    save("cancelled", stopped)
    print("Emergency stop, terminal snapshot and no late changes passed", flush=True)

    for scenario in ("impersonation", "fake-reviews", "bad-work", "no-penalty"):
        run = terminal(first(f"/api/scenarios/{scenario}", {}, 202)[0]["id"])
        assert run["status"] == "completed"
        attempts = run["attempts"]
        if scenario in ("impersonation", "fake-reviews"):
            assert len(attempts) == (1 if scenario == "impersonation" else 3)
            assert all(a["validation"] == "rejected" and a["before"] == a["after"] == 50 for a in attempts)
        else:
            replay, = run["replays"]
            assert attempts[0]["recovery"] == "Reassigned to atlas"
            assert replay["previous_reputation"] == 50 and replay["before"]["selected"] == "ash"
            assert replay["after"]["selected"] == ("ash" if scenario == "no-penalty" else "atlas")
            assert replay["updated_reputation"] == (50 if scenario == "no-penalty" else 30)
            assert run["report"]["diagnosis"]["category"] == "database"
        print(scenario, [(a["validation"], a["before"], a["after"]) for a in attempts], flush=True)
        save(scenario, run)
    for _ in range(23):
        second("/api/tasks/missing/stop", {}, 404)
    _, limited = second("/api/tasks/missing/stop", {}, 429)
    assert limited["Retry-After"] == "60"
    print("Write rate limit returned HTTP 429", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("origin")
    parser.add_argument("--evidence-dir", type=Path)
    args = parser.parse_args()
    verify(args.origin.rstrip("/"), args.evidence_dir)
