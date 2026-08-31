"use client";

import Link from "next/link";
import { TOKEN } from "@/lib/contracts/meta";
import { roundLabel } from "@/lib/format";
import { fromUnits, relativeTime } from "@/lib/format";
import { usePoolStats } from "@/lib/hooks/usePool";
import { useDraws } from "@/lib/hooks/useDraws";

export function DrawHistory({ limit }: { limit?: number }) {
  const { stats } = usePoolStats();
  const { draws, isLoading } = useDraws(stats?.currentRound);
  const rows = limit ? draws.slice(0, limit) : draws;

  return (
    <section className="panel">
      <div className="flex items-center justify-between border-b border-line px-6 py-4">
        <p className="eyebrow">Draw history</p>
        <Link href="/proof" className="text-[0.78rem] text-ink-soft hover:text-royal">
          Verify a draw →
        </Link>
      </div>

      {isLoading && !rows.length ? (
        <p className="px-6 py-8 text-[0.84rem] text-ink-faint">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="px-6 py-8 text-[0.84rem] text-ink-faint">
          No draws yet. The first winner will be picked when the countdown hits zero.
        </p>
      ) : (
        <ul>
          {rows.map((d) => (
            <li
              key={d.roundId}
              className="flex items-center gap-4 border-b border-line-soft px-6 py-4 last:border-0"
            >
              <span className="mono text-[0.8rem] text-ink-faint">{roundLabel(d.roundId)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.9rem] text-ink">
                  {fromUnits(d.prizeAmount)} {TOKEN.symbol}{" "}
                  <span className="text-ink-faint">to one encrypted depositor</span>
                </p>
                <p className="text-[0.74rem] text-ink-faint">{relativeTime(d.timestamp)}</p>
              </div>
              <span
                className={
                  d.isValid ? "stamp stamp--pending !text-verify !border-verify" : "stamp stamp--fail"
                }
                title={d.details}
              >
                {d.isValid ? "fair" : "check"}
              </span>
              <Link
                href={`/proof?round=${d.roundId}`}
                className="text-[0.78rem] text-royal hover:underline"
              >
                Proof
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
