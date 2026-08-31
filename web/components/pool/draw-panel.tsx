"use client";

import { CONTRACTS } from "@/lib/contracts";
import { TOKEN } from "@/lib/contracts/meta";
import { roundLabel } from "@/lib/format";
import { fromUnits } from "@/lib/format";
import { usePoolStats } from "@/lib/hooks/usePool";
import { useCountdown } from "@/lib/hooks/useCountdown";
import { useTx } from "@/lib/hooks/useTx";
import { useMyPosition } from "@/lib/hooks/useMyPosition";
import { CountdownClock } from "@/components/countdown-clock";

export function DrawPanel() {
  const { stats, refetch } = usePoolStats();
  const { refetch: refetchMe } = useMyPosition();
  const { secondsLeft } = useCountdown(stats?.nextDrawTimestamp);
  const drawTx = useTx();

  const canTrigger =
    stats?.isDrawDue && (stats.permissionlessDraw || false) && !stats.paused;

  async function trigger() {
    const ok = await drawTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "triggerDraw",
      label: "Trigger draw",
    });
    if (ok) {
      refetch();
      refetchMe();
    }
  }

  const nextRound = stats ? roundLabel(stats.currentRound + 1) : "Round —";
  const due = secondsLeft === 0;

  return (
    <section className="panel relative overflow-hidden p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Next draw · {nextRound}</p>
          <div className="mt-3">
            {due ? (
              <p className="font-[family-name:var(--font-display)] text-[2rem] text-royal">
                {drawTx.isBusy ? "Drawing…" : "Draw is due"}
              </p>
            ) : (
              <CountdownClock secondsLeft={secondsLeft} size="lg" />
            )}
          </div>
        </div>

        <div className="text-right">
          <p className="eyebrow eyebrow--plain justify-end">Prize reserve</p>
          <p className="stat-figure mt-1 text-royal">
            {stats ? fromUnits(stats.yieldReserve) : "—"}
          </p>
          <p className="mono text-[0.72rem] text-ink-faint">{TOKEN.symbol}</p>
        </div>
      </div>

      {due && (
        <div className="mt-5 border-t border-line pt-4">
          {drawTx.isBusy ? (
            <div className="flex items-center gap-3 text-[0.86rem] text-ink-soft">
              <ScanBar />
              Walking the encrypted cumulative weights…
            </div>
          ) : canTrigger ? (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn--blue" onClick={trigger} disabled={drawTx.isBusy}>
                Trigger the draw
              </button>
              <span className="text-[0.78rem] text-ink-faint">
                Permissionless — anyone can run it once it&rsquo;s due.
              </span>
            </div>
          ) : (
            <p className="text-[0.82rem] text-ink-soft">
              {stats?.paused
                ? "The pool is paused — the draw can’t run until it’s unpaused."
                : stats?.depositorCount === 0
                  ? "Waiting on the first depositor."
                  : "Waiting on the pool admin to run this round."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function ScanBar() {
  return (
    <span className="relative block h-4 w-24 overflow-hidden border border-line bg-paper-sunk">
      <span className="redact__bar" style={{ inset: 0, animation: "redact-scan 1.1s ease-in-out infinite" }} />
    </span>
  );
}
