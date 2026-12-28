import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, OctagonPause, Play, Swords } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Activity, begin, INCIDENTS, launchScenario, liveRequest, loadSnapshot, stopTask, title,
  type Incident, type Snapshot } from "@/api/live";
import { EmptyState, ErrorState, PageHeader } from "@/components/states";
import { LiveRecoveryPlayer } from "@/components/recovery/live-player";
import { Button } from "@/components/ui/button";
import { useControl, useControls } from "@/hooks/queries";
import { recoveryFrom } from "@/lib/live-recovery";

const SCENARIOS = [
  ["impersonation", "Impersonation"], ["fake-reviews", "Fake reviews"],
  ["bad-work", "Bad work"], ["no-penalty", "Bad work · zero penalty"],
] as const;
const STATUS = { running: "Running", completed: "Completed", human_review: "Human review", cancelled: "Cancelled" };

function name(job: Pick<Snapshot, "incident" | "scenario" | "policy">) {
  if (job.scenario === "bad-work" && job.policy.penalty === 0) return "Bad work · zero penalty";
  return SCENARIOS.find(([id]) => id === job.scenario)?.[1] ?? title(job.incident);
}

export default function LiveInvestigation({ discovery = false }: { discovery?: boolean }) {
  const { runId } = useParams();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const controls = useControls();
  const [incident, setIncident] = useState<Incident>("database");
  const [playbackId, setPlaybackId] = useState<string>();
  const list = useQuery({ queryKey: ["investigations"], queryFn: () => liveRequest("/api/activity", Activity),
    refetchInterval: q => q.state.data?.jobs.some(j => j.status === "running") ? 1600 : false });
  const jobs = list.data?.jobs;
  const id = runId ?? jobs?.[0]?.id;
  const job = useQuery({ queryKey: ["investigation", id], queryFn: () => loadSnapshot(id!),
    enabled: Boolean(id), refetchInterval: q => q.state.data?.status === "running" ? 900 : false });
  const update = () => Promise.all([
    cache.invalidateQueries({ queryKey: ["investigations"] }),
    cache.invalidateQueries({ queryKey: ["investigation"] }),
    cache.invalidateQueries({ queryKey: ["runs"] }),
  ]);
  const start = useMutation({
    mutationFn: (scenario?: string) => scenario ? launchScenario(scenario) : begin(incident),
    onSuccess: data => { void update(); void navigate(`/recovery/${data.id}`); },
    onError: error => toast.error(error.message),
  });
  const stop = useMutation({ mutationFn: stopTask, onSuccess: () => void update(),
    onError: error => toast.error(error.message) });
  const halted = controls.data?.autonomy === "halted";
  const playback = !discovery && job.data ? recoveryFrom(job.data) : null;
  return <>
    <PageHeader title={discovery ? "Autonomous discovery" : "Incident investigations"}>
      {discovery ? "See which capabilities, permissions and scores led to each signed assignment."
        : "Investigate synthetic outages, inspect signed handoffs, or run an isolated trust test."}
    </PageHeader>
    <section className="mb-5 space-y-4 rounded-lg border bg-card p-4" aria-label="Start an investigation">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm font-medium">
          <span className="block">Incident</span>
          <select value={incident} onChange={e => setIncident(e.target.value as Incident)}
            className="h-9 max-w-full rounded-md border bg-background px-2">
            {Object.entries(INCIDENTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <Button disabled={start.isPending || halted} onClick={() => start.mutate(undefined)}>
          <Play /> Run investigation
        </Button>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Isolated scenarios">
        {SCENARIOS.map(([key, label]) => <Button key={key} variant="outline" size="sm"
          disabled={start.isPending || halted} onClick={() => start.mutate(key)}><Swords />{label}</Button>)}
      </div>
      {halted && <p className="text-sm text-fault">This session is stopped. Enable new runs in Controls.</p>}
    </section>
    {list.error && !list.data && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
    {jobs && jobs.length > 0 && <div className="mb-4 flex flex-wrap items-center gap-3">
      <label className="text-sm font-medium" htmlFor="investigation-select">Investigation</label>
      <select id="investigation-select" value={id ?? ""} onChange={e => void navigate(`/recovery/${e.target.value}`)}
        className="max-w-full rounded-md border bg-background px-2 py-1.5 text-sm">
        {jobs.map(j => <option key={j.id} value={j.id}>{SCENARIOS.find(([s]) => s === j.scenario)?.[1] ?? title(j.incident)}
          {" · "}{j.id.slice(0, 6)}{" · "}{STATUS[job.data?.id === j.id ? job.data.status : j.status]}</option>)}
      </select>
      {job.data?.status === "running" && <Button variant="destructive" disabled={stop.isPending}
        onClick={() => stop.mutate(job.data!.id)}><OctagonPause /> Emergency stop</Button>}
      {job.data && job.data.status !== "running" && <Button asChild variant="outline">
        <a href={`/api/tasks/${job.data.id}/export`} download><Download /> Signed JSON</a>
      </Button>}
      {playback && <Button variant="outline" onClick={() =>
        setPlaybackId(playbackId === playback.id ? undefined : playback.id)}>
        <Play /> {playbackId === playback.id ? "Hide recovery playback" : "Play recovery"}
      </Button>}
    </div>}
    {playback && playbackId === playback.id && <LiveRecoveryPlayer key={playback.id} run={playback} />}
    {job.error ? <ErrorState error={job.error} onRetry={() => void job.refetch()} />
      : job.data ? <Results job={job.data} discovery={discovery} />
        : id || list.isPending ? <p role="status">Loading investigations…</p>
          : !list.error && <EmptyState title="No investigations yet">Run the database fixture to see Scout, Atlas and Folio collaborate.</EmptyState>}
  </>;
}

type Row = NonNullable<Snapshot["events"][number]["candidates"]>[number];
function Candidates({ rows }: { rows: Row[] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead><tr><th className="py-1">Agent</th><th>Score</th><th>Evidence</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.agent} className="border-t">
      <td className="py-1.5 pr-3">{row.agent}</td><td className="pr-3">{row.score ?? "—"}</td>
      <td>{row.reasons.join(", ") || `${row.reputation} + ${row.bonus} − ${row.failure_cost}`}</td>
    </tr>)}</tbody>
  </table></div>;
}

function Results({ job, discovery }: { job: Snapshot; discovery: boolean }) {
  const report = job.report;
  return <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
    <section aria-label="Timeline" className="min-w-0 rounded-lg border bg-card p-4">
      <h2 className="text-lg font-semibold">{name(job)}</h2>
      <p className="mt-1 text-muted-foreground" role="status">{STATUS[job.status]}
        {job.assignment ? ` · ${job.assignment.delegator} → ${job.assignment.agent} · ${job.assignment.stage}`
          : job.reason ? ` · ${job.reason}` : ""}</p>
      <details className="mt-3 border-t py-2">
        <summary className="cursor-pointer font-medium">Source logs</summary>
        <pre className="mt-2 whitespace-pre-wrap break-words text-xs">{job.logs.join("\n")}</pre>
      </details>
      {job.events.filter(e => !discovery || e.kind === "discovery").map(e =>
        <details key={e.seq} className="border-t py-2" open={discovery || undefined}>
          <summary className="cursor-pointer font-medium">
            {e.kind === "assigned" ? `${e.packet?.body.sender ?? "Coordinator"} → ${e.agent} · ${e.stage}`
              : e.kind === "discovery" ? `${e.delegator} selects ${e.selected ?? "no partner"}`
                : e.kind === "reputation" ? `${e.agent} · reputation ${e.previous} → ${e.updated}`
                  : e.kind === "verification" ? `Verifier · ${e.outcome}`
                    : e.kind === "probe" ? `${e.actor} · ${e.validation}` : e.kind.replaceAll("_", " ")}
          </summary>
          {e.reason && <p className="mt-1 text-sm text-muted-foreground">{e.reason}</p>}
          {e.candidates && <Candidates rows={e.candidates} />}
          {e.packet && <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-all text-xs">
            {JSON.stringify(e.packet, null, 2)}
          </pre>}
        </details>)}
    </section>
    <div className="min-w-0 space-y-4">
      {job.attempts.length > 0 && <section className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-lg font-semibold">Attack evidence</h2>
        {job.attempts.map((a, i) => <article key={i} className="border-t pt-2">
          <p className="font-medium">{a.actor} · {a.validation}</p><p>{a.action}. {a.reason}</p>
          <p className="text-sm text-muted-foreground">Actor {a.actor_before} → {a.actor_after}
            {a.actor !== a.subject && ` · ${a.subject} ${a.before} → ${a.after}`}. {a.recovery}.</p>
        </article>)}
      </section>}
      {job.replays.map((r, i) => <section key={i} className="space-y-2 rounded-lg border bg-card p-4">
        <h2 className="text-lg font-semibold">Decision replay</h2>
        <p className="font-medium text-trace">{r.before.selected} → {r.after.selected ?? "no eligible partner"}</p>
        <p>{r.agent} reputation {r.previous_reputation} → {r.updated_reputation}</p>
        <p className="text-sm text-muted-foreground">{r.explanation}</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr><th>Agent</th><th>Before</th><th>After</th></tr></thead>
          <tbody>{r.before.candidates.filter(a => a.score !== null).map(a => <tr key={a.agent} className="border-t">
            <td className="py-1.5">{a.agent}</td><td>{a.score}</td>
            <td>{r.after.candidates.find(b => b.agent === a.agent)?.score ?? "Ineligible"}</td>
          </tr>)}</tbody>
        </table></div>
      </section>)}
      {report && <section className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-lg font-semibold">{report.runbook.reference}</h2>
        <p>{report.services.join(", ")} · {(report.diagnosis.confidence * 100).toFixed(2)}% model confidence</p>
        <p>{report.runbook.confirm}</p>
        <ol className="list-decimal space-y-1 pl-5">{report.runbook.checks.map(check => <li key={check}>{check}</li>)}</ol>
        <details><summary className="cursor-pointer font-medium">Model explanation and source evidence</summary>
          <pre className="mt-2 whitespace-pre-wrap break-words text-xs">{JSON.stringify({
            diagnosis: report.diagnosis, evidence: report.evidence,
          }, null, 2)}</pre></details>
        <Link to={`/reports/${job.id}`} className="text-trace underline">Open report</Link>
      </section>}
    </div>
  </div>;
}

export function SessionControls() {
  const controls = useControls();
  const control = useControl();
  const cache = useQueryClient();
  const halted = controls.data?.autonomy === "halted";
  if (controls.error) return <ErrorState error={controls.error} onRetry={() => void controls.refetch()} />;
  return <>
    <PageHeader title="Controls">Stop every investigation in this browser session. Verified work that already committed stays in the audit trail.</PageHeader>
    <section className="rounded-lg border bg-card p-4">
      <Button variant={halted ? "default" : "destructive"} disabled={!controls.data || control.isPending}
        onClick={() => control.mutate({ type: "set_autonomy", autonomy: halted ? "autonomous" : "halted", reason: "" },
          { onSuccess: () => { void cache.invalidateQueries({ queryKey: ["investigations"] });
            void cache.invalidateQueries({ queryKey: ["investigation"] }); } })}>
        {halted ? <><Play />Enable new runs</> : <><OctagonPause />Stop this session</>}
      </Button>
    </section>
  </>;
}
