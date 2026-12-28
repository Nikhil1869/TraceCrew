import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { ReputationEntry } from "@/api";
import { useWidth } from "@/hooks/use-size";
import { cn, dateTime, signed } from "@/lib/utils";

const H = 200;
const PAD = { top: 12, right: 44, bottom: 24, left: 30 };

/** A step line, because a score holds until the next decision changes it. */
export function ReputationChart({ entries, name }: { entries: ReputationEntry[]; name: string }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => PAD.left + (i / Math.max(entries.length - 1, 1)) * (width - PAD.left - PAD.right);
  const y = (score: number) => PAD.top + (1 - score / 100) * (H - PAD.top - PAD.bottom);
  const last = entries.at(-1);
  const path = entries.map((e, i) => (i === 0 ? `M${x(0)} ${y(e.score)}` : `H${x(i)}V${y(e.score)}`)).join("");
  const active = hover === null ? undefined : entries[Math.min(hover, entries.length - 1)];
  const index = active ? entries.indexOf(active) : 0;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const i = Math.round(((px - PAD.left) / (width - PAD.left - PAD.right)) * (entries.length - 1));
    setHover(Math.max(0, Math.min(entries.length - 1, i)));
  };
  const onKey = (e: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(entries.length - 1, (h ?? entries.length - 1) + move)));
  };

  return (
    <div ref={ref} className="relative" style={{ height: H }}>
      {width > 0 && last && (
        <svg width={width} height={H} tabIndex={0} role="img" aria-label={`${name}'s reputation over its last ${entries.length} changes, now ${last.score}. Use the arrow keys to read each change.`}
          onPointerMove={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)} className="rounded-md">
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
              <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" fontSize={12} fill="var(--muted-foreground)" className="num">{v}</text>
            </g>
          ))}
          <text x={PAD.left} y={H - 5} fontSize={12} fill="var(--muted-foreground)">{dateTime(entries[0]!.at)}</text>
          <text x={width - PAD.right} y={H - 5} textAnchor="end" fontSize={12} fill="var(--muted-foreground)">{dateTime(last.at)}</text>
          <path d={path} fill="none" stroke="var(--trace-fill)" strokeWidth={2} strokeLinejoin="round" />
          {entries.map((e, i) => e.delta <= -10 && <circle key={e.at + i} cx={x(i)} cy={y(e.score)} r={5} fill="var(--fault)" stroke="var(--card)" strokeWidth={2} />)}
          <text x={x(entries.length - 1) + 9} y={y(last.score) + 5} fontSize={15} fontWeight={600} fill="var(--foreground)" className="num">{last.score}</text>
          {active && (
            <g pointerEvents="none">
              <line x1={x(index)} x2={x(index)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--line)" />
              <circle cx={x(index)} cy={y(active.score)} r={5} fill="var(--trace-fill)" stroke="var(--card)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {active && (
        <div role="status" className="pointer-events-none absolute top-1 z-10 w-52 rounded-md border border-line bg-raised px-3 py-2 text-[13px] shadow-lg" style={{ left: Math.max(0, Math.min(width - 208, x(index) + (x(index) > width / 2 ? -220 : 12))) }}>
          <p className="num font-semibold">{active.score} <span className={cn("font-medium", active.delta < 0 ? "text-fault" : "text-pass")}>{signed(active.delta)}</span></p>
          <p>{active.reason}</p>
          <p className="num text-muted-foreground">{dateTime(active.at)}</p>
        </div>
      )}
    </div>
  );
}
