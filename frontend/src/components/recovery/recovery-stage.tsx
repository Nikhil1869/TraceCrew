import { Check, ShieldX, X } from "lucide-react";
import { useMemo, type CSSProperties } from "react";
import type { Agent, Candidate, EvidenceCheck, Run, StepKind } from "@/api";
import { AgentMark } from "@/components/agent-mark";
import { useWidth } from "@/hooks/use-size";
import { progressAt, type TimedStep } from "@/lib/playback";
import { cn } from "@/lib/utils";
import { layoutStage, pointAt, SLOTS, toPath, type Box, type Pt } from "./geometry";

type Progress = Record<StepKind, number>;
type Tone = "trace" | "pass" | "fault";

const COLOR: Record<Tone, string> = { trace: "var(--trace-fill)", pass: "var(--pass)", fault: "var(--fault)" };
const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const part = (p: number, from: number, to: number) => Math.max(0, Math.min(1, (p - from) / (to - from)));
const at = (b: Box): CSSProperties => ({ left: b.x, top: b.y, width: b.w, height: b.h });

interface Props { run: Run; timed: TimedStep[]; time: number; lookup: (id: string) => Agent | undefined }

/** The whole picture is a function of `time`, so it can be scrubbed, paused and replayed. */
export function RecoveryStage({ run, timed, time, lookup }: Props) {
  const [ref, width] = useWidth();
  const p = progressAt(timed, time);
  const step = (kind: StepKind) => run.steps.find((s) => s.kind === kind);
  const firstChecks = step("verify")?.checks ?? [];
  const secondChecks = step("reverify")?.checks ?? [];

  const candidates = useMemo(() => {
    const all = (run.steps.find((s) => s.kind === "discover")?.candidates ?? []).filter((c) => c.agentId !== run.faultyAgentId);
    const top = all.slice(0, SLOTS - 1);
    const winner = all.find((c) => c.agentId === run.replacementId);
    return winner && !top.includes(winner) ? [winner, ...top.slice(0, SLOTS - 2)] : top;
  }, [run]);

  const checkCount = Math.max(firstChecks.length, secondChecks.length, 4);
  const layout = useMemo(() => layoutStage(Math.max(width, 280), checkCount), [width, checkCount]);
  const winner = candidates.findIndex((c) => c.agentId === run.replacementId) + 1;

  const cut = p.penalize > 0.15;
  const accepted = p.complete;
  const second = p.resubmit > 0;
  const penalty = step("penalize")?.reputation;
  const reward = step("complete")?.reputation;

  return (
    <div ref={ref} className="relative w-full" style={{ height: layout.height }} role="img" aria-label={describe(run, p, lookup)}>
      {width > 0 && (
        <>
          <svg aria-hidden className="absolute inset-0 overflow-visible" width={width} height={layout.height} fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Unused routes */}
            {layout.toAgent.map((path, i) => <path key={`a${i}`} d={toPath(path)} stroke="var(--border)" strokeWidth={1.5} />)}
            {layout.toGate.map((path, i) => <path key={`g${i}`} d={toPath(path)} stroke="var(--border)" strokeWidth={1.5} />)}
            <path d={toPath(layout.out)} stroke="var(--border)" strokeWidth={1.5} />

            {/* First attempt: routed in gold, then cut */}
            <Trace points={layout.toAgent[0]!} progress={ease(p.assign)} tone={cut ? "fault" : "trace"} cut={part(p.penalize, 0.15, 0.6)} />
            <Trace points={layout.toGate[0]!} progress={ease(part(p.submit, 0.15, 0.9))} tone={p.reject > 0 ? "fault" : "trace"} cut={part(p.penalize, 0.15, 0.6)} />

            {/* The search probes every open route */}
            {p.discover > 0 && p.resubmit === 0 && candidates.map((c, i) => {
              const reach = ease(part(p.discover, i * 0.08, 0.4 + i * 0.08));
              const lost = p.select > 0 && i + 1 !== winner;
              return (
                <path key={c.agentId} d={toPath(layout.toAgent[i + 1]!)} pathLength={100} stroke={COLOR.trace} strokeWidth={1.5}
                  strokeDasharray={dashes(reach)} opacity={(lost ? 1 - part(p.select, 0, 0.4) : 1) * 0.8} />
              );
            })}

            {/* Second attempt */}
            {winner > 0 && (
              <>
                <Trace points={layout.toAgent[winner]!} progress={ease(part(p.select, 0.25, 1))} tone={accepted > 0.3 ? "pass" : "trace"} />
                <Trace points={layout.toGate[winner]!} progress={ease(part(p.resubmit, 0.15, 0.9))} tone={p.reverify === 1 ? "pass" : "trace"} />
              </>
            )}
            <Trace points={layout.out} progress={ease(part(accepted, 0, 0.45))} tone="pass" />

            <Packet points={layout.toAgent[0]!} progress={part(p.assign, 0, 0.95)} tone="trace" />
            <Packet points={layout.toGate[0]!} progress={part(p.submit, 0.15, 0.9)} tone="trace" />
            <Packet points={[...layout.toGate[0]!].reverse()} progress={part(p.reject, 0.15, 1) * 0.55} tone="fault" fade={part(p.reject, 0.75, 1)} show={p.reject > 0.15 && p.reject < 1} />
            {winner > 0 && <Packet points={layout.toAgent[winner]!} progress={part(p.select, 0.25, 0.97)} tone="trace" />}
            {winner > 0 && <Packet points={layout.toGate[winner]!} progress={part(p.resubmit, 0.15, 0.9)} tone="trace" />}
            <Packet points={layout.out} progress={part(accepted, 0, 0.42)} tone="pass" />
          </svg>

          <TaskCard box={layout.task} run={run} requester={lookup(run.requesterId)} active={p.assign > 0} portrait={layout.portrait} />

          <AgentSlot
            box={layout.agents[0]!}
            agent={lookup(run.faultyAgentId)}
            id={run.faultyAgentId}
            score={penalty ? penalty.from + (penalty.to - penalty.from) * ease(part(p.penalize, 0.1, 0.85)) : undefined}
            change={penalty && p.penalize > 0.1 ? penalty.to - penalty.from : undefined}
            state={cut ? "isolated" : p.reject > 0.1 ? "faulty" : p.assign > 0.9 ? "active" : "idle"}
            caption={cut ? "Isolated" : p.reject > 0.1 ? "Rejected" : p.submit === 1 ? "Submitted" : p.assign > 0.9 ? "Hired" : "Bidding"}
          />

          {layout.agents.slice(1).map((box, i) => {
            const c = candidates[i];
            const shown = c ? part(p.discover, 0.2 + i * 0.08, 0.5 + i * 0.08) : 0;
            if (!c || shown === 0) return <OpenSlot key={i} box={box} />;
            const isWinner = i + 1 === winner;
            const chosen = isWinner && p.select > 0.25;
            const rewarded = isWinner && reward && accepted > 0.45;
            return (
              <AgentSlot
                key={i}
                box={box}
                agent={lookup(c.agentId)}
                id={c.agentId}
                score={reward && isWinner ? reward.from + (reward.to - reward.from) * part(accepted, 0.45, 0.9) : c.reputation * 100}
                change={rewarded ? reward.to - reward.from : undefined}
                state={accepted > 0.3 && isWinner ? "verified" : chosen ? "active" : p.select > 0 ? "lost" : "idle"}
                match={p.resubmit > 0 && isWinner ? undefined : { candidate: c, progress: part(p.discover, 0.35 + i * 0.08, 0.75 + i * 0.08) }}
                caption={accepted > 0.3 ? "Verified" : p.resubmit === 1 ? "Submitted" : "Hired"}
                opacity={shown}
              />
            );
          })}

          <Gate
            box={layout.gate}
            verifier={lookup(run.verifierId)}
            checks={second ? secondChecks : firstChecks}
            placeholders={checkCount}
            arrived={second ? p.resubmit > 0.9 : p.submit > 0.9}
            progress={second ? p.reverify : p.verify}
            verdict={second ? (p.reverify === 1 ? "pass" : null) : p.reject > 0 ? "fault" : null}
            attempt={second ? 2 : 1}
            flash={second ? 0 : p.reject}
          />

          <div style={at(layout.accept)} className={cn("absolute flex flex-col items-center justify-center rounded-lg border text-center transition-colors duration-500", accepted > 0.42 ? "border-pass bg-pass/12" : "border-dashed border-line")}>
            {accepted > 0.42
              ? <><Check className="size-5 text-pass" strokeWidth={2.5} /><p className="mt-1 text-[15px] font-semibold">Accepted</p></>
              : <p className="px-2 text-[13px] text-muted-foreground">Waiting for verified work</p>}
          </div>
        </>
      )}
    </div>
  );
}

