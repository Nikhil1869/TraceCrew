import type {
  Agent, Attack, ControlCommand, ControlState, DiscoveryRequest, DiscoveryResult,
  Link, NetworkEvent, Report, ReputationEntry, Run,
} from "./schemas";

/** The only surface the UI knows. DemoApi and HttpApi both implement it. */
export interface TraceCrewApi {
  readonly mode: "demo" | "api";
  getAgents(): Promise<Agent[]>;
  getLinks(): Promise<Link[]>;
  getEvents(limit?: number): Promise<NetworkEvent[]>;
  getReputation(agentId: string): Promise<ReputationEntry[]>;
  discover(request: DiscoveryRequest): Promise<DiscoveryResult>;
  assign(discoveryId: string, agentId: string): Promise<{ queued: boolean }>;
  getAttacks(): Promise<Attack[]>;
  launchAttack(attackId: string): Promise<Run>;
  getRuns(): Promise<Run[]>;
  getRun(runId: string): Promise<Run>;
  getReports(): Promise<Report[]>;
  getControls(): Promise<ControlState>;
  sendControl(command: ControlCommand): Promise<ControlState>;
  /** Calls back for each new event. Returns an unsubscribe function. */
  subscribe(onEvent: (event: NetworkEvent) => void, onStatus: (status: LiveStatus) => void): () => void;
  /** Demo mode only: put the sample data back. */
  reset?(): Promise<void>;
}

export type LiveStatus = "connecting" | "live" | "offline";

export type ApiErrorKind = "network" | "timeout" | "http" | "contract" | "blocked";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | undefined;
  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}
