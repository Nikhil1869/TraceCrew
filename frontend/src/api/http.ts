import { z } from "zod";
import { fromBackend, toBackend, type Resource } from "./adapters";
import { ApiError, type LiveStatus, type TraceCrewApi } from "./client";
import { API_BASE_URL, LIVE_TRANSPORT, POLL_INTERVAL_MS, REQUEST_TIMEOUT_MS } from "./config";
import { endpoints } from "./endpoints";
import * as S from "./schemas";

export function parse<T>(schema: z.ZodType<T>, data: unknown, what: string): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue?.path.join(".") || "response";
  console.error(`[TraceCrew] ${what} does not match the contract`, result.error.issues);
  throw new ApiError("contract", `${what}: field "${where}" is wrong. ${issue?.message ?? ""}`.trim());
}

async function request<T>(resource: Resource, path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(toBackend(body)),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new ApiError("timeout", `The backend took longer than ${REQUEST_TIMEOUT_MS / 1000} seconds to answer ${path}.`);
    }
    throw new ApiError("network", `Can't reach the backend at ${API_BASE_URL || window.location.origin}. Check that it is running and allows this origin (CORS).`);
  }
  if (!response.ok) {
    let detail = "";
    try {
      const json: unknown = await response.json();
      const d = (json as { detail?: unknown }).detail;
      detail = typeof d === "string" ? d : d ? JSON.stringify(d) : "";
    } catch { /* the body was not JSON */ }
    throw new ApiError("http", detail || `The backend answered ${response.status} for ${path}.`, response.status);
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ApiError("contract", `${path} did not return JSON.`);
  }
  return parse(schema, fromBackend(resource, json), path);
}

export class HttpApi implements TraceCrewApi {
  readonly mode = "api" as const;

  getAgents() { return request("agents", endpoints.agents(), z.array(S.Agent)); }
  getLinks() { return request("links", endpoints.links(), z.array(S.Link)); }
  getEvents(limit = 100) { return request("events", endpoints.events(limit), z.array(S.NetworkEvent)); }
  getReputation(agentId: string) { return request("reputation", endpoints.reputation(agentId), z.array(S.ReputationEntry)); }
  discover(body: S.DiscoveryRequest) { return request("discovery", endpoints.discovery(), S.DiscoveryResult, body); }
  assign(discoveryId: string, agentId: string) {
    return request("assign", endpoints.assign(discoveryId), z.object({ queued: z.boolean().default(false) }), { agentId });
  }
  getAttacks() { return request("attacks", endpoints.attacks(), z.array(S.Attack)); }
  launchAttack(attackId: string) { return request("run", endpoints.launchAttack(attackId), S.Run, {}); }
  getRuns() { return request("runs", endpoints.runs(), z.array(S.Run)); }
  getRun(runId: string) { return request("run", endpoints.run(runId), S.Run); }
  getReports() { return request("reports", endpoints.reports(), z.array(S.Report)); }
  getControls() { return request("controls", endpoints.controls(), S.ControlState); }
  sendControl(command: S.ControlCommand) { return request("controls", endpoints.controls(), S.ControlState, command); }

  subscribe(onEvent: (event: S.NetworkEvent) => void, onStatus: (status: LiveStatus) => void) {
    onStatus("connecting");
    return LIVE_TRANSPORT === "sse" ? this.stream(onEvent, onStatus) : this.poll(onEvent, onStatus);
  }

  private stream(onEvent: (event: S.NetworkEvent) => void, onStatus: (status: LiveStatus) => void) {
    const source = new EventSource(API_BASE_URL + endpoints.eventStream());
    source.onopen = () => onStatus("live");
    // EventSource reconnects by itself, except after a fatal response.
    source.onerror = () => onStatus(source.readyState === EventSource.CLOSED ? "offline" : "connecting");
    source.onmessage = (message: MessageEvent<string>) => {
      try {
        onEvent(parse(S.NetworkEvent, fromBackend("event", JSON.parse(message.data)), "event stream"));
      } catch (error) {
        console.error("[TraceCrew] skipped an event", error);
      }
    };
    return () => source.close();
  }

  private poll(onEvent: (event: S.NetworkEvent) => void, onStatus: (status: LiveStatus) => void) {
    const seen = new Set<string>();
    let first = true;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const events = await this.getEvents(50);
        if (stopped) return;
        onStatus("live");
        for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
          if (seen.has(event.id)) continue;
          seen.add(event.id);
          if (!first) onEvent(event);
        }
        first = false;
      } catch {
        if (!stopped) onStatus("offline");
      }
      if (!stopped) timer = setTimeout(tick, POLL_INTERVAL_MS);
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }
}
