import { describe, expect, it } from "vitest";
import { DemoApi } from "./demo-api";
import { playLength, progressAt, timeSteps } from "@/lib/playback";
import { fromBackend } from "../adapters";
import { parse } from "../http";
import * as S from "../schemas";

const finish = (api: DemoApi) => { for (let i = 0; i < 200; i++) api.tick(200); };
const find = async (api: DemoApi, id: string) => (await api.getAgents()).find((a) => a.id === id)!;

describe("demo network", () => {
  it("runs every attack through to recovery with a report", async () => {
    const api = new DemoApi(0);
    for (const attack of await api.getAttacks()) {
      const { id } = await api.launchAttack(attack.id);
      finish(api);
      const run = await api.getRun(id);
      expect(run.status).toBe("recovered");
      expect(run.steps).toHaveLength(10);
      expect((await api.getReports()).some((r) => r.id === run.reportId && r.runId === id)).toBe(true);
      const drop = run.steps.find((s) => s.kind === "penalize")!.reputation!;
      const faulty = await find(api, run.faultyAgentId);
      expect(faulty.reputation).toBe(drop.to);
      expect(faulty.status).toBe("quarantined");
      expect((await api.getReputation(faulty.id)).at(-1)!.score).toBe(drop.to);
    }
  });

  it("gives the same result when an attack is repeated", async () => {
    const api = new DemoApi(0);
    for (let i = 0; i < 2; i++) { await api.launchAttack("fabricated-result"); finish(api); }
    expect((await find(api, "vesper")).reputation).toBe(47);
    expect((await find(api, "abacus")).reputation).toBe(93);
  });

  it("freezes a run in place while stopped and continues it on resume", async () => {
    const api = new DemoApi(0);
    const { id } = await api.launchAttack("fabricated-result");
    for (let i = 0; i < 20; i++) api.tick(200);
    await api.sendControl({ type: "set_autonomy", autonomy: "halted", reason: "" });
    const before = (await api.getRun(id)).steps.length;
    finish(api);
    expect((await api.getRun(id)).steps).toHaveLength(before);
    await expect(api.launchAttack("forged-citation")).rejects.toThrow("stopped");
    await api.sendControl({ type: "set_autonomy", autonomy: "autonomous", reason: "" });
    finish(api);
    expect((await api.getRun(id)).status).toBe("recovered");
  });

  it("queues hires for approval when supervised", async () => {
    const api = new DemoApi(0);
    await api.sendControl({ type: "set_autonomy", autonomy: "supervised", reason: "" });
    const found = await api.discover({ task: "Check a ledger", capability: "reconciliation", minReputation: 60 });
    expect(found.selectedId).toBe("abacus");
    expect(found.candidates.find((c) => c.agentId === "vesper")!.eligible).toBe(false);
    expect(await api.assign(found.id, "abacus")).toEqual({ queued: true });
    const { approvals } = await api.getControls();
    const after = await api.sendControl({ type: "resolve_approval", approvalId: approvals[0]!.id, approve: true, reason: "" });
    expect(after.approvals).toHaveLength(0);
    expect((await find(api, "abacus")).currentTask).toBe("Check a ledger");
  });

  it("changes no scores while reputation is frozen", async () => {
    const api = new DemoApi(0);
    await api.launchAttack("fabricated-result");
    await api.sendControl({ type: "freeze_reputation", frozen: true, reason: "" });
    finish(api);
    expect((await find(api, "vesper")).reputation).toBe(82);
  });
});

describe("playback", () => {
  it("treats a missing step as done once a later one starts", async () => {
    const run = await new DemoApi(0).getRun("run-1042");
    const steps = run.steps.filter((s) => s.kind !== "penalize");
    const timed = timeSteps(steps);
    expect(progressAt(timed, 0).penalize).toBe(0);
    expect(progressAt(timed, playLength({ ...run, steps })).penalize).toBe(1);
  });
});

describe("backend adapter", () => {
  it("accepts FastAPI style snake_case and naive datetimes", () => {
    const event = parse(S.NetworkEvent, fromBackend("event", { id: "1", at: "2026-12-28T09:00:00.123456", kind: "hire", actor_id: "a", target_id: "b", message: "hi", run_id: null }), "event");
    expect(event).toMatchObject({ actorId: "a", targetId: "b", at: "2026-12-28T09:00:00.123456Z" });
  });
  it("names the field that is wrong", () => {
    expect(() => parse(S.NetworkEvent, { id: "1" }, "/api/events")).toThrow(/\/api\/events: field "/);
  });
});
