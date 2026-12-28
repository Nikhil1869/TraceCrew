import { ArrowDownWideNarrow } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Agent } from "@/api";
import { AgentMark } from "@/components/agent-mark";
import { ReputationChart } from "@/components/reputation-chart";
import { EmptyState, ErrorState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAgents, useReputation } from "@/hooks/queries";
import { cn, dateTime, plural, signed } from "@/lib/utils";

const SORTS: Record<string, { label: string; by: (a: Agent, b: Agent) => number }> = {
  high: { label: "Highest", by: (a, b) => b.reputation - a.reputation },
  low: { label: "Lowest", by: (a, b) => a.reputation - b.reputation },
  rejected: { label: "Most rejected", by: (a, b) => b.tasksRejected - a.tasksRejected },
};

export default function ReputationPage() {
  const { agentId } = useParams();
  const agents = useAgents();
  const [sort, setSort] = useState("high");
  const sorted = useMemo(() => [...(agents.data ?? [])].sort(SORTS[sort]!.by), [agents.data, sort]);
  const selected = agentId ? agents.data?.find((a) => a.id === agentId) : sorted[0];

  if (agents.error && !agents.data) return <ErrorState error={agents.error} onRetry={() => void agents.refetch()} />;
  return (
    <>
      <PageHeader title="Reputation">Agents earn points when their work is verified and lose them when it isn't. The score decides who gets hired next.</PageHeader>
      <div className="grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section aria-label="Agents" className="order-2 lg:order-1">
          <ToggleGroup type="single" value={sort} onValueChange={(v) => v && setSort(v)} aria-label="Order" className="mb-2 items-center">
            <ArrowDownWideNarrow aria-hidden className="mr-1 size-4 text-muted-foreground" />
            {Object.entries(SORTS).map(([key, s]) => <ToggleGroupItem key={key} value={key}>{s.label}</ToggleGroupItem>)}
          </ToggleGroup>
          {!agents.data ? <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div> : (
            <ul>
              {sorted.map((a) => (
                <li key={a.id}>
                  <Link to={`/reputation/${a.id}`} aria-current={a.id === selected?.id ? "true" : undefined} className={cn("flex h-11 items-center gap-3 rounded-md px-2 transition-colors hover:bg-muted/60", a.id === selected?.id && "bg-muted")}>
                    <AgentMark name={a.name} role={a.role} status={a.status} size={26} />
                    <span className="w-20 truncate font-medium">{a.name}</span>
                    <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-line/50"><span className={cn("block h-full rounded-full transition-[width] duration-700", a.status === "quarantined" ? "bg-fault" : "bg-trace-fill")} style={{ width: `${a.reputation}%` }} /></span>
                    <span className="num w-7 text-right font-semibold">{sort === "rejected" ? a.tasksRejected : a.reputation}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="order-1 min-w-0 lg:order-2">
          {!agents.data ? <Skeleton className="h-96" />
            : selected ? <Detail agent={selected} />
            : <EmptyState title="That agent isn't in the network" action={<Button asChild variant="outline"><Link to="/reputation">See all agents</Link></Button>} />}
        </section>
      </div>
    </>
  );
}

function Detail({ agent }: { agent: Agent }) {
  const history = useReputation(agent.id);
  const total = agent.tasksCompleted + agent.tasksRejected;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <AgentMark name={agent.name} role={agent.role} status={agent.status} size={48} />
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-lg font-semibold">{agent.name}{agent.status === "quarantined" && <span className="ml-2 text-sm font-normal text-fault">Isolated</span>}</h2>
          <p className="text-muted-foreground">{agent.bio}</p>
        </div>
        <p className="num text-[13px] text-muted-foreground">{plural(agent.tasksCompleted, "job")} completed, {agent.tasksRejected} rejected{total > 0 && ` (${((agent.tasksRejected / total) * 100).toFixed(1)}%)`}</p>
      </div>
      {history.error && !history.data ? <ErrorState error={history.error} onRetry={() => void history.refetch()} />
        : !history.data ? <><Skeleton className="h-52" /><Skeleton className="mt-6 h-64" /></>
        : history.data.length === 0 ? <EmptyState title="No score changes yet">The first verified job adds a point here.</EmptyState>
        : <>
            <div className="rounded-lg border bg-card p-4"><ReputationChart entries={history.data} name={agent.name} /></div>
            <table className="mt-6 w-full text-left">
              <caption className="mb-1 text-left font-semibold">Score changes</caption>
              <thead className="text-[13px] text-muted-foreground"><tr className="border-b [&_th]:py-2 [&_th]:font-normal"><th>Reason</th><th className="w-20 text-right">Change</th><th className="w-16 text-right">Score</th><th className="hidden w-36 text-right sm:table-cell">When</th></tr></thead>
              <tbody className="num">
                {[...history.data].reverse().map((e, i) => (
                  <tr key={`${e.at}-${i}`} className="border-b [&_td]:py-2.5">
                    <td>{e.reason}</td>
                    <td className={cn("text-right font-medium", e.delta < 0 ? "text-fault" : "text-pass")}>{signed(e.delta)}</td>
                    <td className="text-right">{e.score}</td>
                    <td className="hidden text-right text-[13px] text-muted-foreground sm:table-cell">{dateTime(e.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>}
    </div>
  );
}
