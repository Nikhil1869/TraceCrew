# Connecting your FastAPI backend

The production build uses the sibling TraceCrew FastAPI server through
`src/api/live.ts` and `src/api/engine-api.ts`. It talks to relative same-origin
routes and uses polling. Serve it with `python -m tracecrew serve --bundled`
from the repo root. For Vite development pointed at the local engine, set
`VITE_DATA_MODE=api` and `DEV_PROXY_TARGET=http://127.0.0.1:8000`. The routes
below document the original frontend contract and its sample-data implementation.

The frontend runs on bundled sample data until you tell it otherwise. Switching to your backend is an environment change, with no code edits if your routes and JSON match this document.

> The files in `src/api/demo/data` and the shapes below are **stand-ins** written for this build, not your real sample responses. Section 5 explains how to adapt either side.

## 1. Switch modes

Edit `frontend/.env`:

```bash
VITE_DATA_MODE=api                        # "demo" to go back
VITE_API_BASE_URL=http://localhost:8000   # no trailing slash
VITE_LIVE_TRANSPORT=sse                   # or "poll" if you have no event stream
```

Restart `npm run dev`, or run `npm run build` again. Vite reads these values when it starts or builds, so a change has no effect on a build you already made.

The bottom of the sidebar shows which mode is active.

## 2. Allow the frontend's origin

The browser blocks the calls unless FastAPI allows the origin:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:4173"],  # dev and preview
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)
```

To skip CORS during development, set `VITE_API_BASE_URL=` (empty) and `DEV_PROXY_TARGET=http://localhost:8000`. The dev server then forwards `/api` to your backend. This works with `npm run dev` only.

## 3. Endpoints

All paths live in `src/api/endpoints.ts`. Every response is JSON.

| Method | Path | Request body | Returns | Used by |
| --- | --- | --- | --- | --- |
| GET | `/api/agents` | | `Agent[]` | Every page |
| GET | `/api/agents/{id}/reputation` | | `ReputationEntry[]`, oldest first | Reputation |
| GET | `/api/links` | | `Link[]` | Network |
| GET | `/api/events?limit=200` | | `NetworkEvent[]`, newest first | Network, Decisions |
| GET | `/api/events/stream` | | Server-sent events | Live updates |
| POST | `/api/discovery` | `{task, capability, min_reputation}` | `DiscoveryResult` | Discovery |
| POST | `/api/discovery/{id}/assign` | `{agent_id}` | `{queued: bool}` | Discovery |
| GET | `/api/attacks` | | `Attack[]` | Attacks |
| POST | `/api/attacks/{id}/run` | `{}` | `Run` | Attacks, Recovery |
| GET | `/api/runs` | | `Run[]`, newest first | Recovery |
| GET | `/api/runs/{id}` | | `Run` | Recovery |
| GET | `/api/reports` | | `Report[]`, newest first | Reports |
| GET | `/api/controls` | | `ControlState` | Controls, header |
| POST | `/api/controls` | A command, see below | `ControlState` after the change | Controls, header |

`queued` is `true` when the hire has to wait for a person's approval.

### Control commands

```json
{"type": "set_autonomy", "autonomy": "autonomous | supervised | halted", "reason": ""}
{"type": "freeze_reputation", "frozen": true, "reason": ""}
{"type": "quarantine_agent", "agent_id": "vesper", "reason": ""}
{"type": "release_agent", "agent_id": "vesper", "reason": ""}
{"type": "resolve_approval", "approval_id": "approval-1", "approve": true, "reason": ""}
```

Enforce these in the backend. The frontend only sends the command and shows the state you return.

### Live events

Send each event as one unnamed SSE message holding one `NetworkEvent`:

```python
@app.get("/api/events/stream")
async def stream():
    async def generate():
        async for event in your_event_source():
            yield f"data: {event.model_dump_json()}\n\n"
    return StreamingResponse(generate(), media_type="text/event-stream")
```

Each event also tells the frontend what to reload: agents always, runs when `run_id` is set, reputation when `delta` is set, and controls when `kind` is `control`. With `VITE_LIVE_TRANSPORT=poll` the frontend calls `/api/events` every 3 seconds instead and needs no stream.

`EventSource` can't send headers. If your API needs an `Authorization` header, use `poll` and add the header in `request()` in `src/api/http.ts`.

## 4. Data shapes

`src/api/schemas.ts` is the full contract, and `src/api/demo/data/*.json` has a complete example of each type. Rules that apply everywhere:

