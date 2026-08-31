"use client";

import { useEffect, useState } from "react";
import { CONTRACTS } from "@/lib/contracts";
import { TOKEN } from "@/lib/contracts/meta";
import { fromUnits } from "@/lib/format";
import { useTx } from "@/lib/hooks/useTx";
import { useMyPosition } from "@/lib/hooks/useMyPosition";
import { useDecryptableValue } from "@/lib/fhe/useDecryptableValue";
import { Redacted } from "@/components/redacted";
import { ConfettiBurst } from "@/components/confetti-burst";

const POOL = CONTRACTS.blindFairPool.address;

export function WinningsCard() {
  const { winningsHandle, hasWinnings, isDepositor, refetch } = useMyPosition();
  const { state, value, reveal, hide } = useDecryptableValue(winningsHandle, POOL);
  const claimTx = useTx();
  const [celebrated, setCelebrated] = useState(false);

  const amount = value !== null ? value : null;
  const hasPrize = amount !== null && amount > 0n;

  useEffect(() => {
    if (state === "revealed" && hasPrize) setCelebrated(true);
  }, [state, hasPrize]);

  async function claim() {
    const ok = await claimTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "claim",
      label: "Claim winnings",
    });
    if (ok) {
      refetch();
      hide();
    }
  }

  if (!isDepositor && !hasWinnings) return null;

  return (
    <section className="panel panel--seal relative overflow-hidden p-6">
      <ConfettiBurst fire={celebrated} />
      <p className="eyebrow">Prize winnings</p>

      {!hasWinnings ? (
        <p className="mt-3 text-[0.86rem] text-ink-soft">
          Nothing waiting. If you&rsquo;re picked in a draw, your encrypted prize lands here — only you can read it.
        </p>
      ) : (
        <>
          <div className="mt-4">
            <Redacted state={state} hint="500.00" suffix={TOKEN.symbol}>
              {amount !== null ? fromUnits(amount, true) : null}
            </Redacted>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {state !== "revealed" ? (
              <button
                type="button"
                className="btn btn--blue btn--sm"
                onClick={reveal}
                disabled={state === "working"}
              >
                {state === "working" ? "Revealing…" : "Reveal winnings"}
              </button>
            ) : hasPrize ? (
              <button type="button" className="btn btn--blue" onClick={claim} disabled={claimTx.isBusy}>
                {claimTx.isBusy ? "Claiming…" : `Claim ${fromUnits(amount!, true)} ${TOKEN.symbol}`}
              </button>
            ) : (
              <p className="text-[0.84rem] text-ink-soft">
                This wallet has no unclaimed prize right now.
              </p>
            )}
            {state === "revealed" && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={hide}>
                Hide
              </button>
            )}
          </div>
          <p className="mt-3 text-[0.73rem] text-ink-faint">
            Claiming moves the encrypted prize handle straight to your bfUSD balance. No amount is ever emitted on-chain.
          </p>
        </>
      )}
    </section>
  );
}
