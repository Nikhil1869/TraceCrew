import { FileSearch, Swords } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Run } from "@/api";
import { RecoveryStage } from "@/components/recovery/recovery-stage";
import { Transport } from "@/components/recovery/transport";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgentLookup, useControls, useLaunchAttack, useRun, useRuns } from "@/hooks/queries";
import { usePlayback } from "@/hooks/use-playback";
import { cn, plural, relativeTime, signed } from "@/lib/utils";

export default function RecoveryPage() {
  const { runId } = useParams();
  const runs = useRuns();
  const id = runId ?? runs.data?.[0]?.id;
  const run = useRun(id);
  const launch = useLaunchAttack();
  const navigate = useNavigate();

  if (runs.error && !runId) return <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />;
  if (run.error && !run.data) return <ErrorState error={run.error} onRetry={() => void run.refetch()} />;
  if (runs.data?.length === 0 && !runId) {
    return <EmptyState title="No recoveries yet" action={<Button asChild><Link to="/attacks"><Swords />Choose an attack</Link></Button>}>Launch an attack and watch the network replace the agent that fails.</EmptyState>;
  }
  if (!run.data) return <StageSkeleton />;
  const attackId = run.data.attackId;
  return (
    <>
      <Player
        key={run.data.id}
        run={run.data}
        action={attackId && (
          <Button variant="outline" disabled={launch.isPending || run.data.status === "running"} onClick={() => launch.mutate(attackId, { onSuccess: (r) => void navigate(`/recovery/${r.id}`) })}>
            <Swords />{run.data.status === "running" ? "Running live" : "Run this attack live"}
          </Button>
        )}
      />
      <RunList runs={runs.data ?? []} current={run.data.id} />
    </>
  );
}

function Player({ run, action }: { run: Run; action: ReactNode }) {
  const pb = usePlayback(run);
  const { get } = useAgentLookup();
  const controls = useControls();
  const step = pb.timed[pb.index]?.step;
  const halted = controls.data?.autonomy === "halted";
  const finished = run.status !== "running" && pb.atEnd;
  const seconds = ((run.steps.at(-1)?.at ?? 0) / 1000).toFixed(1);

  return (
    <section aria-label={run.title}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-h-[4.75rem] max-w-[62ch] flex-1 basis-80" aria-live="polite">
          <h1 className="text-[22px] leading-tight font-semibold">{step?.title ?? run.title}</h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">
            {pb.waiting && halted ? "The network is stopped. This recovery continues from here when you resume it." : step?.detail}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {finished && run.reportId && <Button asChild><Link to={`/reports/${run.reportId}`}><FileSearch />Read the investigation</Link></Button>}
          {action}
        </div>
      </div>
      <RecoveryStage run={run} timed={pb.timed} time={pb.time} lookup={get} />
      <div className="sticky bottom-0 z-20 -mx-4 mt-4 border-t bg-background px-4 py-2.5 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:mt-6 lg:border-0 lg:p-0"><Transport playback={pb} /></div>
      {run.status === "recovered" && (
        <p className="mt-4 text-[13px] text-muted-foreground">
          Recorded {relativeTime(run.startedAt)}. The recovery itself took {seconds} seconds.
        </p>
      )}
    </section>
  );
}

function RunList({ runs, current }: { runs: Run[]; current: string }) {
  const { name } = useAgentLookup();
  if (runs.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="mb-2 font-semibold">{plural(runs.length, "recovery", "recoveries")}</h2>
      <ul className="divide-y border-y">
        {runs.map((run) => {
          const penalty = run.steps.find((s) => s.kind === "penalize")?.reputation;
          return (
            <li key={run.id}>
              <Link to={`/recovery/${run.id}`} aria-current={run.id === current ? "true" : undefined} onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                className={cn("grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 px-2 py-2.5 transition-colors hover:bg-card md:grid-cols-[1.3fr_1.6fr_7rem_5rem]", run.id === current && "bg-card")}>
                <span className="col-start-1 row-start-1 font-medium md:col-auto md:row-auto">{run.title}</span>
                <span className="col-start-1 text-muted-foreground md:col-start-auto">
                  {name(run.faultyAgentId)}{penalty && <span className="num text-fault"> {signed(penalty.to - penalty.from)}</span>}
                  {run.replacementId && <>, replaced by {name(run.replacementId)}</>}
                </span>
                <span className={cn("col-start-2 row-start-1 text-right text-[13px] md:col-auto md:row-auto md:text-left", run.status === "recovered" ? "text-pass" : run.status === "failed" ? "text-fault" : "text-trace")}>
                  {{ recovered: "Recovered", failed: "Not recovered", running: "Running" }[run.status]}
                </span>
                <span className="num text-right text-[13px] text-muted-foreground">{relativeTime(run.startedAt)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function StageSkeleton() {
  return (
    <div role="status" aria-label="Loading the recovery">
      <Skeleton className="h-7 w-80 max-w-full" />
      <Skeleton className="mt-3 mb-7 h-5 w-[32rem] max-w-full" />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.5fr_1.3fr_.7fr] lg:items-center">
        <Skeleton className="h-36" />
        <div className="space-y-3.5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[72px]" />)}</div>
        <Skeleton className="h-56" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}
