/**
 * The data contract. Every response, from the demo data or your backend, is
 * parsed by these schemas, so a mismatch is reported by field name instead of
 * breaking a component. If your backend uses different names, map them in
 * `adapters.ts` and leave this file alone.
 */
import { z } from "zod";

export const AgentRole = z.enum(["requester", "worker", "verifier", "sentinel"]);
export const AgentStatus = z.enum(["idle", "working", "verifying", "quarantined", "offline"]);

export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  role: AgentRole,
  status: AgentStatus,
  /** One line in the agent's own words. */
  bio: z.string(),
  capabilities: z.array(z.string()),
  /** 0 to 100. */
  reputation: z.number().min(0).max(100),
  tasksCompleted: z.number().int(),
  tasksRejected: z.number().int(),
  /** Credits per task. */
  cost: z.number(),
  /** 0 to 1, share of capacity in use. */
  load: z.number().min(0).max(1),
  currentTask: z.string().nullable().default(null),
  owner: z.string().optional(),
  permissions: z.array(z.string()).optional(),
  fingerprint: z.string().optional(),
});

export const Link = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  kind: z.enum(["hire", "verify", "vouch", "blocked"]),
  /** Interactions behind this link. */
  count: z.number().int().default(1),
});

export const EventKind = z.enum([
  "request", "bid", "hire", "submit", "verify", "reject",
  "reputation", "recover", "vouch", "quarantine", "control",
]);

export const NetworkEvent = z.object({
  id: z.string(),
  at: z.iso.datetime({ offset: true }),
  kind: EventKind,
  actorId: z.string(),
  targetId: z.string().nullable().default(null),
  task: z.string().nullable().default(null),
  message: z.string(),
  /** Why the agent decided this. */
  reason: z.string().nullable().default(null),
  runId: z.string().nullable().default(null),
  /** Reputation change carried by this event, if any. */
  delta: z.number().nullable().default(null),
});

export const ReputationEntry = z.object({
  at: z.iso.datetime({ offset: true }),
  score: z.number(),
  delta: z.number(),
  reason: z.string(),
});

export const Candidate = z.object({
  agentId: z.string(),
  /** 0 to 100, weighted total. */
  score: z.number(),
  /** Each part is 0 to 1 before weighting. */
  skill: z.number(),
  reputation: z.number(),
  availability: z.number(),
  cost: z.number(),
  eligible: z.boolean(),
  note: z.string(),
});

export const DiscoveryResult = z.object({
  id: z.string(),
  task: z.string(),
  capability: z.string(),
  candidates: z.array(Candidate),
  selectedId: z.string().nullable(),
});

export const EvidenceCheck = z.object({
  label: z.string(),
  claimed: z.string(),
  found: z.string(),
  pass: z.boolean(),
});

export const StepKind = z.enum([
  "assign", "submit", "verify", "reject", "penalize",
  "discover", "select", "resubmit", "reverify", "complete",
]);

export const RunStep = z.object({
  kind: StepKind,
  /** Milliseconds since the run started. */
  at: z.number(),
  actorId: z.string(),
  title: z.string(),
  detail: z.string(),
  checks: z.array(EvidenceCheck).default([]),
  reputation: z.object({ agentId: z.string(), from: z.number(), to: z.number() }).nullable().default(null),
  candidates: z.array(Candidate).default([]),
});

export const Run = z.object({
  id: z.string(),
  attackId: z.string().nullable().default(null),
  title: z.string(),
  task: z.string(),
  requesterId: z.string(),
  faultyAgentId: z.string(),
  verifierId: z.string(),
  replacementId: z.string().nullable(),
  status: z.enum(["running", "recovered", "failed"]),
  startedAt: z.iso.datetime({ offset: true }),
  steps: z.array(RunStep),
  reportId: z.string().nullable().default(null),
});

export const Attack = z.object({
  id: z.string(),
  name: z.string(),
  summary: z.string(),
  /** What the attacker does. */
  method: z.string(),
  /** What catches it. */
  defence: z.string(),
  attackerId: z.string(),
  severity: z.enum(["medium", "high", "critical"]),
});

export const Report = z.object({
  id: z.string(),
  runId: z.string(),
  title: z.string(),
  verdict: z.string(),
  severity: z.enum(["medium", "high", "critical"]),
  createdAt: z.iso.datetime({ offset: true }),
  subjectId: z.string(),
  investigatorId: z.string(),
  summary: z.string(),
  findings: z.array(z.object({ title: z.string(), detail: z.string() })),
  evidence: z.array(z.object({ label: z.string(), digest: z.string(), source: z.string() })),
  actions: z.array(z.string()),
});

export const Approval = z.object({
  id: z.string(),
  at: z.iso.datetime({ offset: true }),
  requesterId: z.string(),
  candidateId: z.string(),
  task: z.string(),
  reason: z.string(),
});

export const AuditEntry = z.object({
  id: z.string(),
  at: z.iso.datetime({ offset: true }),
  operator: z.string(),
  action: z.string(),
  reason: z.string(),
});

export const Autonomy = z.enum(["autonomous", "supervised", "halted"]);

export const ControlState = z.object({
  autonomy: Autonomy,
  reputationFrozen: z.boolean(),
  approvals: z.array(Approval),
  audit: z.array(AuditEntry),
});

export type Agent = z.infer<typeof Agent>;
export type AgentRole = z.infer<typeof AgentRole>;
export type AgentStatus = z.infer<typeof AgentStatus>;
export type Link = z.infer<typeof Link>;
export type EventKind = z.infer<typeof EventKind>;
export type NetworkEvent = z.infer<typeof NetworkEvent>;
export type ReputationEntry = z.infer<typeof ReputationEntry>;
export type Candidate = z.infer<typeof Candidate>;
export type DiscoveryResult = z.infer<typeof DiscoveryResult>;
export type EvidenceCheck = z.infer<typeof EvidenceCheck>;
export type StepKind = z.infer<typeof StepKind>;
export type RunStep = z.infer<typeof RunStep>;
export type Run = z.infer<typeof Run>;
export type Attack = z.infer<typeof Attack>;
export type Report = z.infer<typeof Report>;
export type Approval = z.infer<typeof Approval>;
export type AuditEntry = z.infer<typeof AuditEntry>;
export type Autonomy = z.infer<typeof Autonomy>;
export type ControlState = z.infer<typeof ControlState>;

/** Everything an operator can do. Sent as the body of POST /api/controls. */
export type ControlCommand =
  | { type: "set_autonomy"; autonomy: Autonomy; reason: string }
  | { type: "freeze_reputation"; frozen: boolean; reason: string }
  | { type: "quarantine_agent"; agentId: string; reason: string }
  | { type: "release_agent"; agentId: string; reason: string }
  | { type: "resolve_approval"; approvalId: string; approve: boolean; reason: string };

export interface DiscoveryRequest {
  task: string;
  capability: string;
  minReputation: number;
}
