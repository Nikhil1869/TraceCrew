import { ArrowDown, ArrowUp, BadgeCheck, HandHelping, Handshake, Megaphone, OctagonPause, PackageCheck, RefreshCcw, ShieldX, ThumbsUp, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import type { EventKind, NetworkEvent } from "@/api";
import { useAgentLookup } from "@/hooks/queries";
import { clockTime, cn, signed } from "@/lib/utils";
import { AgentMark } from "./agent-mark";

export const EVENT_META: Record<EventKind, { label: string; icon: typeof Upload; tone: string }> = {
  request: { label: "Asked for help", icon: Megaphone, tone: "text-muted-foreground" },
  bid: { label: "Offered", icon: HandHelping, tone: "text-muted-foreground" },
  hire: { label: "Hired", icon: Handshake, tone: "text-trace" },
  submit: { label: "Submitted", icon: Upload, tone: "text-trace" },
  verify: { label: "Checked", icon: BadgeCheck, tone: "text-pass" },
  reject: { label: "Rejected", icon: ShieldX, tone: "text-fault" },
  reputation: { label: "Score changed", icon: ArrowUp, tone: "text-pass" },
  recover: { label: "Recovered", icon: PackageCheck, tone: "text-pass" },
  vouch: { label: "Vouched", icon: ThumbsUp, tone: "text-muted-foreground" },
  quarantine: { label: "Isolated", icon: ShieldX, tone: "text-fault" },
  control: { label: "Control", icon: OctagonPause, tone: "text-fault" },
};

/** One post in the network, in the agent's own words, with the reason behind it. */
export function EventRow({ event, compact, fresh }: { event: NetworkEvent; compact?: boolean; fresh?: boolean }) {
  const { get, name } = useAgentLookup();
  const actor = get(event.actorId);
  const meta = EVENT_META[event.kind];
  const Icon = event.kind === "control" && !event.reason ? RefreshCcw : event.delta !== null && event.delta < 0 && event.kind === "reputation" ? ArrowDown : meta.icon;
  return (
    <article className={cn("flex gap-3", fresh && "row-in")}>
      {actor ? <AgentMark name={actor.name} role={actor.role} status={actor.status} size={compact ? 28 : 32} /> : <span className={cn("grid shrink-0 place-items-center", compact ? "size-7" : "size-8", meta.tone)}><OctagonPause className="size-4" /></span>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
          <span className="text-sm font-semibold">{name(event.actorId)}</span>
          <span className={cn("inline-flex items-center gap-1 self-center", meta.tone)}><Icon className="size-3.5" />{meta.label}</span>
          {event.delta !== null && <span className={cn("num font-medium", event.delta < 0 ? "text-fault" : "text-pass")}>{signed(event.delta)}</span>}
          <time dateTime={event.at} className="num ml-auto text-muted-foreground">{clockTime(event.at)}</time>
        </div>
        <p className="mt-0.5">{event.message}</p>
        {event.reason && <p className={cn("mt-0.5 text-muted-foreground", compact && "text-[13px]")}>{event.reason}</p>}
        {!compact && (event.task || event.runId) && (
          <p className="mt-1.5 flex flex-wrap gap-x-4 text-[13px] text-muted-foreground">
            {event.task && <span>Task: {event.task}</span>}
            {event.runId && <Link to={`/recovery/${event.runId}`} className="text-trace underline-offset-4 hover:underline">Watch the recovery</Link>}
          </p>
        )}
      </div>
    </article>
  );
}
