"use client";

import { useEffect, useRef, useState } from "react";
import { CONTRACTS } from "@/lib/contracts";
import { useTx } from "@/lib/hooks/useTx";
import { useMyPosition } from "@/lib/hooks/useMyPosition";
import { useDecryptableValue } from "@/lib/fhe/useDecryptableValue";

const POOL = CONTRACTS.blindFairPool.address;

export function OddsCard() {
  const { isDepositor, oddsHandle, hasOdds, refetch } = useMyPosition();
  const computeTx = useTx();
  const { state, value, reveal, hide } = useDecryptableValue(oddsHandle, POOL);
  const [wantReveal, setWantReveal] = useState(false);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;

  useEffect(() => {
    if (wantReveal && hasOdds && state === "hidden") {
      setWantReveal(false);
      void revealRef.current();
    }
  }, [wantReveal, hasOdds, state]);

  async function compute() {
    const ok = await computeTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "getMyEncryptedOdds",
      label: "Compute odds",
    });
    if (ok) {
      setWantReveal(true);
      refetch();
    }
  }

  const bucket = value !== null ? Math.max(0, Math.min(20, Number(value))) : null;
  const sharePct = bucket !== null ? bucket * 5 : null;
  const topPct = bucket !== null ? Math.max(1, 100 - bucket * 5) : null;

  return (
    <section className="panel p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Your odds this round</p>
          <p className="mt-1 max-w-sm text-[0.82rem] text-ink-soft">
            Computed by FHE comparison against the encrypted pool total — in 5% buckets, no division, nobody&rsquo;s
            balance revealed. Not even yours.
          </p>
        </div>
      </div>

      <div className="mt-5">
        <div className="flex gap-[3px]" aria-hidden>
          {Array.from({ length: 20 }, (_, i) => (
            <span
              key={i}
              className={`h-8 flex-1 border transition-colors duration-300 ${
                bucket !== null && i < bucket
                  ? "border-royal bg-royal"
                  : "border-line bg-paper-sunk"
              }`}
            />
          ))}
        </div>

        <div className="mt-4 min-h-[3rem]">
          {state === "revealed" && bucket !== null ? (
            <p className="text-[0.95rem] text-ink">
              You hold <span className="font-semibold text-royal">≥ {sharePct}%</span> of the pool — roughly the{" "}
              <span className="font-semibold">top {topPct}%</span> of depositors this round.
            </p>
          ) : (
            <p className="text-[0.86rem] text-ink-faint">
              {isDepositor
                ? "Run the FHE computation to see your bucket."
                : "Join the pool to compute your odds."}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn--blue btn--sm"
          onClick={compute}
          disabled={!isDepositor || computeTx.isBusy || state === "working"}
        >
          {computeTx.isBusy
            ? "Computing on-chain…"
            : state === "working"
              ? "Decrypting…"
              : hasOdds
                ? "Recompute odds"
                : "Compute my odds"}
        </button>
        {state === "revealed" && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={hide}>
            Hide
          </button>
        )}
      </div>
    </section>
  );
}