/** A dashed line that grows from its start, for a path with pathLength 100. */
function dashes(progress: number) {
  const reach = progress * 100;
  if (reach <= 0) return "0 100";
  const list: number[] = [];
  let used = 0;
  while (used < reach) { const d = Math.min(2.2, reach - used); list.push(d, 1.8); used += 4; }
  list.push(0, 200);
  return list.join(" ");
}

function Trace({ points, progress, tone, cut = 0 }: { points: Pt[]; progress: number; tone: Tone; cut?: number }) {
  if (progress <= 0) return null;
  const d = toPath(points);
  // Cutting opens a gap in the middle that ends as two stubs.
  const gap = cut * 56;
  const dash = cut > 0 ? `${50 - gap / 2} ${gap} ${50 - gap / 2} 200` : `${progress * 100} 200`;
  const ends = cut > 0.1 ? [pointAt(points, 0.5 - gap / 200), pointAt(points, 0.5 + gap / 200)] : [];
  return (
    <g stroke={COLOR[tone]} style={{ transition: "stroke 300ms" }}>
      <path d={d} pathLength={100} strokeDasharray={dash} strokeWidth={11} opacity={tone === "fault" ? 0.1 : 0.16} strokeLinecap="butt" />
      <path d={d} pathLength={100} strokeDasharray={dash} strokeWidth={3} strokeLinecap="butt" />
      {ends.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4} fill="var(--background)" strokeWidth={2} />)}
    </g>
  );
}

