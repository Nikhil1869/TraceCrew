export type Pt = readonly [number, number];
export interface Box { x: number; y: number; w: number; h: number }
export interface Layout {
  height: number;
  portrait: boolean;
  task: Box;
  agents: Box[];
  gate: Box;
  accept: Box;
  /** Requester to agent i, agent i to gate, gate to accepted. */
  toAgent: Pt[][];
  toGate: Pt[][];
  out: Pt[];
}

export const SLOTS = 5;
const CHECK_H = 45;
const GATE_HEAD = 46;

/** Turns right-angle corners into 45 degree ones, the way board traces are routed. */
export function chamfer(points: Pt[], size = 12): Pt[] {
  const out: Pt[] = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    const next = points[i + 1];
    if (!prev || !next) { out.push(p); return; }
    const toward = (q: Pt): Pt => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const k = d === 0 ? 0 : Math.min(size, d / 2) / d;
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    };
    out.push(toward(prev), toward(next));
  });
  return out;
}

export const toPath = (points: Pt[]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export function pointAt(points: Pt[], progress: number): Pt {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]));
  let left = lengths.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, progress));
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!;
    if (left <= length && length > 0) {
      const [a, b] = [points[i]!, points[i + 1]!];
      const k = left / length;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
    left -= length;
  }
  return points[points.length - 1]!;
}

export function layoutStage(width: number, checks: number): Layout {
  const gateH = GATE_HEAD + Math.max(checks, 3) * CHECK_H + 6;
  return width < 740 ? portrait(width, gateH) : landscape(width, gateH);
}

function landscape(W: number, gateH: number): Layout {
  const agentH = 72;
  const gap = 14;
  const height = SLOTS * agentH + (SLOTS - 1) * gap;
  const mid = height / 2;
  const tight = W < 940;
  const taskW = tight ? 134 : W * 0.17;
  const agentX = W * (tight ? 0.245 : 0.27);
  const agentW = W * (tight ? 0.295 : 0.245);
  const gateX = W * 0.61;
  const gateW = W * (tight ? 0.23 : 0.215);
  const acceptW = tight ? 88 : W * 0.115;
  const task = { x: 0, y: mid - 74, w: taskW, h: 148 };
  const gate = { x: gateX, y: mid - gateH / 2, w: gateW, h: gateH };
  const accept = { x: W - acceptW, y: mid - 52, w: acceptW, h: 104 };
  const agents = Array.from({ length: SLOTS }, (_, i) => ({ x: agentX, y: i * (agentH + gap), w: agentW, h: agentH }));
  const pitch = 11;
  const port = (i: number) => mid + (i - 2) * pitch;
  // Outer rows turn first, so traces never cross.
  const lane = (from: number, to: number, i: number) => from + (to - from) * (0.28 + (i <= 2 ? i : 4 - i) * 0.2);
  return {
    height, portrait: false, task, agents, gate, accept,
    toAgent: agents.map((a, i) => {
      const y = a.y + a.h / 2;
      const x = lane(taskW, agentX, i);
      return chamfer([[taskW, port(i)], [x, port(i)], [x, y], [agentX, y]]);
    }),
    toGate: agents.map((a, i) => {
      const y = a.y + a.h / 2;
      const x = gateX - (lane(taskW, agentX, i) - taskW) * ((gateX - agentX - agentW) / (agentX - taskW));
      return chamfer([[agentX + agentW, y], [x, y], [x, port(i)], [gateX, port(i)]]);
    }),
    out: [[gateX + gateW, mid], [accept.x, mid]],
  };
}

function portrait(W: number, gateH: number): Layout {
  const gutter = 30;
  const inner = W - gutter * 2;
  const agentH = 50;
  const gap = 8;
  const task = { x: gutter, y: 0, w: inner, h: 74 };
  const top = task.h + 22;
  const agents = Array.from({ length: SLOTS }, (_, i) => ({ x: gutter, y: top + i * (agentH + gap), w: inner, h: agentH }));
  const gateY = top + SLOTS * (agentH + gap) + 12;
  const gate = { x: gutter, y: gateY, w: inner, h: gateH };
  const accept = { x: gutter, y: gateY + gateH + 26, w: inner, h: 52 };
  const taskPort = (i: number) => task.y + 15 + i * 11;
  const gatePort = (i: number) => gate.y + 24 + i * 11;
  return {
    height: accept.y + accept.h, portrait: true, task, agents, gate, accept,
    // The left gutter carries hires down, the right gutter carries work to the gate.
    toAgent: agents.map((a, i) => {
      const x = gutter - 7 - i * 5;
      return chamfer([[gutter, taskPort(4 - i)], [x, taskPort(4 - i)], [x, a.y + a.h / 2], [gutter, a.y + a.h / 2]], 5);
    }),
    toGate: agents.map((a, i) => {
      const x = W - gutter + 7 + (4 - i) * 5;
      return chamfer([[W - gutter, a.y + a.h / 2], [x, a.y + a.h / 2], [x, gatePort(4 - i)], [W - gutter, gatePort(4 - i)]], 5);
    }),
    out: [[W / 2, gate.y + gateH], [W / 2, accept.y]],
  };
}
