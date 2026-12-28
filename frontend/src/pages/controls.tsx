import { Check, X } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import type { Agent, Autonomy, ControlState } from "@/api";
import { AgentMark } from "@/components/agent-mark";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAgentLookup, useAgents, useControl, useControls } from "@/hooks/queries";
import { cn, dateTime, relativeTime } from "@/lib/utils";

const LEVELS: { value: Autonomy; label: string; detail: string }[] = [
  { value: "autonomous", label: "Autonomous", detail: "Agents hire, check and replace each other on their own." },
  { value: "supervised", label: "Supervised", detail: "Agents keep working, but every new hire waits for you." },
  { value: "halted", label: "Stopped", detail: "Nothing moves. Work in progress is held where it is." },
];

export default function ControlsPage() {
  const controls = useControls();
  if (controls.error && !controls.data) return <ErrorState error={controls.error} onRetry={() => void controls.refetch()} />;
  return (
    <>
      <PageHeader title="Controls">Step in at any time. Every action takes effect at once and is written to the audit log.</PageHeader>
      {!controls.data ? <div className="space-y-6"><Skeleton className="h-28" /><Skeleton className="h-64" /></div> : (
        <div className="grid gap-x-10 gap-y-10 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-10">
            <AutonomyLevel state={controls.data} />
            <Approvals state={controls.data} />
            <Isolation />
            <Freeze state={controls.data} />
          </div>
          <Audit state={controls.data} />
        </div>
      )}
    </>
  );
}

function AutonomyLevel({ state }: { state: ControlState }) {
  const control = useControl();
  const [next, setNext] = useState<Autonomy | null>(null);
  const level = LEVELS.find((l) => l.value === next);
  const waiting = state.approvals.length;
  return (
    <section aria-labelledby="autonomy">
      <h2 id="autonomy" className="mb-3 text-base font-semibold">How much agents decide</h2>
      <div className="grid gap-2 md:grid-cols-3">
        {LEVELS.map((l) => {
          const on = state.autonomy === l.value;
          return (
            <button key={l.value} type="button" aria-pressed={on} disabled={control.isPending} onClick={() => !on && setNext(l.value)}
              className={cn("rounded-lg border bg-card p-4 text-left transition-colors", on ? (l.value === "halted" ? "border-fault" : "border-trace-fill") : "border-border hover:border-muted-foreground")}>
              <span className="flex items-center justify-between font-semibold">{l.label}{on && <Check className={cn("size-4", l.value === "halted" ? "text-fault" : "text-trace")} aria-label="Current" />}</span>
              <span className="mt-1 block text-muted-foreground">{l.detail}</span>
            </button>
          );
        })}
      </div>
      <ConfirmDialog open={next !== null} onOpenChange={(o) => !o && setNext(null)} danger={next === "halted"} pending={control.isPending}
        title={next === "halted" ? "Stop the whole network?" : `Switch to ${level?.label.toLowerCase() ?? ""}?`}
        action={next === "halted" ? "Stop network" : "Switch"}
        onConfirm={(reason) => next && control.mutate({ type: "set_autonomy", autonomy: next, reason }, { onSuccess: () => { toast.success(next === "halted" ? "The network is stopped" : `The network is ${level!.label.toLowerCase()}`); setNext(null); } })}>
        {level?.detail}{next === "autonomous" && waiting > 0 && ` The ${waiting === 1 ? "hire" : `${waiting} hires`} waiting for approval will go ahead.`}
      </ConfirmDialog>
    </section>
  );
}

