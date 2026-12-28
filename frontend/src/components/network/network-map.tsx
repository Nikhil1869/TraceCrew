import { Background, BackgroundVariant, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type EdgeProps, type NodeProps } from "@xyflow/react";
import { Maximize, Minus, Plus } from "lucide-react";
import { memo, useEffect, useMemo } from "react";
import type { Agent, Link, NetworkEvent } from "@/api";
import { AgentMark } from "@/components/agent-mark";
import { chamfer, toPath, type Pt } from "@/components/recovery/geometry";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { buildLayout, routeLinks, type AgentNode, type TraceEdge } from "./graph";

const LINK_COLOR: Record<Link["kind"], string> = { hire: "var(--trace-fill)", verify: "var(--pass)", vouch: "var(--muted-foreground)", blocked: "var(--fault)" };

const AgentNodeView = memo(({ data, selected }: NodeProps<AgentNode>) => {
  const { agent, compact, dim } = data;
  const busy = agent.status === "working" || agent.status === "verifying";
  return (
    <div className={cn("flex size-full items-center gap-2.5 overflow-hidden rounded-lg border bg-card px-2.5 transition-[opacity,border-color,background-color] duration-300 hover:border-muted-foreground",
      selected ? "border-foreground bg-raised" : agent.status === "quarantined" ? "hatch border-dashed border-fault" : busy ? "border-trace-fill/70" : "border-line", dim && "opacity-25")}>
      <Handle id="L" type="target" position={Position.Left} className="invisible" />
      <Handle id="R" type="source" position={Position.Right} className="invisible" />
      <AgentMark name={agent.name} role={agent.role} status={agent.status} size={compact ? 22 : 32} />
      <div className="min-w-0 flex-1 text-left leading-tight">
        <p className={cn("truncate font-semibold", compact && "text-xs")}>{agent.name}</p>
        {!compact && <p className="mt-0.5 truncate text-xs text-muted-foreground">{agent.status === "quarantined" ? "Isolated" : (agent.currentTask ?? agent.capabilities[0])}</p>}
      </div>
      {!compact && <span className="num text-[15px] font-semibold">{agent.reputation}</span>}
    </div>
  );
});

function TraceEdgeView({ data, source, target, ...e }: EdgeProps<TraceEdge>) {
  const { getNode } = useReactFlow<AgentNode, TraceEdge>();
  if (!data) return null;
  const { link, lane, sourceOffset, targetOffset, dim, pulse } = data;
  const a = getNode(source);
  const b = getNode(target);
  // The handles only anchor the edge. Ports sit on whichever sides face each other.
  const same = a && b && Math.abs(a.position.x - b.position.x) < 1;
  const sw = a?.width ?? 0;
  const sy = e.sourceY + sourceOffset;
  const ty = e.targetY + targetOffset;
  const points: Pt[] = same
    ? [[e.sourceX, sy], [e.sourceX + 12 + lane * 20, sy], [e.sourceX + 12 + lane * 20, ty], [e.targetX + sw, ty]]
    : (() => { const x = e.sourceX + 14 + (e.targetX - e.sourceX - 28) * lane; return [[e.sourceX, sy], [x, sy], [x, ty], [e.targetX, ty]] satisfies Pt[]; })();
  const d = toPath(chamfer(points, 8));
  const color = LINK_COLOR[link.kind];
  return (
    <g opacity={dim ? 0.08 : 1} style={{ transition: "opacity 300ms" }} fill="none">
      <path d={d} stroke={color} strokeWidth={Math.min(3, 1.1 + link.count / 25)} strokeOpacity={pulse ? 1 : link.kind === "blocked" ? 0.8 : 0.42} strokeDasharray={link.kind === "blocked" ? "3 6" : link.kind === "vouch" ? "7 4" : undefined} style={{ transition: "stroke-opacity 400ms" }} />
      {pulse && (
        <g key={pulse} className="packet">
          <path d={d} stroke={color} strokeWidth={9} opacity={0.18} />
          <circle r={5} fill={color} stroke="var(--background)" strokeWidth={2}><animateMotion dur="1.5s" repeatCount="2" path={d} /></circle>
        </g>
      )}
    </g>
  );
}

const nodeTypes = { agent: AgentNodeView };
const edgeTypes = { trace: TraceEdgeView };

interface Props {
  agents: Agent[];
  links: Link[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  latest: NetworkEvent | undefined;
  compact: boolean;
}

function Map_({ agents, links, selectedId, onSelect, latest, compact }: Props) {
  const flow = useReactFlow();
  const roster = agents.map((a) => a.id).join();
  // Positions depend on who is in the network, not on every status change.
  const layout = useMemo(() => buildLayout([...agents], links, compact), [roster, compact]); // eslint-disable-line react-hooks/exhaustive-deps
  const near = useMemo(() => {
    if (!selectedId) return null;
    return new Set([selectedId, ...links.filter((l) => l.source === selectedId || l.target === selectedId).flatMap((l) => [l.source, l.target])]);
  }, [selectedId, links]);

  const nodes = useMemo<AgentNode[]>(() => agents.map((agent) => ({
    id: agent.id, type: "agent", position: layout.positions.get(agent.id) ?? { x: 0, y: 0 }, width: layout.w, height: layout.h,
    selected: agent.id === selectedId, data: { agent, compact, dim: near ? !near.has(agent.id) : false },
    ariaLabel: `${agent.name}, ${agent.role}, reputation ${agent.reputation}, ${agent.status === "quarantined" ? "isolated" : agent.status}`,
  })), [agents, layout, selectedId, near, compact]);

  const edges = useMemo<TraceEdge[]>(() => routeLinks(links, layout.positions, layout.h).map(({ link, lane, source, target }) => {
    const pair = latest && [latest.actorId, latest.targetId];
    const pulse = pair?.includes(link.source) && pair.includes(link.target) ? latest!.id : null;
    return { id: link.id, type: "trace", source: link.source, target: link.target, focusable: false, zIndex: pulse ? 1 : 0,
      data: { link, lane, sourceOffset: source, targetOffset: target, pulse, dim: selectedId ? link.source !== selectedId && link.target !== selectedId : false } };
  }), [links, layout, latest, selectedId]);

  useEffect(() => { const t = setTimeout(() => void flow.fitView({ padding: "20px" }), 30); return () => clearTimeout(t); }, [flow, layout]);

  return (
    <ReactFlow
      nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
      onNodeClick={(_, node) => onSelect(node.id === selectedId ? null : node.id)}
      onPaneClick={() => onSelect(null)}
      onKeyDown={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>(".react-flow__node")?.dataset.id;
        if (id && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(id); }
        if (e.key === "Escape") onSelect(null);
      }}
      nodesDraggable={false} nodesConnectable={false} disableKeyboardA11y={false}
      minZoom={0.3} maxZoom={1.6} fitView fitViewOptions={{ padding: "20px" }} preventScrolling={false} zoomOnScroll={false} panOnScroll={false}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--border)" />
      <div className="absolute bottom-3 left-3 z-10 flex gap-1 rounded-lg border border-line bg-raised p-1">
        <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom out" onClick={() => void flow.zoomOut({ duration: 200 })}><Minus /></Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom in" onClick={() => void flow.zoomIn({ duration: 200 })}><Plus /></Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Fit the whole network" onClick={() => void flow.fitView({ padding: "20px", duration: 300 })}><Maximize /></Button>
      </div>
    </ReactFlow>
  );
}

export function NetworkMap(props: Props) {
  return <ReactFlowProvider><Map_ {...props} /></ReactFlowProvider>;
}
