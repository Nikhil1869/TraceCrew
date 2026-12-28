import { Pause, Play, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { EventKind, NetworkEvent } from "@/api";
import { EventRow } from "@/components/event-row";
import { EmptyState, ErrorState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAgentLookup, useAgents, useEvents } from "@/hooks/queries";
import { cn, plural } from "@/lib/utils";

const GROUPS: Record<string, { label: string; kinds: EventKind[] | null }> = {
  all: { label: "Everything", kinds: null },
  hiring: { label: "Hiring", kinds: ["request", "bid", "hire"] },
  work: { label: "Work and checks", kinds: ["submit", "verify", "recover"] },
  trust: { label: "Trust", kinds: ["reputation", "vouch"] },
  faults: { label: "Faults and controls", kinds: ["reject", "quarantine", "control"] },
};
const DOT: Partial<Record<EventKind, string>> = { reject: "bg-fault", quarantine: "bg-fault", control: "bg-fault", verify: "bg-pass", recover: "bg-pass", hire: "bg-trace-fill", submit: "bg-trace-fill" };
const PAGE = 40;

export default function DecisionsPage() {
  const events = useEvents();
  const agents = useAgents();
  const { name } = useAgentLookup();
  const [group, setGroup] = useState("all");
  const [agentId, setAgentId] = useState("all");
  const [query, setQuery] = useState("");
  const [held, setHeld] = useState<NetworkEvent[] | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [openedWith] = useState(() => Date.now());

  const source = held ?? events.data;
  const missed = held && events.data ? events.data.findIndex((e) => e.id === held[0]?.id) : 0;
  const shown = useMemo(() => {
    const kinds = GROUPS[group]?.kinds;
    const q = query.trim().toLowerCase();
    return source?.filter((e) =>
      (!kinds || kinds.includes(e.kind)) &&
      (agentId === "all" || e.actorId === agentId || e.targetId === agentId) &&
      (!q || [e.message, e.reason, e.task, name(e.actorId)].some((t) => t?.toLowerCase().includes(q))));
  }, [source, group, agentId, query, name]);
  const clear = () => { setGroup("all"); setAgentId("all"); setQuery(""); };

  if (events.error && !events.data) return <ErrorState error={events.error} onRetry={() => void events.refetch()} />;
  return (
    <>
      <PageHeader title="Decisions" actions={
        <Button variant="outline" onClick={() => setHeld(held ? null : (events.data ?? []))} disabled={!events.data}>
          {held ? <><Play />{missed > 0 ? `Show ${missed} new` : "Resume updates"}</> : <><Pause />Pause updates</>}
        </Button>
      }>What each agent decided, in its own words, with the reason.</PageHeader>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <ToggleGroup type="single" value={group} onValueChange={(v) => v && setGroup(v)} aria-label="Kind of decision">
          {Object.entries(GROUPS).map(([key, g]) => <ToggleGroupItem key={key} value={key}>{g.label}</ToggleGroupItem>)}
        </ToggleGroup>
        <div className="flex w-full gap-2 md:ml-auto md:w-auto">
          <Select value={agentId} onValueChange={setAgentId}>
            <SelectTrigger aria-label="Agent" className="md:w-40"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All agents</SelectItem>{agents.data?.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
          </Select>
          <div className="relative w-full md:w-56">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input type="search" aria-label="Search decisions" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8.5" />
          </div>
        </div>
      </div>
      {!shown ? <div className="max-w-3xl space-y-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div>
        : shown.length === 0 ? <EmptyState title="No decisions match" action={<Button variant="outline" size="sm" onClick={clear}>Clear the filters</Button>}>Try another agent or a shorter search.</EmptyState>
        : <>
            <p className="num mb-4 text-[13px] text-muted-foreground">{plural(shown.length, "decision")}{held && ", updates paused"}</p>
            <ol className="relative max-w-3xl before:absolute before:top-3 before:bottom-3 before:left-[4px] before:w-px before:bg-line">
              {shown.slice(0, limit).map((e) => (
                <li key={e.id} className="relative pb-6 pl-7">
                  <span aria-hidden className={cn("absolute top-3 left-0 size-[9px] rounded-full ring-4 ring-background", DOT[e.kind] ?? "bg-line")} />
                  <EventRow event={e} fresh={Date.parse(e.at) > openedWith} />
                </li>
              ))}
            </ol>
            {shown.length > limit && <Button variant="outline" onClick={() => setLimit(limit + PAGE)}>Show older decisions</Button>}
          </>}
    </>
  );
}
