import type { Run, RunStep } from "@/api";
import { title, type Snapshot } from "@/api/live";

export function recoveryFrom(job: Snapshot): Run | null {
  if (job.scenario !== "bad-work" || job.status !== "completed") return null;
  const attempt = job.attempts[0];
  const replay = job.replays[0];
  const analyse = job.events.filter(e => (e.stage ?? e.packet?.body.stage) === "analyse");
  const assignment = analyse.find(e => e.kind === "assigned" && e.attempt === 1);
  const submission = analyse.find(e => e.kind === "result" && e.agent === attempt?.actor);
  const rejection = analyse.find(e => e.kind === "verification" && e.outcome === "incorrect");
  const selection = analyse.find(e => e.kind === "discovery" && e.seq > (rejection?.seq ?? 0));
  const retry = analyse.find(e => e.kind === "assigned" && e.attempt === 2);
  const correction = analyse.find(e => e.kind === "result" && e.agent === retry?.agent);
  const acceptance = analyse.find(e => e.kind === "verification" && e.outcome === "verified");
  if (!attempt || !replay || !assignment || !submission || !rejection
      || !selection || !retry?.agent || !correction || !acceptance || !job.report) return null;

  const start = Date.parse(assignment.time);
  const at = (event: { time: string }) => Math.max(0, Date.parse(event.time) - start);
  const diagnosis = job.report.diagnosis.category;
  const claimed = String(submission.packet?.body.payload && typeof submission.packet.body.payload === "object"
    && "category" in submission.packet.body.payload ? submission.packet.body.payload.category : "Unknown");
  const step = (kind: RunStep["kind"], event: { time: string }, actorId: string,
    heading: string, detail: string, extra: Partial<RunStep> = {}): RunStep => ({
    kind, at: at(event), actorId, title: heading, detail, checks: [], reputation: null, candidates: [], ...extra,
  });
  const candidates = (selection.candidates ?? []).filter(c => c.score !== null).map(c => ({
    agentId: c.agent, score: c.score!, reputation: c.reputation / 100, skill: Number(c.bonus > 0),
    availability: 1, cost: 0, eligible: true, note: `Score ${c.reputation} + ${c.bonus} − ${c.failure_cost}`,
  }));
  const reward = job.events.find(e => e.kind === "reputation" && e.agent === retry.agent && e.seq > correction.seq);
  const penalty = job.events.find(e => e.kind === "reputation" && e.agent === attempt.actor);
  const complete = job.events[job.events.length - 1];
  return { id: job.id, attackId: job.policy.penalty === 0 ? "no-penalty" : "bad-work", title: "Bad-work recovery",
    task: title(job.incident), requesterId: "scout", faultyAgentId: attempt.actor, verifierId: "judge",
    replacementId: retry.agent, status: "recovered", startedAt: assignment.time, reportId: job.id,
    steps: [
      step("assign", assignment, "scout", `Scout selects ${attempt.actor}`, "The analyst receives the signed source evidence."),
      step("submit", submission, attempt.actor, `${attempt.actor} signs the diagnosis`, `Claimed category: ${claimed}.`),
      step("verify", rejection, "judge", "Verifier checks the signed result", rejection.reason ?? attempt.reason, {
        checks: [{ label: "Incident category", claimed, found: diagnosis, pass: false }],
      }),
      step("reject", rejection, "judge", "Diagnosis rejected", attempt.reason),
      step("penalize", penalty ?? rejection, attempt.actor, `Reputation ${attempt.before} → ${attempt.after}`,
        "The outcome is committed to the reputation ledger.", {
          reputation: { agentId: attempt.actor, from: attempt.before, to: attempt.after },
        }),
      step("discover", selection, "scout", "Scout ranks eligible replacements", selection.reason ?? "The failed worker is excluded.", { candidates }),
      step("select", retry, retry.agent, `Scout reassigns to ${retry.agent}`, attempt.recovery),
      step("resubmit", correction, retry.agent, `${retry.agent} signs the corrected diagnosis`, `Verified category: ${diagnosis}.`),
      step("reverify", acceptance, "judge", "The corrected diagnosis passes", acceptance.reason ?? "", {
        checks: [{ label: "Incident category", claimed: diagnosis, found: diagnosis, pass: true }],
      }),
      step("complete", complete, retry.agent, "Verified report ready", job.report.runbook.reference, {
        reputation: reward?.previous !== undefined && reward.updated !== undefined
          ? { agentId: retry.agent, from: reward.previous, to: reward.updated } : null,
      }),
    ] };
}