function Packet({ points, progress, tone, fade = 0, show }: { points: Pt[]; progress: number; tone: Tone; fade?: number; show?: boolean }) {
  if (!(show ?? (progress > 0 && progress < 1))) return null;
  const [x, y] = pointAt(points, ease(progress));
  return (
    <g className="packet" transform={`translate(${x} ${y})`} opacity={1 - fade}>
      <circle r={13 + fade * 10} fill={COLOR[tone]} opacity={0.22} />
      <rect x={-7} y={-7} width={14} height={14} rx={3} fill={COLOR[tone]} stroke="var(--background)" strokeWidth={2} transform={`rotate(${fade * 60})`} />
    </g>
  );
}

function TaskCard({ box, run, requester, active, portrait }: { box: Box; run: Run; requester: Agent | undefined; active: boolean; portrait: boolean }) {
  return (
    <div style={at(box)} className={cn("absolute flex flex-col justify-between overflow-hidden rounded-lg border bg-card p-3 transition-colors duration-300", active ? "border-trace-fill/70" : "border-line")}>
      <p className={cn("font-medium leading-snug", portrait ? "line-clamp-1" : "line-clamp-4")}>{run.task}</p>
      <div className="flex items-center gap-2">
        {requester && <AgentMark name={requester.name} role={requester.role} size={26} />}
        <span className="truncate text-[13px] text-muted-foreground">from {requester?.name ?? run.requesterId}</span>
      </div>
    </div>
  );
}

function OpenSlot({ box }: { box: Box }) {
  return (
    <div style={at(box)} className="absolute flex items-center rounded-lg border border-dashed border-border bg-background px-3">
      <span className="size-2 rounded-full border border-line" />
    </div>
  );
}

type SlotState = "idle" | "active" | "faulty" | "isolated" | "lost" | "verified";

function AgentSlot({ box, agent, id, score, change, state, caption, match, opacity = 1 }: {
  box: Box; agent: Agent | undefined; id: string; score: number | undefined; change?: number | undefined; state: SlotState; caption: string;
  match?: { candidate: Candidate; progress: number } | undefined; opacity?: number;
}) {
  const name = agent?.name ?? id;
  const value = Math.round(score ?? agent?.reputation ?? 0);
  const bad = state === "faulty" || state === "isolated";
  return (
    <div
      style={{ ...at(box), opacity: state === "lost" ? 0.45 : opacity }}
      className={cn(
        "absolute flex items-center gap-3 overflow-hidden rounded-lg border bg-card px-3 transition-[border-color,opacity] duration-300",
        bad ? "border-fault" : state === "active" ? "border-trace-fill" : state === "verified" ? "border-pass" : "border-line",
        state === "isolated" && "hatch border-dashed",
      )}
    >
      <AgentMark name={name} role={agent?.role ?? "worker"} status={bad ? "quarantined" : state === "active" ? "working" : "idle"} size={34} className={state === "verified" ? "text-pass" : undefined} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{name}</p>
        {match && state !== "active" ? (
          <p className="num truncate text-[13px] text-muted-foreground">Match {Math.round(match.candidate.score * match.progress)}</p>
        ) : (
          <p className={cn("truncate text-[13px]", bad ? "text-fault" : state === "verified" ? "text-pass" : state === "active" ? "text-trace" : "text-muted-foreground")}>{caption}</p>
        )}
      </div>
      <div className="text-right">
        <p className="num text-xl leading-none font-semibold">
          {change !== undefined && <span className={cn("mr-1.5 text-[13px] font-medium", change < 0 ? "text-fault" : "text-pass")}>{change < 0 ? `−${-change}` : `+${change}`}</span>}
          {value}
        </p>
        <p className="narrow mt-1 text-xs text-muted-foreground">reputation</p>
      </div>
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-muted">
        <span className={cn("block h-full", bad ? "bg-fault" : state === "verified" ? "bg-pass" : "bg-line")} style={{ width: `${value}%` }} />
      </span>
    </div>
  );
}

