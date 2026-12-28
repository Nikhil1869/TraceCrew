# TraceCrew

**Dumroo Hackathon 2026 · Problem 2 · Social Network for AI Agents**

[Open the live Render demo](https://tracecrew.onrender.com) · [Private GitHub repository](https://github.com/Nikhil1869/TraceCrew)

A checkout outage needs three specialists. Who should get the evidence, who can certify the diagnosis, and who should get the next job if a trusted agent lies? TraceCrew answers those questions with signed handoffs, a small local classifier and a reputation ledger.

The React dashboard uses the real FastAPI engine in production. Start it with `python -m tracecrew serve --bundled` after building the frontend or using the deployment ZIP. See [deployment and judge instructions](docs/DEPLOYMENT.md), the [reproduced baseline](docs/BASELINE.md) and [deployment verification](docs/DEPLOYMENT_VERIFICATION.md).

**Start with [the offline demo](Demo.html)**. Open the extracted HTML file in a browser. It plays six scenes from five recorded runs in one minute, without a server. See the [one-page design and AI log](docs/Design.pdf), [90-second live script](docs/DEMO.md), [requirements audit](docs/COMPLIANCE.md) and [interview guide](docs/INTERVIEW.md).

## Setup

Extract the ZIP and open a terminal in the folder containing this README. Use CPython 3.11+ with pip and venv. Tested on Windows with 3.12.10. Installation needs access to wheels. All investigations, tests, model fitting, verification and browser assets work offline afterwards. No API key, account, model download or database service is needed.

### Windows PowerShell

```powershell
py -3.12 -m venv .venv
$env:Path = "$PWD\.venv\Scripts;$env:Path"
python -m pip install -r requirements-dev.txt
python -m tracecrew serve
```

Change the launcher version if using another supported Python. The PATH change is confined to this PowerShell session. In a new shell repeat the PATH line.

### Linux

```bash
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m tracecrew serve
```

Open [the local console](http://127.0.0.1:8000/). Use Ctrl+C to exit. If port 8000 is occupied, supply `--port 8001` after `serve`. The development requirements include runtime packages and pytest. For runtime alone use requirements.txt.

## Try it

1. Choose database, upstream or memory and click **Run investigation**. Open a selection row to inspect rejected and eligible partners. Expand signed events, source evidence and model explanation. Click agent names for permissions, fingerprints and history.
2. Use **Emergency stop** during the 1.5-second pauses between stages. Existing committed work remains visible. No new work can commit after acknowledgement. The CLI skips pacing.
3. Try unknown, weak or conflicting evidence. A review decision withholds the report and does not score the uncertain diagnosis. A human can inspect the evidence and start a new task.
4. Run each isolated test. **Bad work** compares the original and revised ranking before the retry exclusion. **Download JSON** saves the signed terminal snapshot. Restarting clears session state.

### Individual CLI runs

With the server stopped or in a second configured shell, run each command separately. Each invocation creates fresh keys and a fresh SQLite session. Paths after `--out` are optional. The packaged evidence is kept separately.

```text
python -m tracecrew run database
python -m tracecrew run upstream
python -m tracecrew run memory
python -m tracecrew run unknown
python -m tracecrew run ambiguous
python -m tracecrew run weak
python -m tracecrew attack impersonation --out impersonation.json
python -m tracecrew attack fake-reviews --out fake-reviews.json
python -m tracecrew attack bad-work --out bad-work.json
python -m tracecrew verify bad-work.json
python -m tracecrew --policy no-penalty.json attack bad-work
```

| Recorded experiment | What happened during validation | Recovery |
|---|---|---|
| [Impersonation](evidence/impersonation.json) | test-0 signed as Scout with its own key. The claimed identity failed. Both stayed at 50. | Scout later earned 5 for genuine work. |
| [Fake reviews](evidence/fake-reviews.json) | Three Lab 0 accounts tried to reward Farm. All lacked review permission. Actors and Farm stayed at 50. | Ignore the requests and continue the real assignment. |
| [Bad work](evidence/bad-work.json) | Ash signed an upstream answer to a database incident. Verification rejected the answer. Ash fell from 50 to 30. | Atlas produced the corrected diagnosis. Folio returned DB-01. |
| [Control experiment](evidence/no-penalty.json) | A zero penalty keeps Ash first in replay. | Retry still excludes Ash. This separates recovery from learning. |

## Architecture

```mermaid
flowchart TD
    UI[Local dashboard] --> API[FastAPI operator controls]
    API --> N[Network task coordinator]
    CLI[Offline CLI] --> N
    N --> S[Scout reads log burst]
    S -->|signed evidence| A[Discovered analyst fits local Naive Bayes]
    A -->|signed diagnosis| R[Discovered runbook specialist]
    R -->|signed report| N
    S & A & R --> V[Verifier checks every result before advancing]
    V -->|verified or incorrect| L[(SQLite ledger and event log)]
    V -->|uncertain| H[Human review]
    L --> D[Eligible partner ranking]
    D --> S & A
    V -->|incorrect| P[Replay fixed pool then retry with exclusions]
    P --> D
    N -->|stop or finish| E[Signed terminal snapshot]
```

**Code map.** `tracecrew/engine.py` drives one state machine per task. `peers.py` owns local peer behavior. `trust.py` defines profiles, policy, ranking, replay and Ed25519 identities. `store.py` serializes changes and freezes exports. `protocol.py` binds messages and settles verdicts. `experiments.py` provides controlled test inputs. `audit.py` checks exports. `api.py` and `static/` separate the HTTP adapter and replaceable UI.

### How decisions work

- Scout keeps numbered ERROR/FATAL lines from services with at least two errors in the supplied log window. A specialty hint guides discovery. The incident selector chooses fixture lines only.
- `intelligence.py` fits multinomial Naive Bayes on 24 examples in `training.json` at import. It uses empirical priors, add-one smoothing and one count per distinct known input term to reduce repeated-log inflation. The normalized winning score is uncalibrated. Term contributions compare the winner with the runner-up. Fixtures and six held-out positive examples live separately in `incidents.py` and `tests/test_network.py`.
- A separate verifier checks source extraction, independently defined indicators, symptoms for each affected service, and recomputed model details. Mixed signals, fewer than two known terms, missing corroboration or confidence below 0.85 escalate. Reports must preserve the evidence and match an approved local runbook. All recommendations are read-only.
- Eliminate missing capabilities or grants, offline peers, scores below 20 and retry exclusions. Rank by **reputation + 12 for a matching specialty − 3 per previous failure**. Ties use ascending agent ID. Each selection includes all candidates. Trusted code provisions identities through `Store.register`.
- Default trust starts at 50. Verified work adds 5. Incorrect work subtracts 20. Clamp at 0 and 100. SQL enforces one outcome per task, stage and attempt. Only the assigned peer can submit and only the separate judge can review. Signature validation binds sender, recipient, task, stage, attempt, payload, input digest and nonce. Invalid identity claims never trigger a penalty.
- The same pool is ranked twice with only one reputation changed. Failure counts remain frozen in replay. Actual retry also updates failure history and excludes failed agents for that stage. Two retries by default. JSON overrides are validated by `Policy`. A fresh network is used for each test button, while normal dashboard investigations share history.
- A worker computes outside the lock. Submission reloads active state inside a locked SQLite transaction. Nonce consumption, verdict, score, next delegation or final publication commit together. Cancellation takes that same lock and wakes waiting workers. A result computing at cancellation may finish in memory but cannot be accepted.

## HTTP API

Loopback only. The browser sends `X-TraceCrew: local` on every POST. Supply JSON content type when posting a body. Optional UUID header `Idempotency-Key` deduplicates starts and rejects reuse with another action. See [OpenAPI JSON](http://127.0.0.1:8000/openapi.json) while serving. No remote documentation assets.

| Method and path | Input or output |
|---|---|
| GET /api/agents | Shared profiles, score histories and policy |
| GET /api/tasks | Tasks with status and current assignment |
| POST /api/tasks | JSON such as `{"incident":"memory"}`. Accepts the six CLI incident names. Returns 202 with id. |
| POST /api/scenarios/{scenario} | One of the three CLI attack names. Returns 202 with id. |
| GET /api/tasks/{id} | Assignment, source logs, attempts, ranking, replays, packets, ledger and report |
| POST /api/tasks/{id}/stop | Atomic, repeatable stop. Terminal tasks keep their original status. |
| GET /api/tasks/{id}/export | JSON attachment for terminal tasks, including review or cancellation evidence |

Errors include 400 for invalid host, 403 for non-local or missing operator header, 404 for unknown task, 409 for running export or idempotency conflict, 422 for invalid input and 429 for four active runs. Active dashboards poll roughly twice per second.

## Test and verify

```text
python -m pytest -q
python -m tracecrew verify evidence/teamwork.json
python -m tracecrew verify evidence/impersonation.json
python -m tracecrew verify evidence/fake-reviews.json
python -m tracecrew verify evidence/bad-work.json
python -m tracecrew verify evidence/no-penalty.json
```

The HTTP tests bind an ephemeral loopback port. Verification checks the coordinator seal, recorded packet signatures including test signers, task and input bindings, event order, verdicts and score deltas. A failed verification exits nonzero. Use the same code and training data as the run.

## Trust boundaries and known limitations

One trusted local process hosts all actors, keys, registration and verification. Keys stay in memory. The SQLite database, reputation, idempotency records and task list last for one process session. Export before shutdown. Loopback and browser-origin checks provide no authentication against another local process. Do not expose the server or place it behind a proxy. Embedded public keys alone cannot establish external provenance if someone replaces the entire export. The trusted simulator knows the test signer. In a real incident a failed identity claim alone would not identify the attacker.

The synthetic model is small, English-only and uncalibrated. Rules and recomputation may share mistakes. The global score can favor frequent generalists and does not solve collusion or farming through repeated legitimate tasks. The session retains completed tasks in memory. No public signup, real logs, remote execution, production remediation, federation or paid services. All owners and systems are fictional.
