"""Run with python -m tracecrew."""
import argparse
import json
from dataclasses import replace
from pathlib import Path
from typing import get_args

from .audit import check
from .engine import Network
from .hosting import Settings
from .incidents import SAMPLES, Scenario
from .trust import Policy


def main() -> None:
    parser = argparse.ArgumentParser(description="TraceCrew local agent network")
    parser.add_argument("--policy", type=Path, help="JSON policy overrides")
    commands = parser.add_subparsers(dest="command", required=True)
    audit = commands.add_parser("verify")
    audit.add_argument("file", type=Path)
    server = commands.add_parser("serve")
    server.add_argument("--port", type=int)
    server.add_argument("--bundled", action="store_true", help="Serve the built React dashboard")
    for name, choices in [("run", list(SAMPLES)), ("attack", get_args(Scenario))]:
        sub = commands.add_parser(name)
        sub.add_argument("case", choices=choices)
        sub.add_argument("--out", type=Path)
    args = parser.parse_args()
    if args.command == "verify":
        try:
            print(json.dumps(check(json.loads(args.file.read_text(encoding="utf-8")))))
        except (ValueError, OSError, KeyError, TypeError, IndexError, AttributeError) as error:
            parser.error(f"Invalid evidence: {error}")
        return
    try:
        policy = Policy.model_validate_json(args.policy.read_bytes()) if args.policy else Policy()
    except (ValueError, OSError) as error:
        parser.error(str(error))
    if args.command == "serve":
        import uvicorn
        from .api import build_app
        try:
            settings = Settings.from_env()
            if args.bundled:
                settings = replace(settings, require_frontend=True)
            uvicorn.run(build_app(policy, settings=settings), host=settings.host,
                        port=args.port or settings.port, proxy_headers=False, ws="none",
                        workers=1, timeout_graceful_shutdown=10)
        except (ValueError, RuntimeError) as error:
            parser.error(str(error))
        return
    attack = args.command == "attack"
    network = Network(policy, args.case if attack else None)
    job = network.run(network.create("database" if attack else args.case))
    if args.out:
        args.out.write_text(json.dumps(job, indent=2) + "\n", encoding="utf-8")
    print(f"{args.case} | {job['status']} | {job['reason']}")
    for event in job["events"]:
        if event["kind"] == "discovery":
            print(f"{event['delegator']} -> {event['stage']} | {event['reason']}")
    for attempt in job["attempts"]:
        print(json.dumps(attempt))
    for replay in job["replays"]:
        print("Replay:", replay["before"]["selected"], "->", replay["after"]["selected"],
              replay["explanation"])
    if job["report"]:
        print(json.dumps(job["report"], indent=2))


if __name__ == "__main__":
    main()
