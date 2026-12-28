import { Copy, Download, Play, Printer } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, type Report } from "@/api";
import { EmptyState, ErrorState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAgentLookup, useReports } from "@/hooks/queries";
import { reportToMarkdown } from "@/lib/report";
import { cn, dateTime, download } from "@/lib/utils";

export default function ReportsPage() {
  const { reportId } = useParams();
  const reports = useReports();
  const [severity, setSeverity] = useState("all");
  const { name } = useAgentLookup();
  const list = reports.data?.filter((r) => severity === "all" || r.severity === severity);
  const selected = reportId ? reports.data?.find((r) => r.id === reportId) : list?.[0];

  if (reports.error && !reports.data) return <ErrorState error={reports.error} onRetry={() => void reports.refetch()} />;
  if (reports.data?.length === 0) return <><PageHeader title="Reports" /><EmptyState title="No reports yet" action={<Button asChild><Link to="/recovery">Start an investigation</Link></Button>}>Complete a verified investigation to generate a report.</EmptyState></>;
  return (
    <>
      <div data-print="hide"><PageHeader title="Reports">What happened each time an agent was caught, with the evidence behind the verdict.</PageHeader></div>
      <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
        <section aria-label="All reports" data-print="hide">
          <ToggleGroup type="single" value={severity} onValueChange={(v) => v && setSeverity(v)} aria-label="Severity" className="mb-2">
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            {(["critical", "high", "medium"] as const).filter((s) => reports.data?.some((r) => r.severity === s)).map((s) => <ToggleGroupItem key={s} value={s} className="capitalize">{s}</ToggleGroupItem>)}
          </ToggleGroup>
          {!list ? <div className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>
            : list.length === 0 ? <p className="px-2 text-muted-foreground">No reports with this severity.</p>
            : <ul className="space-y-0.5">{list.map((r) => (
                <li key={r.id}><Link to={`/reports/${r.id}`} aria-current={r.id === selected?.id ? "true" : undefined} className={cn("block rounded-md px-3 py-2.5 transition-colors hover:bg-muted/60", r.id === selected?.id && "bg-muted")}>
                  <span className="block font-medium">{r.title}</span>
                  <span className="num mt-0.5 block text-[13px] text-muted-foreground">{name(r.subjectId)}, {dateTime(r.createdAt)}</span>
                </Link></li>
              ))}</ul>}
        </section>
        {!reports.data ? <Skeleton className="h-[32rem]" /> : selected ? <Detail report={selected} /> : <EmptyState title="This report doesn't exist" action={<Button asChild variant="outline"><Link to="/reports">See all reports</Link></Button>} />}
      </div>
    </>
  );
}

function Detail({ report: r }: { report: Report }) {
  const { name } = useAgentLookup();
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); }
    catch { toast.error("The browser blocked copying. Select the text and copy it instead."); }
  };
  return (
    <article className="min-w-0 max-w-[76ch]">
      <h2 className="text-[22px] leading-tight font-semibold">{r.title}</h2>
      <p className="num mt-2 text-muted-foreground"><span className={cn("font-medium", r.severity === "medium" ? "text-trace" : "text-fault")}>{r.verdict}, {r.severity} severity.</span> Filed by {name(r.investigatorId)} on {dateTime(r.createdAt)}.</p>
      <div data-print="hide" className="mt-4 flex flex-wrap gap-2">
        <Button asChild size="sm"><Link to={`/recovery/${r.runId}`}><Play />Watch the recovery</Link></Button>
        <Button size="sm" variant="outline" onClick={() => download(`${r.id}.md`, reportToMarkdown(r, name), "text/markdown")}><Download />Markdown</Button>
        {api.mode === "api" ? <Button size="sm" asChild variant="outline"><a href={`/api/tasks/${r.runId}/export`} download><Download />Signed JSON</a></Button>
          : <Button size="sm" variant="outline" onClick={() => download(`${r.id}.json`, JSON.stringify(r, null, 2), "application/json")}><Download />JSON</Button>}
        <Button size="sm" variant="outline" onClick={() => window.print()}><Printer />Print</Button>
      </div>
      <p className="mt-6 text-[15px] leading-relaxed">{r.summary}</p>
      <h3 className="mt-8 mb-3 text-base font-semibold">Findings</h3>
      <ol className="space-y-4">
        {r.findings.map((f, i) => <li key={f.title} className="grid grid-cols-[1.5rem_1fr]"><span className="num font-semibold text-trace">{i + 1}</span><div><p className="font-medium">{f.title}</p><p className="mt-0.5 text-muted-foreground">{f.detail}</p></div></li>)}
      </ol>
      <h3 className="mt-8 mb-1 text-base font-semibold">Evidence</h3>
      <ul className="divide-y">
        {r.evidence.map((e) => (
          <li key={e.label} className="flex flex-wrap items-center gap-x-4 py-2">
            <span className="min-w-0 flex-1 basis-48">{e.label}<span className="block text-[13px] text-muted-foreground">Provided by {e.source}</span></span>
            <code className="font-mono text-xs text-muted-foreground">{e.digest}</code>
            {e.digest && <Button variant="ghost" size="icon" data-print="hide" aria-label={`Copy the digest of ${e.label}`} onClick={() => void copy(e.digest, "Digest")}><Copy /></Button>}
          </li>
        ))}
      </ul>
      <h3 className="mt-8 mb-2 text-base font-semibold">Actions taken</h3>
      <ul className="list-disc space-y-1 pl-5 marker:text-line">{r.actions.map((a) => <li key={a}>{a}</li>)}</ul>
    </article>
  );
}
