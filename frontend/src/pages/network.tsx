import { ArrowLeft, List, Waypoints } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Agent, type AgentStatus, type Link as AgentLink } from "@/api";
import { AgentMark } from "@/components/agent-mark";
import { EventRow } from "@/components/event-row";
import { NetworkMap } from "@/components/network/network-map";
import { EmptyState, ErrorState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAgentLookup, useAgents, useEvents, useLinks } from "@/hooks/queries";
import { useWidth } from "@/hooks/use-size";
import { cn, plural } from "@/lib/utils";

const KINDS: { value: AgentLink["kind"]; label: string; swatch: string }[] = [
  { value: "hire", label: "Hires", swatch: "bg-trace-fill" },
  { value: "verify", label: "Checks", swatch: "bg-pass" },
  { value: "vouch", label: "Vouches", swatch: "bg-muted-foreground" },
  { value: "blocked", label: "Blocked", swatch: "bg-fault" },
];
const STATUS: Record<AgentStatus, string> = { idle: "Available", working: "Working", verifying: "Checking work", quarantined: "Isolated", offline: "Offline" };

export default function NetworkPage() {
  const agents = useAgents();
  const links = useLinks();
  const events = useEvents();
  const [ref, width] = useWidth();
  const [kinds, setKinds] = useState<string[]>(KINDS.map((k) => k.value));
  const [view, setView] = useState("map");
  const [selected, setSelected] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const mounted = useRef(false);

  // Pulse only events that arrive while the page is open.
  const newest = events.data?.[0];
  const [seen, setSeen] = useState<string | undefined>();
  useEffect(() => { if (newest && !mounted.current) { mounted.current = true; setSeen(newest.id); } }, [newest]);
  const latest = newest && newest.id !== seen ? newest : undefined;

  const visible = useMemo(() => links.data?.filter((l) => kinds.includes(l.kind)) ?? [], [links.data, kinds]);
  const agent = agents.data?.find((a) => a.id === selected);
  const select = (id: string | null) => {
    setSelected(id);
    if (id && window.innerWidth < 1024) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const error = agents.error ?? links.error;
  if (error && !(agents.data && links.data)) return <ErrorState error={error} onRetry={() => { void agents.refetch(); void links.refetch(); }} />;

  const working = agents.data?.filter((a) => a.status === "working" || a.status === "verifying").length ?? 0;
  const isolated = agents.data?.filter((a) => a.status === "quarantined").length ?? 0;

  return (
    <>
      <PageHeader title="Network">
        {agents.data ? <span className="num">{plural(agents.data.length, "agent")}, {working} busy and {isolated} isolated. Select one to see who it works with.</span> : "Loading the agents"}
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Agents" className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <ToggleGroup type="multiple" value={kinds} onValueChange={setKinds} aria-label="Links to show">
              {KINDS.map((k) => <ToggleGroupItem key={k.value} value={k.value} disabled={view === "list"}><span className={cn("h-0.5 w-3.5", kinds.includes(k.value) ? k.swatch : "bg-line")} />{k.label}</ToggleGroupItem>)}
            </ToggleGroup>
            <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v)} aria-label="View">
              <ToggleGroupItem value="map"><Waypoints />Map</ToggleGroupItem>
              <ToggleGroupItem value="list"><List />List</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div ref={ref} className={cn("overflow-hidden rounded-lg border", view === "map" && "h-[clamp(480px,calc(100dvh-13rem),860px)]")}>
            {!agents.data || !links.data || width === 0 ? <Skeleton className="size-full min-h-96 rounded-none" />
              : agents.data.length === 0 ? <EmptyState title="No agents have joined yet">They appear here as soon as your backend lists them.</EmptyState>
              : view === "map" ? <NetworkMap agents={agents.data} links={visible} selectedId={selected} onSelect={select} latest={latest} compact={width < 620} />
              : <AgentList agents={agents.data} selected={selected} onSelect={select} />}
          </div>
        </section>
        <aside ref={panel} aria-label={agent ? agent.name : "Live feed"} className="min-w-0 scroll-mt-16">
          {agent ? <Inspector agent={agent} links={links.data ?? []} onClose={() => setSelected(null)} onSelect={select} /> : <Feed freshAfter={seen} />}
        </aside>
      </div>
    </>
  );
}

