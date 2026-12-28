import type { Run } from "@/api";
import { RecoveryStage } from "@/components/recovery/recovery-stage";
import { Transport } from "@/components/recovery/transport";
import { useAgentLookup } from "@/hooks/queries";
import { usePlayback } from "@/hooks/use-playback";

export function LiveRecoveryPlayer({ run }: { run: Run }) {
  const playback = usePlayback(run);
  const { get } = useAgentLookup();
  const step = playback.timed[playback.index]?.step;
  return <section className="mb-5 rounded-lg border bg-card p-4" aria-label="Verified recovery playback">
    <h2 className="text-lg font-semibold">{step?.title ?? run.title}</h2>
    <p className="mb-4 text-sm text-muted-foreground">{step?.detail}</p>
    <RecoveryStage run={run} timed={playback.timed} time={playback.time} lookup={get} />
    <div className="mt-4"><Transport playback={playback} /></div>
  </section>;
}
