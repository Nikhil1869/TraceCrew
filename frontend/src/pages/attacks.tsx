import { Play, Swords } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import type { Attack, Run } from "@/api";
import { AgentMark } from "@/components/agent-mark";
import { EmptyState, ErrorState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgentLookup, useAttacks, useControls, useLaunchAttack, useRuns } from "@/hooks/queries";
import { cn } from "@/lib/utils";

export default function AttacksPage() {
  const attacks = useAttacks();
  const runs = useRuns();
  const launch = useLaunchAttack();
  const controls = useControls();
  const navigate = useNavigate();
  const halted = controls.data?.autonomy === "halted";
  const running = runs.data?.find((r) => r.status === "running");

  if (attacks.error && !attacks.data) return <ErrorState error={attacks.error} onRetry={() => void attacks.refetch()} />;
  return (
    <>
      <PageHeader title="Attacks">Launch a simulated attack and watch the network catch it. Nothing outside this network is touched.</PageHeader>
      {(halted || running) && (
        <p role="status" className="mb-4 rounded-lg border border-line bg-card px-4 py-3">
          {halted ? <>The network is stopped, so attacks can't start. <Link className="text-trace underline underline-offset-4" to="/controls">Open controls</Link></>
            : <>{running!.title} is running now. <Link className="text-trace underline underline-offset-4" to={`/recovery/${running!.id}`}>Watch it live</Link></>}
        </p>
      )}
      {!attacks.data ? <div className="space-y-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-40" />)}</div>
        : attacks.data.length === 0 ? <EmptyState title="No attacks to run">They appear here once your backend lists them.</EmptyState>
        : <ul className="divide-y border-y">{attacks.data.map((a) => (
            <AttackRow key={a.id} attack={a} last={runs.data?.find((r) => r.attackId === a.id && r.status !== "running")}
              pending={launch.isPending && launch.variables === a.id} disabled={halted || Boolean(running) || launch.isPending}
              onLaunch={() => launch.mutate(a.id, { onSuccess: (r) => void navigate(`/recovery/${r.id}`) })} />
          ))}</ul>}
    </>
  );
}

const SEVERITY = { medium: "Medium", high: "High", critical: "Critical" } as const;

function AttackRow({ attack, last, pending, disabled, onLaunch }: { attack: Attack; last: Run | undefined; pending: boolean; disabled: boolean; onLaunch: () => void }) {
  const { get, name } = useAgentLookup();
  const attacker = get(attack.attackerId);
  return (
    <li className="grid gap-x-8 gap-y-4 py-6 md:grid-cols-2 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_11rem]">
      <div className="flex gap-3.5">
        {attacker && <AgentMark name={attacker.name} role={attacker.role} status="quarantined" size={40} />}
        <div>
          <h2 className="text-base font-semibold">{attack.name}</h2>
          <p className="mt-0.5">{attack.summary}</p>
          <p className="mt-1.5 text-[13px] text-muted-foreground">Played by {name(attack.attackerId)}. <span className={cn(attack.severity === "critical" && "font-medium text-fault")}>{SEVERITY[attack.severity]} severity</span></p>
        </div>
      </div>
      <div><h3 className="text-[13px] font-medium text-fault">What it does</h3><p className="mt-1 text-muted-foreground">{attack.method}</p></div>
      <div><h3 className="text-[13px] font-medium text-pass">What catches it</h3><p className="mt-1 text-muted-foreground">{attack.defence}</p></div>
      <div className="flex flex-wrap items-start gap-2 xl:flex-col xl:items-stretch">
        <Button onClick={onLaunch} disabled={disabled}><Swords />{pending ? "Launching" : "Launch attack"}</Button>
        {last && <Button asChild variant="ghost" size="sm"><Link to={`/recovery/${last.id}`}><Play />Replay last run</Link></Button>}
      </div>
    </li>
  );
}
