/**
 * Runs on every backend response before it is checked against `schemas.ts`.
 *
 * snake_case keys are converted to camelCase, so FastAPI/Pydantic defaults work
 * as they are. When a field has a different name or shape in your backend, map
 * it in `adapt` for that resource. This is the only place that should know
 * what your backend's JSON looks like.
 */
export type Resource =
  | "agents" | "links" | "events" | "event" | "reputation" | "discovery" | "assign"
  | "attacks" | "run" | "runs" | "reports" | "controls";

const camel = (key: string) => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

export function camelize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [camel(k), camelize(v)]));
  }
  return value;
}

/** Python's datetime.isoformat() omits the zone for naive datetimes. Read those as UTC. */
const NAIVE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?$/;
const TIME_KEYS = new Set(["at", "startedAt", "createdAt"]);

function normaliseTimes(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) return value.map((v) => normaliseTimes(v));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normaliseTimes(v, k)]));
  }
  return typeof value === "string" && TIME_KEYS.has(key) && NAIVE.test(value) ? `${value}Z` : value;
}

const adapt: Partial<Record<Resource, (data: unknown) => unknown>> = {
  // Example: your backend returns { agents: [{ agent_name, trust_score, ... }] }
  // agents: (data) =>
  //   (data as { agents: any[] }).agents.map((a) => ({ ...a, name: a.agentName, reputation: a.trustScore })),
};

export function fromBackend(resource: Resource, json: unknown): unknown {
  const data = normaliseTimes(camelize(json));
  return adapt[resource]?.(data) ?? data;
}

/** Request bodies are sent in snake_case. */
export function toBackend(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toBackend);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), toBackend(v)]),
    );
  }
  return value;
}