function Approvals({ state }: { state: ControlState }) {
  const control = useControl();
  const { get, name } = useAgentLookup();
  if (state.autonomy === "autonomous" && state.approvals.length === 0) return null;
  const answer = (approvalId: string, approve: boolean, who: string) =>
    control.mutate({ type: "resolve_approval", approvalId, approve, reason: "" }, { onSuccess: () => toast.success(approve ? `${who} is hired` : `Hiring ${who} was refused`) });
  return (
    <section aria-labelledby="approvals">
      <h2 id="approvals" className="mb-3 text-base font-semibold">Waiting for you</h2>
      {state.approvals.length === 0 ? <p className="text-muted-foreground">{state.autonomy === "supervised" ? "Nothing yet. The next hire will appear here." : "Nothing is waiting."}</p> : (
        <ul className="space-y-2">
          {state.approvals.map((a) => {
            const candidate = get(a.candidateId);
            return (
              <li key={a.id} className="row-in flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-trace-fill/70 bg-card p-4">
                {candidate && <AgentMark name={candidate.name} role={candidate.role} status={candidate.status} size={36} />}
                <div className="min-w-0 flex-1 basis-56">
                  <p><span className="font-semibold">{name(a.requesterId)}</span> wants to hire <span className="font-semibold">{name(a.candidateId)}</span></p>
                  <p>{a.task}</p>
                  <p className="text-[13px] text-muted-foreground">{a.reason}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" disabled={control.isPending} onClick={() => answer(a.id, false, name(a.candidateId))}><X />Refuse</Button>
                  <Button disabled={control.isPending} onClick={() => answer(a.id, true, name(a.candidateId))}><Check />Approve</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Isolation() {
  const { data: agents } = useAgents();
  const control = useControl();
  const [params, setParams] = useSearchParams();
  const [pick, setPick] = useState(params.get("agent") ?? "");
  const [target, setTarget] = useState<Agent | null>(null);
  const isolated = agents?.filter((a) => a.status === "quarantined") ?? [];
  const free = agents?.filter((a) => a.status !== "quarantined") ?? [];
  const chosen = free.find((a) => a.id === pick);
  const releasing = target?.status === "quarantined";
  const confirm = (reason: string) => {
    if (!target) return;
    control.mutate({ type: releasing ? "release_agent" : "quarantine_agent", agentId: target.id, reason }, {
      onSuccess: () => { toast.success(`${target.name} is ${releasing ? "released" : "isolated"}`); setTarget(null); setPick(""); setParams({}, { replace: true }); },
    });
  };
  return (
    <section aria-labelledby="isolation">
      <h2 id="isolation" className="text-base font-semibold">Isolate an agent</h2>
      <p className="mt-0.5 mb-3 text-muted-foreground">An isolated agent can't be hired or submit work until you release it.</p>
      <div className="flex max-w-md gap-2">
        <Select value={chosen?.id ?? ""} onValueChange={setPick}>
          <SelectTrigger aria-label="Agent to isolate"><SelectValue placeholder="Choose an agent" /></SelectTrigger>
          <SelectContent>{free.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="destructive" disabled={!chosen} onClick={() => chosen && setTarget(chosen)}>Isolate</Button>
      </div>
      {isolated.length > 0 && (
        <ul className="mt-4 divide-y border-y">
          {isolated.map((a) => (
            <li key={a.id} className={cn("flex items-center gap-3 px-2 py-2.5", a.id === params.get("agent") && "bg-card")}>
              <AgentMark name={a.name} role={a.role} status={a.status} size={28} />
              <span className="flex-1"><span className="font-medium">{a.name}</span><span className="num ml-2 text-[13px] text-muted-foreground">reputation {a.reputation}</span></span>
              <Button size="sm" variant="outline" onClick={() => setTarget(a)}>Release</Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)} title={`${releasing ? "Release" : "Isolate"} ${target?.name ?? ""}?`} action={releasing ? "Release" : "Isolate"} danger={!releasing} pending={control.isPending} onConfirm={confirm}>
        {releasing ? `${target?.name} can be hired again straight away, with a reputation of ${target?.reputation}.` : `${target?.name} loses its current job and can't be hired until you release it.`}
      </ConfirmDialog>
    </section>
  );
}

function Freeze({ state }: { state: ControlState }) {
  const control = useControl();
  return (
    <section className="flex max-w-xl items-start gap-4">
      <Switch id="freeze" checked={state.reputationFrozen} disabled={control.isPending} className="mt-0.5"
        onCheckedChange={(frozen) => control.mutate({ type: "freeze_reputation", frozen, reason: "" }, { onSuccess: () => toast.success(frozen ? "Reputation scores are frozen" : "Reputation scores can change again") })} />
      <label htmlFor="freeze"><span className="block text-base font-semibold">Freeze reputation scores</span><span className="mt-0.5 block text-muted-foreground">No agent gains or loses points. Use this while you look into a disputed penalty.</span></label>
    </section>
  );
}

function Audit({ state }: { state: ControlState }) {
  return (
    <section aria-labelledby="audit">
      <h2 id="audit" className="mb-3 text-base font-semibold">Audit log</h2>
      {state.audit.length === 0 ? <p className="text-muted-foreground">No one has stepped in yet.</p> : (
        <ol className="divide-y border-y">
          {state.audit.map((a) => (
            <li key={a.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3"><span className="font-medium">{a.action}</span><time dateTime={a.at} title={dateTime(a.at)} className="num shrink-0 text-[13px] text-muted-foreground">{relativeTime(a.at)}</time></div>
              <p className="text-[13px] text-muted-foreground">{a.operator}: {a.reason}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