- Keys can be `snake_case` or `camelCase`. Requests are sent in `snake_case`.
- Times are ISO 8601. A time without a zone is read as UTC.
- Reputation and match scores run from 0 to 100. `load` and the four candidate parts run from 0 to 1.
- Agent `id` values must match across agents, links, events and runs.

### The recovery run

This drives the main visualization, so it deserves the most care:

```json
{
  "id": "run-1042",
  "attack_id": "fabricated-result",
  "title": "Fabricated invoice totals",
  "task": "Reconcile the November supplier invoices",
  "requester_id": "meridian",
  "faulty_agent_id": "vesper",
  "verifier_id": "plumb",
  "replacement_id": "abacus",
  "status": "running",
  "started_at": "2026-12-28T08:18:00Z",
  "report_id": null,
  "steps": [
    {
      "kind": "verify",
      "at": 3400,
      "actor_id": "plumb",
      "title": "Plumb recomputes it from the source rows",
      "detail": "Four checks run against the original invoices.",
      "checks": [
        {"label": "Total payable", "claimed": "48,210.00", "found": "41,870.00", "pass": false}
      ]
    }
  ]
}
```

`steps` are in this order. A step you leave out is drawn as already done once a later one arrives.

| `kind` | What the picture shows | Extra field it reads |
| --- | --- | --- |
| `assign` | The task is routed to the first agent | |
| `submit` | Work travels to verification | |
| `verify` | Each check passes or fails | `checks` |
| `reject` | The gate turns red and the work bounces back | |
| `penalize` | The score drops and the route is cut | `reputation: {agent_id, from, to}` |
| `discover` | The search reaches other agents | `candidates` (up to 4 are drawn) |
| `select` | The winner is routed in | |
| `resubmit` | New work travels to verification | |
| `reverify` | The checks run again | `checks` |
| `complete` | The route turns green and the task is accepted | `reputation` |

`at` is milliseconds since the run started.

**Live runs.** Answer `POST /api/attacks/{id}/run` straight away with `status: "running"` and the steps so far. The player reloads the run on each event that has its `run_id`, and every 1.5 seconds as a fallback, then animates new steps as they arrive. Set `status` to `recovered` or `failed` at the end. You can also return a finished run at once, and it plays from the start.

### Allowed values

| Field | Values |
| --- | --- |
| Agent `role` | `requester`, `worker`, `verifier`, `sentinel` |
| Agent `status` | `idle`, `working`, `verifying`, `quarantined`, `offline` |
| Link `kind` | `hire`, `verify`, `vouch`, `blocked` |
| Event `kind` | `request`, `bid`, `hire`, `submit`, `verify`, `reject`, `reputation`, `recover`, `vouch`, `quarantine`, `control` |
| `severity` | `medium`, `high`, `critical` |

## 5. When your JSON looks different

Change one file and leave the components alone:

- **Different path:** edit `src/api/endpoints.ts`.
- **Different field names or nesting:** add a function for that resource in `src/api/adapters.ts`. Keys are already in camelCase when it runs.

```ts
const adapt = {
  agents: (data) =>
    (data as { agents: any[] }).agents.map((a) => ({
      ...a,
      name: a.agentName,
      reputation: Math.round(a.trustScore * 100),
    })),
};
```

- **Your own sample data in demo mode:** replace the files in `src/api/demo/data`, keeping the file names. They pass through the same adapters. Demo mode needs one run per attack, linked by `attackId`.

## 6. Errors

Return FastAPI's usual `HTTPException(status_code=409, detail="...")`. The `detail` text is shown to the person as it is, so write it for them.

| What the page says | Cause |
| --- | --- |
| Can't reach the backend | It isn't running, the address is wrong, or CORS blocks it |
| The backend sent data in another shape | A field is missing or has the wrong type. The message names the path and field, and the console lists every problem |
| The backend is too slow to answer | No answer within 15 seconds. Change `REQUEST_TIMEOUT_MS` in `src/api/config.ts` |
| The backend refused this request | A 4xx or 5xx answer, with your `detail` text |

## 7. Check the connection

1. Open `/network`. Agents appear, and the header says **Live**.
2. Open `/attacks` and launch one. The recovery plays as your backend reports steps.
3. Press **Stop network**. Your backend receives `set_autonomy` with `halted`.
4. Open `/reports`. The new investigation is at the top.

## 8. Deploy

`npm run build` writes a static site to `dist/`. Send unknown paths to `index.html`, because the app uses normal URLs such as `/recovery/run-1042`. To serve it from FastAPI, build with an empty `VITE_API_BASE_URL` so the calls go to the same origin.
