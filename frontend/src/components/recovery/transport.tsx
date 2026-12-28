import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect } from "react";
import type { StepKind } from "@/api";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { SPEEDS, type Playback } from "@/hooks/use-playback";
import { STEP_MS, STEP_ORDER } from "@/lib/playback";
import { cn } from "@/lib/utils";

const LABEL: Record<StepKind, string> = {
  assign: "Hire", submit: "Submit", verify: "Verify", reject: "Reject", penalize: "Isolate",
  discover: "Search", select: "Rehire", resubmit: "Redo", reverify: "Recheck", complete: "Accept",
};
const isBad = (kind: StepKind) => kind === "reject" || kind === "penalize";

export function Transport({ playback: pb }: { playback: Playback }) {
  const { toggle, goTo, index } = pb;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement;
      if (event.metaKey || event.ctrlKey || event.altKey || el.closest("input, textarea, select, [role=dialog], [role=combobox], [role=listbox]")) return;
      if (event.key === " " && !el.closest("button, a")) { event.preventDefault(); toggle(); }
      if (event.key === "ArrowRight") { event.preventDefault(); goTo(index + 1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); goTo(index - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, goTo, index]);

  const arrived = new Map(pb.timed.map((t, i) => [t.step.kind, { ...t, i }]));
  // A live run shows the steps still to come. A finished run shows only what happened.
  const kinds = pb.live ? STEP_ORDER : pb.timed.map((t) => t.step.kind);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-1">
        <Hint label="Previous step (left arrow)"><Button variant="ghost" size="icon" aria-label="Previous step" disabled={index === 0} onClick={() => goTo(index - 1)}><ChevronLeft /></Button></Hint>
        <Hint label={pb.playing ? "Pause (space)" : "Play (space)"}>
          <Button size="icon" aria-label={pb.playing ? "Pause" : "Play"} onClick={toggle}>{pb.playing ? <Pause /> : <Play />}</Button>
        </Hint>
        <Hint label="Next step (right arrow)"><Button variant="ghost" size="icon" aria-label="Next step" disabled={index >= pb.timed.length - 1} onClick={() => goTo(index + 1)}><ChevronRight /></Button></Hint>
        <Hint label="Play from the start"><Button variant="ghost" size="icon" aria-label="Play from the start" onClick={pb.restart}><RotateCcw /></Button></Hint>
      </div>
      <ol className="order-last flex w-full gap-1 lg:order-none lg:w-auto lg:flex-1" aria-label="Steps">
        {kinds.map((kind) => {
          const t = arrived.get(kind);
          const fill = t ? Math.max(0, Math.min(1, (pb.time - t.start) / (t.end - t.start))) : 0;
          const current = t?.i === index;
          return (
            <li key={kind} style={{ flexGrow: STEP_MS[kind] }} className="min-w-0 basis-0">
              <button type="button" disabled={!t} aria-current={current ? "step" : undefined} aria-label={LABEL[kind]} onClick={() => t && goTo(t.i)} className="group block w-full py-1.5 text-left disabled:cursor-default">
                <span className="block h-1.5 overflow-hidden rounded-full bg-muted transition-colors group-hover:not-disabled:bg-line">
                  <span className={cn("block h-full rounded-full", isBad(kind) ? "bg-fault" : kind === "complete" || kind === "reverify" ? "bg-pass" : "bg-trace-fill")} style={{ width: `${fill * 100}%` }} />
                </span>
                <span className={cn("narrow mt-1.5 hidden truncate text-xs sm:block", current ? "font-medium text-foreground" : "text-muted-foreground", !t && "opacity-50")}>{LABEL[kind]}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div role="group" aria-label="Playback speed" className="ml-auto flex rounded-md border border-line p-0.5">
        {SPEEDS.map((s) => (
          <button key={s} type="button" aria-pressed={pb.speed === s} onClick={() => pb.setSpeed(s)} className={cn("num h-7 rounded-sm px-2 text-[13px]", pb.speed === s ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>{s}×</button>
        ))}
      </div>
    </div>
  );
}
