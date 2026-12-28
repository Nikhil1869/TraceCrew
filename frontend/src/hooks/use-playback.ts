import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Run } from "@/api";
import { stepIndexAt, timeSteps } from "@/lib/playback";

export const SPEEDS = [0.5, 1, 2] as const;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Drives the recovery from a single playhead. A finished run plays through. A
 * live run plays the steps it has and waits at the end until the next arrives.
 */
export function usePlayback(run: Run) {
  const timed = useMemo(() => timeSteps(run.steps), [run.steps]);
  const total = timed.at(-1)?.end ?? 0;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const latest = useRef({ total, speed, timed });
  useEffect(() => { latest.current = { total, speed, timed }; });

  const live = run.status === "running";
  const atEnd = time >= total;

  useEffect(() => {
    if (!playing) return;
    if (prefersReducedMotion()) {
      // Move one finished step at a time instead of animating between them.
      const advance = () => setTime((t) => {
        const { timed: steps, total: end } = latest.current;
        const next = steps.find((s) => s.end > t + 1);
        // One millisecond before the end still belongs to this step.
        return next ? (next.end === end ? end : next.end - 1) : t;
      });
      advance();
      const timer = setInterval(advance, 1800);
      return () => clearInterval(timer);
    }
    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      setTime((t) => Math.min(latest.current.total, t + dt * latest.current.speed));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  useEffect(() => { if (playing && !live && total > 0 && atEnd) setPlaying(false); }, [playing, live, atEnd, total]);

  const index = stepIndexAt(timed, time);
  const seek = useCallback((t: number) => { setPlaying(false); setTime(Math.max(0, Math.min(latest.current.total, t))); }, []);
  /** Shows a step in its finished state. */
  const goTo = useCallback((i: number) => {
    const { timed: steps } = latest.current;
    const target = steps[Math.max(0, Math.min(steps.length - 1, i))];
    if (target) seek(target.end - 1);
  }, [seek]);
  const toggle = useCallback(() => {
    if (!playing && time >= latest.current.total) setTime(0);
    setPlaying(!playing);
  }, [playing, time]);
  const restart = useCallback(() => { setTime(0); setPlaying(true); }, []);

  return { timed, total, time, index, playing, speed, atEnd, live, waiting: live && atEnd, setSpeed, seek, goTo, toggle, restart };
}
export type Playback = ReturnType<typeof usePlayback>;
