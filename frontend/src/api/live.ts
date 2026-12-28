import { z } from "zod";
import { ApiError } from "./client";

const Assignment = z.object({ agent: z.string(), stage: z.string(), delegator: z.string(), attempt: z.number() });
const Status = z.enum(["running", "completed", "human_review", "cancelled"]);
const Candidate = z.object({ agent: z.string(), reputation: z.number(), score: z.number().nullable(),
  bonus: z.number(), failure_cost: z.number(), reasons: z.array(z.string()) });
const Selection = z.object({
  stage: z.string(), specialty: z.string(), selected: z.string().nullable(), reason: z.string(), candidates: z.array(Candidate),
});
const Replay = z.object({ agent: z.string(), previous_reputation: z.number(), updated_reputation: z.number(),
  before: Selection, after: Selection, changed: z.boolean(), explanation: z.string() });
const Attempt = z.object({ actor: z.string(), subject: z.string(), action: z.string(), validation: z.string(),
  reason: z.string(), before: z.number(), after: z.number(), actor_before: z.number(), actor_after: z.number(),
  recovery: z.string() });
const Event = z.object({ seq: z.number(), time: z.string(), kind: z.string(), agent: z.string().optional(),
  stage: z.string().optional(), attempt: z.number().optional(), delegator: z.string().optional(),
  selected: z.string().nullable().optional(), actor: z.string().optional(), subject: z.string().optional(),
  sender: z.string().optional(), recipient: z.string().optional(), reason: z.string().optional(),
  outcome: z.string().optional(), validation: z.string().optional(),
  previous: z.number().optional(), updated: z.number().optional(), candidates: z.array(Candidate).optional(),
  packet: z.object({ body: z.record(z.string(), z.unknown()), signature: z.string() }).optional() });
const Report = z.object({
  services: z.array(z.string()),
  evidence: z.array(z.object({ line: z.number(), time: z.string(), service: z.string(), message: z.string() })),
  diagnosis: z.object({ category: z.string(), confidence: z.number(), runner_up: z.string(),
    log_odds_by_term: z.record(z.string(), z.number()) }),
  runbook: z.object({ reference: z.string(), checks: z.array(z.string()), confirm: z.string() }),
});
const Task = z.object({ id: z.string(), status: Status, incident: z.string(), assignment: Assignment.nullable(),
  scenario: z.string().nullable() });
export const Snapshot = Task.extend({ reason: z.string().optional(), logs: z.array(z.string()),
  report: Report.nullable(), attempts: z.array(Attempt), replays: z.array(Replay), events: z.array(Event),
  policy: z.object({ penalty: z.number() }) });
export const Registry = z.object({ agents: z.array(z.object({
  id: z.string(), name: z.string(), owner: z.string(), specialty: z.string(), fingerprint: z.string(),
  capabilities: z.array(z.string()), permissions: z.array(z.string()), reputation: z.number(),
  available: z.boolean(), completed: z.number(), failures: z.number(),
})) });
export const Activity = z.object({
  jobs: z.array(Task.extend({ started: z.string(), updated: z.string(), report: Report.nullable(),
    reason: z.string().nullable() })),
  events: z.array(Event.extend({ task: z.string(), label: z.string() })),
  links: z.array(z.object({ source: z.string(), target: z.string(),
    kind: z.enum(["hire", "verify", "blocked"]), count: z.number() })),
});

export type Snapshot = z.infer<typeof Snapshot>;
export type Activity = z.infer<typeof Activity>;
export const INCIDENTS = {
  database: "Database connection exhaustion", upstream: "Upstream timeouts", memory: "Memory pressure",
  unknown: "Unknown incident", ambiguous: "Conflicting signals", weak: "Weak evidence",
} as const;
export type Incident = keyof typeof INCIDENTS;
export const title = (incident: string) => INCIDENTS[incident as Incident] ?? incident;

export async function liveRequest<T>(path: string, schema: z.ZodType<T>, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      headers: body === undefined ? { Accept: "application/json" } : {
        Accept: "application/json", "Content-Type": "application/json", "X-TraceCrew": "local",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ApiError("network", "The server is unavailable or waking up. Retry in a moment.");
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { detail?: unknown };
    throw new ApiError("http", typeof error.detail === "string" ? error.detail : `Request failed (${response.status}).`, response.status);
  }
  const payload: unknown = await response.json().catch(() => undefined);
  const result = schema.safeParse(payload);
  if (!result.success) throw new ApiError("contract", `Unexpected response from ${path}: ${result.error.issues[0]?.path.join(".")}.`);
  return result.data;
}

export const loadSnapshot = (id: string) => liveRequest(`/api/tasks/${encodeURIComponent(id)}`, Snapshot);
export const begin = (incident: Incident) => liveRequest("/api/tasks", z.object({ id: z.string() }), { incident });
export const launchScenario = (scenario: string) =>
  liveRequest(`/api/scenarios/${encodeURIComponent(scenario)}`, z.object({ id: z.string() }), {});
export const stopTask = (id: string) =>
  liveRequest(`/api/tasks/${encodeURIComponent(id)}/stop`, z.object({ status: Status }), {});
export const getOperator = (autonomy?: "autonomous" | "halted") =>
  liveRequest("/api/operator", z.object({ halted: z.boolean() }), autonomy ? { autonomy } : undefined);