function Gate({ box, verifier, checks, placeholders, arrived, progress, verdict, attempt, flash }: {
  box: Box; verifier: Agent | undefined; checks: EvidenceCheck[]; placeholders: number; arrived: boolean; progress: number; verdict: "pass" | "fault" | null; attempt: number; flash: number;
}) {
  const count = Math.max(checks.length, 1);
  const shake = flash > 0 && flash < 0.4 ? Math.sin(flash * 60) * 4 * (1 - flash / 0.4) : 0;
  return (
    <div
      style={{ ...at(box), transform: `translateX(${shake}px)` }}
      className={cn("absolute overflow-hidden rounded-lg border-2 bg-card transition-colors duration-200", verdict === "fault" ? "border-fault" : verdict === "pass" ? "border-pass" : arrived ? "border-trace-fill" : "border-line")}
    >
      <div className={cn("flex h-11 items-center gap-2 border-b px-3 transition-colors", verdict === "fault" ? "bg-fault/14" : verdict === "pass" ? "bg-pass/12" : "")}>
        {verifier && <AgentMark name={verifier.name} role={verifier.role} size={24} status={arrived ? "verifying" : "idle"} />}
        <p className="min-w-0 flex-1 truncate font-semibold">{verdict === "fault" ? "Rejected" : verdict === "pass" ? "Verified" : (verifier?.name ?? "Verification")}</p>
        {verdict === "fault" ? <ShieldX className="size-4 text-fault" /> : <span className="narrow text-xs whitespace-nowrap text-muted-foreground">attempt {attempt}</span>}
      </div>
      <ul>
        {Array.from({ length: Math.max(checks.length, checks.length ? 0 : placeholders) }, (_, i) => {
          const check = checks[i];
          const done = check && progress >= (i + 0.8) / count;
          const scanning = check && !done && progress > i / count;
          return (
            <li key={i} className={cn("relative flex h-[45px] items-center gap-2 px-3 not-last:border-b", done && !check.pass && "bg-fault/8")}>
              {scanning && <span aria-hidden className="absolute inset-y-0 left-0 bg-trace-fill/16" style={{ width: `${part(progress * count, i, i + 0.8) * 100}%` }} />}
              {check ? (
                <>
                  <div className="relative min-w-0 flex-1 leading-tight">
                    <p className="truncate text-[13px]">{check.label}</p>
                    <p className="num truncate text-[13px] text-muted-foreground">
                      {!done ? (progress > 0 ? "Checking" : "Not checked yet") : check.pass ? check.found : (
                        <><s className="mr-1.5 decoration-fault">{check.claimed}</s><span className="font-medium text-foreground">{check.found}</span></>
                      )}
                    </p>
                  </div>
                  {done && (check.pass ? <Check className="size-4 shrink-0 text-pass" strokeWidth={2.75} /> : <X className="size-4 shrink-0 text-fault" strokeWidth={2.75} />)}
                </>
              ) : <span className="h-2 w-2/3 rounded-full bg-muted" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function describe(run: Run, p: Progress, lookup: Props["lookup"]) {
  const n = (id: string | null) => (id ? (lookup(id)?.name ?? id) : "a replacement");
  if (p.complete > 0) return `${n(run.replacementId)}'s work was verified and accepted.`;
  if (p.select > 0) return `${n(run.replacementId)} was hired to replace ${n(run.faultyAgentId)}.`;
  if (p.reject > 0) return `${n(run.verifierId)} rejected ${n(run.faultyAgentId)}'s work.`;
  return `${n(run.faultyAgentId)} is working on: ${run.task}.`;
}
