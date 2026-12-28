import type { Edge, Node } from "@xyflow/react";
import type { Agent, Link } from "@/api";

export interface AgentNodeData extends Record<string, unknown> { agent: Agent; compact: boolean; dim: boolean }
export interface TraceEdgeData extends Record<string, unknown> { link: Link; lane: number; sourceOffset: number; targetOffset: number; dim: boolean; pulse: string | null }
export type AgentNode = Node<AgentNodeData, "agent">;
export type TraceEdge = Edge<TraceEdgeData, "trace">;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Columns by role: who asks, who works, who checks. Rows are ordered to shorten the traces. */
export function buildLayout(agents: Agent[], links: Link[], compact: boolean) {
  const w = compact ? 104 : 196;
  const h = compact ? 40 : 54;
  const gapX = compact ? 46 : 150;
  const row = h + 14;
  const requesters = agents.filter((a) => a.role === "requester");
  const workers = agents.filter((a) => a.role === "worker");
  const checkers = agents.filter((a) => a.role === "verifier" || a.role === "sentinel");
  const pull = (agent: Agent, column: Agent[]) => {
    const rows = links.filter((l) => l.source === agent.id || l.target === agent.id)
      .map((l) => column.findIndex((c) => c.id === (l.source === agent.id ? l.target : l.source))).filter((i) => i >= 0);
    return mean(rows);
  };
  const order = new Map(workers.map((a) => {
    const left = pull(a, requesters);
    const right = pull(a, checkers);
    return [a.id, (left ?? requesters.length) * 2 + (right ?? checkers.length)];
  }));
  workers.sort((a, b) => order.get(a.id)! - order.get(b.id)! || a.name.localeCompare(b.name));
  checkers.sort((a, b) => Number(a.role === "sentinel") - Number(b.role === "sentinel") || (pull(a, workers) ?? 99) - (pull(b, workers) ?? 99));

  const tallest = Math.max(requesters.length, workers.length, checkers.length);
  const positions = new Map<string, { x: number; y: number }>();
  [requesters, workers, checkers].forEach((column, c) => {
    const spread = (tallest * row) / Math.max(column.length, 1);
    column.forEach((agent, i) => positions.set(agent.id, { x: c * (w + gapX), y: spread * (i + 0.5) - h / 2 }));
  });
  return { positions, w, h };
}

/** Gives every link its own port on each side and its own lane between columns. */
export function routeLinks(links: Link[], positions: Map<string, { x: number; y: number }>, h: number) {
  const usable = links.filter((l) => positions.has(l.source) && positions.has(l.target));
  const offsets = new Map<string, { source: number; target: number }>();
  const side = (id: string, other: string) => (positions.get(other)!.x < positions.get(id)!.x ? "L" : "R");
  const ports = new Map<string, { id: string; end: "source" | "target"; y: number }[]>();
  for (const l of usable) {
    for (const [end, self, other] of [["source", l.source, l.target], ["target", l.target, l.source]] as const) {
      const key = self + side(self, other);
      ports.set(key, [...(ports.get(key) ?? []), { id: l.id, end, y: positions.get(other)!.y }]);
    }
  }
  for (const group of ports.values()) {
    group.sort((a, b) => a.y - b.y);
    const pitch = Math.min(9, (h - 12) / Math.max(group.length, 1));
    group.forEach((p, i) => {
      const entry = offsets.get(p.id) ?? { source: 0, target: 0 };
      entry[p.end] = (i - (group.length - 1) / 2) * pitch;
      offsets.set(p.id, entry);
    });
  }
  const lanes = new Map<string, number>();
  const channels = new Map<number, Link[]>();
  for (const l of usable) {
    const x = Math.min(positions.get(l.source)!.x, positions.get(l.target)!.x);
    channels.set(x, [...(channels.get(x) ?? []), l]);
  }
  for (const channel of channels.values()) {
    channel.sort((a, b) => positions.get(a.source)!.y + positions.get(a.target)!.y - positions.get(b.source)!.y - positions.get(b.target)!.y);
    channel.forEach((l, i) => lanes.set(l.id, (i + 1) / (channel.length + 1)));
  }
  return usable.map((link) => ({ link, lane: lanes.get(link.id)!, ...offsets.get(link.id)! }));
}
