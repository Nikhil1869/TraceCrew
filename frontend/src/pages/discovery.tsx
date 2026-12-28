import { ScanSearch } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import type { Candidate, DiscoveryResult } from "@/api";
import { AgentMark } from "@/components/agent-mark";
import { EmptyState, ErrorState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { useAgentLookup, useAgents, useAssign, useDiscover } from "@/hooks/queries";
import { WEIGHTS } from "@/lib/scoring";
import { cn, plural } from "@/lib/utils";

const PARTS = [["skill", "Skill"], ["reputation", "Reputation"], ["availability", "Free time"], ["cost", "Price"]] as const;
const readable = (s: string) => s.replace(/-/g, " ");

export default function DiscoveryPage() {
  const agents = useAgents();
  const discover = useDiscover();
  const skills = useMemo(() => [...new Set(agents.data?.filter((a) => a.role === "worker").flatMap((a) => a.capabilities))].sort(), [agents.data]);
  const [task, setTask] = useState("Reconcile the December supplier invoices");
  const [skill, setSkill] = useState("");
  const [min, setMin] = useState(60);
  const capability = skill || (skills.includes("reconciliation") ? "reconciliation" : (skills[0] ?? ""));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (task.trim() && capability) discover.mutate({ task: task.trim(), capability, minReputation: min });
  };
  if (agents.error && !agents.data) return <ErrorState error={agents.error} onRetry={() => void agents.refetch()} />;

  return (
    <>
      <PageHeader title="Discovery">Describe a job. The network finds the agents that can do it, scores each one and proposes the best.</PageHeader>
      <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
        <form onSubmit={submit} className="h-fit space-y-5">
          <div>
            <label htmlFor="task" className="mb-1.5 block font-medium">Job</label>
            <Input id="task" value={task} onChange={(e) => setTask(e.target.value)} required maxLength={120} />
          </div>
          <div>
            <label id="skill-label" className="mb-1.5 block font-medium">Skill needed</label>
            <Select value={capability} onValueChange={setSkill}>
              <SelectTrigger aria-labelledby="skill-label"><SelectValue placeholder="Choose a skill" /></SelectTrigger>
              <SelectContent>{skills.map((s) => <SelectItem key={s} value={s} className="first-letter:uppercase">{readable(s)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <div className="mb-1 flex justify-between"><span className="font-medium">Lowest reputation</span><span className="num font-medium">{min}</span></div>
            <Slider aria-label="Lowest reputation" value={[min]} min={0} max={100} step={5} onValueChange={([v]) => setMin(v ?? 0)} />
          </div>
          <Button type="submit" className="w-full" disabled={!task.trim() || !capability || discover.isPending}><ScanSearch />{discover.isPending ? "Asking the network" : "Find agents"}</Button>
          <div className="border-t pt-4 text-[13px] text-muted-foreground">
            <p>How the score is weighted</p>
            <ul className="num mt-1.5 space-y-1">{PARTS.map(([key, label]) => <li key={key} className="flex justify-between"><span>{label}</span><span>{Math.round(WEIGHTS[key] * 100)}%</span></li>)}</ul>
          </div>
        </form>
        <section aria-live="polite" aria-busy={discover.isPending}>
          {discover.isPending ? <Searching />
            : discover.error ? <ErrorState error={discover.error} onRetry={() => discover.mutate(discover.variables!)} />
            : discover.data ? <Results key={discover.data.id} result={discover.data} />
            : <EmptyState title="No search yet">Press Find agents to ask the network. Isolated agents and agents below your lowest reputation are listed but can't be hired.</EmptyState>}
        </section>
      </div>
    </>
  );
}

function Searching() {
  return <div role="status" aria-label="Asking the network" className="space-y-2"><Skeleton className="mb-4 h-5 w-64" />{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" style={{ animationDelay: `${i * 120}ms` }} />)}</div>;
}

function Results({ result }: { result: DiscoveryResult }) {
  const [choice, setChoice] = useState(result.selectedId);
  const assign = useAssign();
  const { name } = useAgentLookup();
  const done = assign.data;
  if (result.candidates.length === 0) return <EmptyState title="No agent has this skill">Choose another skill and search again.</EmptyState>;
  const hire = () => choice && assign.mutate({ discoveryId: result.id, agentId: choice }, {
    onSuccess: ({ queued }) => toast.success(queued ? `Hiring ${name(choice)} is waiting for approval` : `${name(choice)} is hired`),
  });
  const able = result.candidates.filter((c) => c.eligible).length;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{able === 0 ? "Nobody can take this job" : `${plural(able, "agent")} can take this job`}</h2>
        {done ? <Button asChild variant="outline"><Link to={done.queued ? "/controls" : "/network"}>{done.queued ? "Review the approval" : "See it in the network"}</Link></Button>
          : <Button onClick={hire} disabled={!choice || assign.isPending}>{choice ? `Hire ${name(choice)}` : "Hire"}</Button>}
      </div>
      <div role="radiogroup" aria-label="Agents" className="space-y-2">
        {result.candidates.map((c, i) => <CandidateRow key={c.agentId} candidate={c} index={i} best={c.agentId === result.selectedId} checked={c.agentId === choice} disabled={!c.eligible || Boolean(done)} onChoose={() => setChoice(c.agentId)} />)}
      </div>
    </div>
  );
}

function CandidateRow({ candidate: c, index, best, checked, disabled, onChoose }: { candidate: Candidate; index: number; best: boolean; checked: boolean; disabled: boolean; onChoose: () => void }) {
  const { get, name } = useAgentLookup();
  const agent = get(c.agentId);
  return (
    <label style={{ animationDelay: `${index * 90}ms`, animationFillMode: "backwards" }}
      className={cn("row-in grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 rounded-lg border bg-card p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.5fr)_auto]",
        checked ? "border-trace-fill" : "border-border", !c.eligible ? "opacity-60" : !disabled && "cursor-pointer hover:border-muted-foreground")}>
      <input type="radio" name="candidate" className="sr-only" checked={checked} disabled={disabled} onChange={onChoose} aria-label={`${name(c.agentId)}, score ${c.score}. ${c.note}`} />
      {agent ? <AgentMark name={agent.name} role={agent.role} status={checked ? "working" : agent.status} size={40} /> : <span className="size-10" />}
      <div className="min-w-0">
        <p className="font-semibold">{name(c.agentId)}{best && <span className="ml-2 text-[13px] font-normal text-trace">Best match</span>}</p>
        <p className={cn("text-[13px]", c.eligible ? "text-muted-foreground" : "text-fault")}>{c.note}</p>
      </div>
      <dl className="col-span-3 grid grid-cols-4 gap-3 xl:col-span-1">
        {PARTS.map(([key, label]) => (
          <div key={key}>
            <dt className="narrow truncate text-xs text-muted-foreground">{label}</dt>
            <dd className="num text-[13px]">{Math.round(c[key] * 100)}<span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-trace-fill" style={{ width: `${c[key] * 100}%` }} /></span></dd>
          </div>
        ))}
      </dl>
      <p className="num col-start-3 row-start-1 text-2xl font-semibold xl:col-start-4">{c.score}</p>
    </label>
  );
}
