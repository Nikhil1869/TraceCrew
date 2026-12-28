/**
 * DEMO MODE. An in-memory network that behaves like a backend: it answers the
 * same calls, enforces the emergency controls and emits live events.
 *
 * The JSON in ./data is STAND-IN SAMPLE DATA. Replace the files with your own
 * sample responses in the same shape. They pass through the same adapters and
 * schemas as real backend responses, so snake_case works here too.
 */
import { z } from "zod";
import { STEP_MS } from "@/lib/playback";
import { scoreAgent } from "@/lib/scoring";
import { fromBackend, type Resource } from "../adapters";
import { ApiError, type LiveStatus, type TraceCrewApi } from "../client";
import { parse } from "../http";
import * as S from "../schemas";
import agentsJson from "./data/agents.json";
import ambientJson from "./data/ambient.json";
import attacksJson from "./data/attacks.json";
import controlsJson from "./data/controls.json";
import eventsJson from "./data/events.json";
import linksJson from "./data/links.json";
import reportsJson from "./data/reports.json";
import reputationJson from "./data/reputation.json";
import runsJson from "./data/runs.json";

const load = <T>(resource: Resource, schema: z.ZodType<T>, json: unknown, file: string): T =>
  parse(schema, fromBackend(resource, structuredClone(json)), `demo/data/${file}.json`);

const AmbientEvent = S.NetworkEvent.omit({ id: true, at: true });
type AmbientEvent = z.infer<typeof AmbientEvent>;

const ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;

/** Moves every timestamp so the newest event in the samples happened just now. */
function shiftTimes<T>(value: T, by: number): T {
  if (typeof value === "string") return (ISO.test(value) ? new Date(Date.parse(value) + by).toISOString() : value) as T;
  if (Array.isArray(value)) return value.map((v) => shiftTimes(v, by)) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftTimes(v, by)])) as T;
  }
  return value;
}

function loadState() {
  const state = {
    agents: load("agents", z.array(S.Agent), agentsJson, "agents"),
    links: load("links", z.array(S.Link), linksJson, "links"),
    events: load("events", z.array(S.NetworkEvent), eventsJson, "events"),
    reputation: load("reputation", z.record(z.string(), z.array(S.ReputationEntry)), reputationJson, "reputation"),
    attacks: load("attacks", z.array(S.Attack), attacksJson, "attacks"),
    runs: load("runs", z.array(S.Run), runsJson, "runs"),
    reports: load("reports", z.array(S.Report), reportsJson, "reports"),
    controls: load("controls", S.ControlState, controlsJson, "controls"),
  };
  const newest = Math.max(...state.events.map((e) => Date.parse(e.at)));
  return shiftTimes(state, Date.now() - newest);
}

const EVENT_FOR_STEP: Record<S.StepKind, S.EventKind> = {
  assign: "hire", submit: "submit", verify: "verify", reject: "reject", penalize: "quarantine",
  discover: "request", select: "hire", resubmit: "submit", reverify: "verify", complete: "recover",
};

interface LiveRun { run: S.Run; steps: S.RunStep[]; report: S.Report | null; elapsed: number; wait: number }

const TICK_MS = 200;
const AMBIENT_MS = 4200;

export class DemoApi implements TraceCrewApi {
  readonly mode = "demo" as const;
  private state = loadState();
  /** The recordings that new attack runs replay. */
  private readonly templates = { runs: structuredClone(this.state.runs), reports: structuredClone(this.state.reports) };
  private readonly ambient = load("events", z.array(AmbientEvent), ambientJson, "ambient");
  private listeners = new Set<(event: S.NetworkEvent) => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private live: LiveRun | null = null;
  private discoveries = new Map<string, S.DiscoveryResult>();
  private waitingHires = new Map<string, AmbientEvent>();
  private skipped = new Set<string>();
  private ambientIndex = 0;
  private ambientWait = 2500;
  private counter = 5000;
  private readonly latency: number;

  constructor(latency = 260) {
    this.latency = latency;
  }