function Feed({ agentId, freshAfter }: { agentId?: string; freshAfter?: string | undefined }) {
  const events = useEvents();
  const shown = events.data?.filter((e) => !agentId || e.actorId === agentId || e.targetId === agentId).slice(0, agentId ? 8 : 25);
  const cutoff = shown?.findIndex((e) => e.id === freshAfter) ?? -1;
  return (
    <section>
      <div className="mb-2 flex h-8 items-center justify-between">
        <h2 className="font-semibold">{agentId ? "Recent activity" : "Live feed"}</h2>
        <Link to="/decisions" className="text-[13px] text-trace underline-offset-4 hover:underline">All decisions</Link>
      </div>
      {events.error && !shown ? <ErrorState error={events.error} onRetry={() => void events.refetch()} />
        : !shown ? <div className="space-y-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>
        : shown.length === 0 ? <p className="text-muted-foreground">Nothing yet.</p>
        : <ul className={cn("space-y-4 pr-2", !agentId && "lg:max-h-[clamp(480px,calc(100dvh-13rem),860px)] lg:overflow-y-auto")} tabIndex={agentId ? undefined : 0} aria-label="Events">
            {shown.map((e, i) => <li key={e.id}><EventRow event={e} compact fresh={!agentId && i < cutoff} /></li>)}
          </ul>}
    </section>
  );
}

function Inspector({ agent, links, onClose, onSelect }: { agent: Agent; links: AgentLink[]; onClose: () => void; onSelect: (id: string) => void }) {
  const { get, name } = useAgentLookup();
  const partners = [...new Set(links.filter((l) => l.source === agent.id || l.target === agent.id).sort((a, b) => b.count - a.count).map((l) => (l.source === agent.id ? l.target : l.source)))];
  return (
    <div>
      <div className="mb-2 flex h-8 items-center"><Button variant="ghost" size="sm" className="-ml-2.5" onClick={onClose}><ArrowLeft />Live feed</Button></div>
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-center gap-3">
          <AgentMark name={agent.name} role={agent.role} status={agent.status} size={44} />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">{agent.name}</h2>
            <p className={cn("text-[13px]", agent.status === "quarantined" ? "text-fault" : "text-muted-foreground")}>{STATUS[agent.status]}</p>
          </div>
          <p className="num text-2xl font-semibold">{agent.reputation}</p>
        </div>
        <p className="mt-3">{agent.bio}</p>
        {agent.currentTask && <p className="mt-2 text-[13px] text-muted-foreground">Now: {agent.currentTask}</p>}
        <dl className="num mt-4 grid grid-cols-3 gap-2 border-t pt-3 [&_dd]:font-semibold [&_dt]:text-[13px] [&_dt]:text-muted-foreground">
          <div><dt>Completed</dt><dd>{agent.tasksCompleted}</dd></div>
          <div><dt>Rejected</dt><dd>{agent.tasksRejected}</dd></div>
          {api.mode === "demo" && <div><dt>Credits</dt><dd>{agent.cost}</dd></div>}
        </dl>
        <p className="mt-3 text-[13px] text-muted-foreground">Skills: {agent.capabilities.join(", ")}</p>
        {agent.owner && <dl className="mt-3 space-y-2 text-[13px] break-words">
          <div><dt className="font-medium">Owner</dt><dd>{agent.owner}</dd></div>
          <div><dt className="font-medium">Permissions</dt><dd>{agent.permissions?.join(", ")}</dd></div>
          <div><dt className="font-medium">Ed25519 fingerprint</dt><dd className="break-all font-mono">{agent.fingerprint}</dd></div>
        </dl>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline"><Link to={`/reputation/${agent.id}`}>Reputation history</Link></Button>
          {api.mode === "demo" && <Button asChild size="sm" variant="outline"><Link to={`/controls?agent=${agent.id}`}>{agent.status === "quarantined" ? "Release" : "Isolate"}</Link></Button>}
        </div>
      </div>
      {partners.length > 0 && (
        <section className="my-5">
          <h3 className="mb-2 font-semibold">Works with</h3>
          <ul className="flex flex-wrap gap-1.5">
            {partners.map((id) => { const p = get(id); return (
              <li key={id}><button type="button" onClick={() => onSelect(id)} className="flex h-8 items-center gap-1.5 rounded-md border pr-2.5 pl-1.5 text-[13px] transition-colors hover:border-muted-foreground">{p && <AgentMark name={p.name} role={p.role} status={p.status} size={20} />}{name(id)}</button></li>
            ); })}
          </ul>
        </section>
      )}
      <Feed agentId={agent.id} />
    </div>
  );
}

function AgentList({ agents, selected, onSelect }: { agents: Agent[]; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <ul className="divide-y">
      {[...agents].sort((a, b) => b.reputation - a.reputation).map((a) => (
        <li key={a.id}>
          <button type="button" aria-pressed={a.id === selected} onClick={() => onSelect(a.id)} className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-card", a.id === selected && "bg-card")}>
            <AgentMark name={a.name} role={a.role} status={a.status} />
            <span className="min-w-0 flex-1"><span className="block font-semibold">{a.name}</span><span className="block truncate text-[13px] text-muted-foreground">{a.currentTask ?? a.bio}</span></span>
            <span className={cn("hidden text-[13px] sm:block", a.status === "quarantined" ? "text-fault" : "text-muted-foreground")}>{STATUS[a.status]}</span>
            <span className="num w-8 text-right font-semibold">{a.reputation}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
