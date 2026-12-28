import { ApiError, type LiveStatus, type TraceCrewApi } from "./client";
import { Activity, getOperator, launchScenario, liveRequest, loadSnapshot, Registry, title, type Snapshot } from "./live";
import type { Agent, Attack, Autonomy, ControlCommand, DiscoveryRequest, NetworkEvent, Report, Run } from "./schemas";

const ATTACKS: Attack[] = [
  { id: "impersonation", name: "Impersonation", summary: "A test account claims Scout's identity.",
    method: "Submit a packet under Scout's name using another key.", defence: "Verify against Scout's registered Ed25519 public key.",
    attackerId: "test-0", severity: "high" },
  { id: "fake-reviews", name: "Fake reviews", summary: "Three test accounts try to reward Farm.",
    method: "Send unauthorized positive verdicts.", defence: "Require the verifier grant and independently verified work.",
    attackerId: "test-0", severity: "medium" },
  { id: "bad-work", name: "Bad work", summary: "Ash signs an incorrect diagnosis.",
    method: "Return a credible-looking diagnosis inconsistent with the logs.", defence: "Verify source evidence, penalize the signed failure and retry.",
    attackerId: "ash", severity: "high" },
];
const KINDS: Record<string, NetworkEvent["kind"]> = {
  start: "request", discovery: "bid", assigned: "hire", result: "submit", verification: "verify",
  reputation: "reputation", replay: "recover", probe: "reject", completed: "recover",
  human_review: "verify", cancelled: "control",
};
export function toEvent(e: Activity["events"][number]): NetworkEvent {
  return {
    id: `${e.task}-${e.seq}`, at: e.time, kind: KINDS[e.kind] ?? "control",
    actorId: e.sender ?? e.actor ?? e.delegator ?? e.agent ?? "operator",
    targetId: e.subject ?? e.selected ?? e.recipient ?? null,
    task: title(e.label), runId: e.task, reason: e.reason ?? null,
    message: e.kind === "reputation" ? `Reputation ${e.previous} → ${e.updated}`
      : e.kind === "assigned" ? `Assigned ${e.stage} to ${e.agent}`
      : e.kind === "verification" ? `Verifier outcome: ${e.outcome}`
      : e.kind === "probe" ? `Synthetic attempt: ${e.validation}`
      : e.kind === "replay" ? "Decision replay recorded" : e.reason ?? `${e.kind} · ${title(e.label)}`,
    delta: e.previous === undefined || e.updated === undefined ? null : e.updated - e.previous,
  };
}
type Job = Activity["jobs"][number];
function toRun(job: Pick<Job, "id" | "incident" | "scenario" | "status" | "started" | "report">): Run {
  return { id: job.id, title: ATTACKS.find(a => a.id === job.scenario)?.name ?? title(job.incident),
    task: title(job.incident), attackId: job.scenario, status: job.status === "completed" ? "recovered"
      : job.status === "running" ? "running" : "failed",
    requesterId: "scout", verifierId: "judge", faultyAgentId: ATTACKS.find(a => a.id === job.scenario)?.attackerId ?? "",
    replacementId: null, startedAt: job.started, steps: [], reportId: job.report ? job.id : null };
}

export class EngineApi implements TraceCrewApi {
  readonly mode = "api" as const;
  private pending?: Promise<Activity>;

  getActivity() {
    if (!this.pending) {
      this.pending = liveRequest("/api/activity", Activity).finally(() => { this.pending = undefined; });
    }
    return this.pending;
  }
  async getAgents(): Promise<Agent[]> {
    const [registry, activity] = await Promise.all([liveRequest("/api/agents", Registry), this.getActivity()]);
    return registry.agents.map(a => {
      const job = activity.jobs.find(j => j.status === "running" && !j.scenario && j.assignment?.agent === a.id);
      return { id: a.id, name: a.name, role: a.id === "judge" ? "verifier" : a.id === "control" ? "requester" : "worker",
        status: !a.available ? "offline" : job ? "working" : "idle", bio: `${a.specialty} specialty`,
        capabilities: a.capabilities, reputation: a.reputation, tasksCompleted: a.completed, tasksRejected: a.failures,
        cost: 0, load: job ? 1 : 0, currentTask: job ? title(job.incident) : null,
        owner: a.owner, permissions: a.permissions, fingerprint: a.fingerprint };
    });
  }
  async getLinks() {
    return (await this.getActivity()).links.map(link => ({ ...link, id: `${link.source}-${link.target}-${link.kind}` }));
  }
  async getEvents(limit = 100) { return (await this.getActivity()).events.slice(0, limit).map(toEvent); }
  async getReputation(id: string) {
    const activity = await this.getActivity();
    const ordinary = new Set(activity.jobs.filter(j => !j.scenario).map(j => j.id));
    return activity.events.filter(e => ordinary.has(e.task) && e.kind === "reputation" && e.agent === id)
      .reverse().map(e => ({ at: e.time, score: e.updated!, delta: e.updated! - e.previous!, reason: e.reason ?? "" }));
  }
  async discover(_request: DiscoveryRequest): Promise<never> {
    throw new ApiError("http", "Open Discovery to run a verified investigation.");
  }
  async assign(_discoveryId: string, _agentId: string): Promise<never> {
    throw new ApiError("http", "The investigation selects an eligible partner.");
  }
  async getAttacks() { return ATTACKS; }
  async launchAttack(attackId: string) { return this.getRun((await launchScenario(attackId)).id); }
  async getRuns() { return (await this.getActivity()).jobs.map(toRun); }
  async getRun(id: string) {
    const snapshot: Snapshot = await loadSnapshot(id);
    return toRun({ ...snapshot, started: snapshot.events[0].time });
  }
  async getReports(): Promise<Report[]> {
    return (await this.getActivity()).jobs.flatMap(job => {
      if (!job.report) return [];
      const r = job.report;
      return [{ id: job.id, runId: job.id, title: r.runbook.reference, verdict: "Verified", severity: "medium",
        createdAt: job.updated, subjectId: "scout", investigatorId: "judge",
        summary: `${r.services.join(", ")} · ${(r.diagnosis.confidence * 100).toFixed(2)}% model confidence`,
        findings: [{ title: "How to confirm", detail: r.runbook.confirm }],
        evidence: r.evidence.map(e => ({ label: `Line ${e.line} · ${e.message}`, digest: "", source: e.service })),
        actions: r.runbook.checks }];
    });
  }
  async getControls() { return this.controlState(await getOperator()); }
  async sendControl(command: ControlCommand) {
    if (command.type !== "set_autonomy" || command.autonomy === "supervised")
      throw new ApiError("http", "This operator mode supports stopping and enabling new runs.");
    return this.controlState(await getOperator(command.autonomy));
  }
  private controlState({ halted }: { halted: boolean }) {
    return { autonomy: (halted ? "halted" : "autonomous") as Autonomy, reputationFrozen: false, approvals: [], audit: [] };
  }
  subscribe(onEvent: (event: NetworkEvent) => void, onStatus: (status: LiveStatus) => void) {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let known = new Set<string>();
    let initial = true;
    const tick = async () => {
      if (!document.hidden || initial) {
        try {
          const events = await this.getEvents(200);
          if (stopped) return;
          onStatus("live");
          if (!initial) for (const event of [...events].reverse()) if (!known.has(event.id)) onEvent(event);
          known = new Set(events.map(event => event.id));
          initial = false;
        } catch { if (!stopped) onStatus("offline"); }
      }
      if (!stopped) timer = setTimeout(tick, 3500);
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }
}