  // Reads
  getAgents() { return this.reply(() => this.state.agents); }
  getLinks() { return this.reply(() => this.state.links); }
  getEvents(limit = 100) { return this.reply(() => this.state.events.slice(-limit).reverse()); }
  getReputation(agentId: string) { return this.reply(() => this.state.reputation[agentId] ?? []); }
  getAttacks() { return this.reply(() => this.state.attacks); }
  getRuns() { return this.reply(() => [...this.state.runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt))); }
  getReports() { return this.reply(() => [...this.state.reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt))); }
  getControls() { return this.reply(() => this.state.controls); }
  getRun(runId: string) {
    return this.reply(() => {
      const run = this.state.runs.find((r) => r.id === runId);
      if (!run) throw new ApiError("http", `There is no run called ${runId}.`, 404);
      return run;
    });
  }

  // Actions
  discover(request: S.DiscoveryRequest) {
    return this.reply(() => {
      this.requireRunning();
      const candidates = this.state.agents
        .filter((a) => a.role === "worker" && a.capabilities.includes(request.capability))
        .map((a) => scoreAgent(a, request.capability, request.minReputation))
        .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);
      const result: S.DiscoveryResult = {
        id: this.nextId("discovery"),
        task: request.task,
        capability: request.capability,
        candidates,
        selectedId: candidates.find((c) => c.eligible)?.agentId ?? null,
      };
      this.discoveries.set(result.id, result);
      this.emit({ kind: "request", actorId: this.requester(), targetId: null, task: request.task, message: `Who can take this on? ${request.task}`, reason: `Needs ${request.capability}, reputation ${request.minReputation} or higher.`, runId: null, delta: null });
      return result;
    }, 900);
  }

  assign(discoveryId: string, agentId: string) {
    return this.reply(() => {
      this.requireRunning();
      const discovery = this.discoveries.get(discoveryId);
      const candidate = discovery?.candidates.find((c) => c.agentId === agentId);
      if (!discovery || !candidate) throw new ApiError("http", "This search has expired. Run it again.", 404);
      const agent = this.agent(agentId);
      if (!agent || agent.status === "quarantined") throw new ApiError("blocked", `${agent?.name ?? agentId} can't be hired right now.`, 409);
      const hire: AmbientEvent = { kind: "hire", actorId: this.requester(), targetId: agentId, task: discovery.task, message: `${agent.name}, the job is yours.`, reason: `Scored ${candidate.score} of 100 in discovery.`, runId: null, delta: null };
      if (this.state.controls.autonomy === "supervised") {
        this.queueApproval(hire);
        return { queued: true };
      }
      this.emit(hire);
      return { queued: false };
    });
  }

  launchAttack(attackId: string) {
    return this.reply(() => {
      this.requireRunning();
      if (this.live) throw new ApiError("blocked", "Another attack is still running. Wait for it to finish.", 409);
      const template = this.templates.runs.find((r) => r.attackId === attackId);
      if (!template) throw new ApiError("http", `There is no attack called ${attackId}.`, 404);
      const reportTemplate = this.templates.reports.find((r) => r.id === template.reportId);
      const now = new Date().toISOString();
      const run: S.Run = { ...structuredClone(template), id: this.nextId("run"), startedAt: now, status: "running", steps: [], reportId: null };
      this.restoreForExercise(template);
      const report = reportTemplate ? { ...structuredClone(reportTemplate), id: this.nextId("report"), runId: run.id } : null;
      this.live = { run, steps: structuredClone(template.steps), report, elapsed: 0, wait: 0 };
      this.state.runs.push(run);
      this.advanceRun(0);
      this.start();
      return run;
    });
  }

  sendControl(command: S.ControlCommand) {
    return this.reply(() => {
      const { controls } = this.state;
      const say = (message: string, targetId: string | null = null) =>
        this.emit({ kind: "control", actorId: "operator", targetId, task: null, message, reason: command.reason, runId: null, delta: null });
      switch (command.type) {
        case "set_autonomy": {
          controls.autonomy = command.autonomy;
          const label = { autonomous: "Let agents hire on their own", supervised: "Required approval for every hire", halted: "Stopped the network" }[command.autonomy];
          this.audit(label, command.reason);
          say(`${label}.`);
          if (command.autonomy === "autonomous") {
            for (const approval of [...controls.approvals]) this.settle(approval.id, true);
          }
          break;
        }
        case "freeze_reputation":
          controls.reputationFrozen = command.frozen;
          this.audit(command.frozen ? "Froze reputation scores" : "Unfroze reputation scores", command.reason);
          say(command.frozen ? "Froze reputation scores." : "Unfroze reputation scores.");
          break;
        case "quarantine_agent":
        case "release_agent": {
          const agent = this.agent(command.agentId);
          if (!agent) throw new ApiError("http", "That agent is not in the network.", 404);
          const isolate = command.type === "quarantine_agent";
          agent.status = isolate ? "quarantined" : "idle";
          agent.load = 0;
          agent.currentTask = null;
          if (!isolate) this.unblock(agent.id);
          const label = `${isolate ? "Isolated" : "Released"} ${agent.name}`;
          this.audit(label, command.reason);
          say(`${label}.`, agent.id);
          break;
        }
        case "resolve_approval": {
          const approval = controls.approvals.find((a) => a.id === command.approvalId);
          if (!approval) throw new ApiError("http", "Someone already answered this request.", 409);
          const name = this.agent(approval.candidateId)?.name ?? approval.candidateId;
          this.audit(`${command.approve ? "Approved" : "Refused"} hiring ${name}`, command.reason);
          this.settle(approval.id, command.approve);
          break;
        }
      }
      return controls;
    });
  }

  subscribe(onEvent: (event: S.NetworkEvent) => void, onStatus: (status: LiveStatus) => void) {
    this.listeners.add(onEvent);
    onStatus("live");
    this.start();
    return () => {
      this.listeners.delete(onEvent);
      if (this.listeners.size === 0 && !this.live) this.stop();
    };
  }

  async reset() {
    this.state = loadState();
    this.live = null;
    this.discoveries.clear();
    this.waitingHires.clear();
    this.skipped.clear();
    this.ambientIndex = 0;
    this.ambientWait = 2500;
  }

  /** Moves the network forward. The timer calls it, and so do the tests. */
  tick(ms: number) {
    if (this.state.controls.autonomy === "halted") return;
    if (this.live) this.advanceRun(ms);
    else this.advanceAmbient(ms);
  }

  // Simulation
  private start() { this.timer ??= setInterval(() => this.tick(TICK_MS), TICK_MS); }
  private stop() { clearInterval(this.timer); this.timer = undefined; }

  private advanceRun(ms: number) {
    const live = this.live;
    if (!live) return;
    live.wait -= ms;
    live.elapsed += ms;
    if (live.wait > 0) return;
    const step = live.steps.shift();
    if (!step) {
      this.live = null;
      this.ambientWait = AMBIENT_MS;
      return;
    }
    live.wait = STEP_MS[step.kind];
    const { run } = live;
    if (step.reputation) {
      if (this.state.controls.reputationFrozen) {
        step.reputation = null;
        step.detail += " Scores are frozen, so no points changed.";
        if (step.kind === "penalize") step.title = `${this.agent(run.faultyAgentId)?.name ?? "The agent"} is isolated`;
      }
    }
    run.steps = [...run.steps, step];
    const target = {
      assign: run.faultyAgentId, submit: run.verifierId, verify: run.faultyAgentId, reject: run.faultyAgentId,
      penalize: run.faultyAgentId, discover: null, select: run.replacementId, resubmit: run.verifierId,
      reverify: run.replacementId, complete: run.replacementId,
    }[step.kind];
    if (step.kind === "penalize") {
      const faulty = this.agent(run.faultyAgentId);
      if (faulty) { faulty.status = "quarantined"; faulty.load = 0; faulty.currentTask = null; faulty.tasksRejected += 1; }
      this.block(run.requesterId, run.faultyAgentId);
    }
    if (step.kind === "complete") {
      run.status = "recovered";
      if (live.report) {
        live.report.createdAt = new Date().toISOString();
        run.reportId = live.report.id;
        this.state.reports.push(live.report);
      }
    }
    this.emit({
      kind: EVENT_FOR_STEP[step.kind], actorId: step.actorId, targetId: target, task: run.task,
      message: `${step.title}.`, reason: step.detail, runId: run.id,
      delta: step.reputation ? step.reputation.to - step.reputation.from : null,
    }, step.reputation?.agentId);
  }

  private advanceAmbient(ms: number) {
    if ([...this.waitingHires.values()].some((h) => this.ambient.includes(h))) return;
    this.ambientWait -= ms;
    if (this.ambientWait > 0) return;
    this.ambientWait = AMBIENT_MS;
    for (let tries = 0; tries < this.ambient.length; tries++) {
      if (this.ambientIndex === this.ambient.length) { this.ambientIndex = 0; this.skipped.clear(); }
      const next = this.ambient[this.ambientIndex++]!;
      if (next.task && this.skipped.has(next.task)) continue;
      const isolated = [next.actorId, next.targetId].some((id) => id && this.agent(id)?.status === "quarantined");
      if (isolated) { if (next.task && next.kind !== "bid") this.skipped.add(next.task); continue; }
      if (next.kind === "hire" && this.state.controls.autonomy === "supervised") this.queueApproval(next);
      else this.emit(next);
      return;
    }
  }

  private emit(partial: Omit<S.NetworkEvent, "id" | "at">, scoredId = partial.actorId) {
    const event: S.NetworkEvent = { ...partial, id: this.nextId("evt"), at: new Date().toISOString() };
    if (event.delta !== null && this.state.controls.reputationFrozen) {
      event.delta = null;
      event.message = "I earned a point, but scores are frozen.";
    }
    this.applyToAgents(event, scoredId);
    this.state.events = [...this.state.events.slice(-499), event];
    this.listeners.forEach((listener) => listener(event));
  }

  private applyToAgents(event: S.NetworkEvent, scoredId: string) {
    const actor = this.agent(event.actorId);
    const target = event.targetId ? this.agent(event.targetId) : undefined;
    if (event.kind === "hire" && target) {
      Object.assign(target, { status: "working", currentTask: event.task, load: Math.min(0.9, target.load + 0.3) });
      this.countLink(event.actorId, target.id, "hire");
    }
    if (event.kind === "submit" && target?.role === "verifier") {
      Object.assign(target, { status: "verifying", currentTask: event.task });
      this.countLink(event.actorId, target.id, "verify");
    }
    if (event.kind === "verify" && actor?.role === "verifier" && !event.runId) {
      Object.assign(actor, { status: "idle", currentTask: null });
      if (target?.role === "worker") this.finish(target);
    }
    if (event.kind === "recover") {
      if (target) this.finish(target);
      for (const a of this.state.agents) if (a.role === "verifier" && a.currentTask === event.task) Object.assign(a, { status: "idle", currentTask: null });
    }
    if (event.kind === "vouch" && target) this.countLink(event.actorId, target.id, "vouch");
    if (event.delta !== null) this.score(scoredId, event.delta, event.reason ?? event.message);
  }

  private finish(agent: S.Agent) {
    Object.assign(agent, { status: "idle", currentTask: null, load: Math.max(0.1, Math.round((agent.load - 0.3) * 100) / 100), tasksCompleted: agent.tasksCompleted + 1 });
  }

  private score(agentId: string, delta: number, reason: string) {
    const agent = this.agent(agentId);
    if (!agent) return;
    const score = Math.max(0, Math.min(100, agent.reputation + delta));
    if (score === agent.reputation) return;
    (this.state.reputation[agentId] ??= []).push({ at: new Date().toISOString(), score, delta: score - agent.reputation, reason });
    agent.reputation = score;
  }

  /** A repeated exercise starts from the same scores as the recording. */
  private restoreForExercise(template: S.Run) {
    for (const step of template.steps) {
      if (!step.reputation) continue;
      const agent = this.agent(step.reputation.agentId);
      if (!agent) continue;
      this.score(agent.id, step.reputation.from - agent.reputation, "Score restored for a new exercise");
      if (agent.id === template.faultyAgentId) { agent.status = "idle"; this.unblock(agent.id); }
    }
  }

  private countLink(source: string, target: string, kind: S.Link["kind"]) {
    const link = this.state.links.find((l) => l.source === source && l.target === target && l.kind === kind);
    if (link) link.count += 1;
    else this.state.links.push({ id: `${source}-${target}-${kind}`, source, target, kind, count: 1 });
  }
  private block(source: string, target: string) {
    this.state.links = this.state.links.filter((l) => l.source !== target && l.target !== target);
    this.state.links.push({ id: `${source}-${target}-blocked`, source, target, kind: "blocked", count: 1 });
  }
  private unblock(agentId: string) {
    this.state.links = this.state.links.filter((l) => !(l.kind === "blocked" && l.target === agentId));
  }

  private queueApproval(hire: AmbientEvent) {
    const id = this.nextId("approval");
    this.waitingHires.set(id, hire);
    this.state.controls.approvals.push({ id, at: new Date().toISOString(), requesterId: hire.actorId, candidateId: hire.targetId!, task: hire.task ?? "", reason: hire.reason ?? "" });
    this.emit({ kind: "control", actorId: hire.actorId, targetId: hire.targetId, task: hire.task, message: `I want to hire ${this.agent(hire.targetId!)?.name}. Waiting for approval.`, reason: hire.reason, runId: null, delta: null });
  }

  private settle(approvalId: string, approve: boolean) {
    const { controls } = this.state;
    const hire = this.waitingHires.get(approvalId);
    controls.approvals = controls.approvals.filter((a) => a.id !== approvalId);
    this.waitingHires.delete(approvalId);
    if (!hire) return;
    if (approve) this.emit(hire);
    else if (hire.task) this.skipped.add(hire.task);
  }

  private audit(action: string, reason: string) {
    this.state.controls.audit.unshift({ id: this.nextId("audit"), at: new Date().toISOString(), operator: "Operator", action, reason: reason || "No reason given" });
  }

  private requireRunning() {
    if (this.state.controls.autonomy === "halted") throw new ApiError("blocked", "The network is stopped. Resume it in Controls first.", 423);
  }
  private requester() { return this.state.agents.find((a) => a.role === "requester")?.id ?? "operator"; }
  private agent(id: string) { return this.state.agents.find((a) => a.id === id); }
  private nextId(prefix: string) { return `${prefix}-${this.counter++}`; }

  private async reply<T>(produce: () => T, delay = this.latency): Promise<T> {
    if (delay > 0 && this.latency > 0) await new Promise((r) => setTimeout(r, delay));
    return structuredClone(produce());
  }
}
