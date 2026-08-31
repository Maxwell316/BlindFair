"use client";

import { TOKEN } from "@/lib/contracts/meta";
import { fromUnits } from "@/lib/format";
import { usePoolStats } from "@/lib/hooks/usePool";
import { useDraws } from "@/lib/hooks/useDraws";
import { useCountdown } from "@/lib/hooks/useCountdown";
import { CountdownClock } from "@/components/countdown-clock";

export function LiveStats() {
  const { stats } = usePoolStats();
  const { totalAwarded } = useDraws(stats?.currentRound);
  const { secondsLeft } = useCountdown(stats?.nextDrawTimestamp);

  const items = [
    { label: "In the pool", value: stats ? String(stats.depositorCount) : "—", sub: "depositors" },
    {
      label: "Prizes paid",
      value: stats ? fromUnits(totalAwarded) : "—",
      sub: `${TOKEN.symbol} · ${stats?.currentRound ?? 0} rounds`,
    },
    {
      label: "This round's prize",
      value: stats ? fromUnits(stats.yieldReserve) : "—",
      sub: TOKEN.symbol,
    },
  ];

  return (
    <section className="border-y border-line bg-paper-sunk/60">
      <div className="mx-auto grid max-w-6xl gap-px bg-line sm:grid-cols-4">
        {items.map((it) => (
          <div key={it.label} className="bg-paper px-6 py-7">
            <p className="eyebrow eyebrow--plain text-[0.6rem]">{it.label}</p>
            <p className="stat-figure mt-2 text-ink">{it.value}</p>
            <p className="mono mt-1 text-[0.72rem] text-ink-faint">{it.sub}</p>
          </div>
        ))}
        <div className="bg-paper px-6 py-7">
          <p className="eyebrow eyebrow--plain text-[0.6rem]">Next draw</p>
          <p className="mt-2">
            <CountdownClock secondsLeft={secondsLeft} />
          </p>
          <p className="mono mt-1 text-[0.72rem] text-ink-faint">
            {stats?.isDrawDue ? "due now" : "hh:mm:ss"}
          </p>
        </div>
      </div>
    </section>
  );
}
