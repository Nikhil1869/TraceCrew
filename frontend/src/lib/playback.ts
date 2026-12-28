import type { Run, RunStep, StepKind } from "@/api/schemas";

/** Order of a recovery. A step a backend leaves out counts as done once a later one starts. */
export const STEP_ORDER: StepKind[] = [
  "assign", "submit", "verify", "reject", "penalize", "discover", "select", "resubmit", "reverify", "complete",
];

/** How long each step plays for, in milliseconds. Unrelated to how long it really took. */
export const STEP_MS: Record<StepKind, number> = {
  assign: 1300, submit: 1500, verify: 2800, reject: 1500, penalize: 1900,
  discover: 2600, select: 1500, resubmit: 1700, reverify: 2400, complete: 2200,
};

export interface TimedStep { step: RunStep; start: number; end: number }

export function timeSteps(steps: RunStep[]): TimedStep[] {
  let t = 0;
  return steps.map((step) => {
    const start = t;
    t += STEP_MS[step.kind];
    return { step, start, end: t };
  });
}

export const playLength = (run: Run) => run.steps.reduce((sum, s) => sum + STEP_MS[s.kind], 0);

/** Progress of each kind at playhead `t`, each from 0 to 1. A pure function, so the player can scrub. */
export function progressAt(timed: TimedStep[], t: number): Record<StepKind, number> {
  const p = {} as Record<StepKind, number>;
  let furthest = -1;
  for (const { step, start, end } of timed) {
    const value = Math.max(0, Math.min(1, (t - start) / (end - start)));
    p[step.kind] = value;
    if (value > 0) furthest = Math.max(furthest, STEP_ORDER.indexOf(step.kind));
  }
  STEP_ORDER.forEach((kind, i) => { p[kind] ??= i < furthest ? 1 : 0; });
  return p;
}

export function stepIndexAt(timed: TimedStep[], t: number): number {
  let index = 0;
  timed.forEach((s, i) => { if (t >= s.start) index = i; });
  return index;
}
