"use client";

import { CONTRACTS } from "@/lib/contracts";
import { fromUnits } from "@/lib/format";
import { useMyPosition } from "@/lib/hooks/useMyPosition";
import { useDecryptableValue } from "@/lib/fhe/useDecryptableValue";
import { Redacted } from "@/components/redacted";
import { TOKEN } from "@/lib/contracts/meta";

const POOL = CONTRACTS.blindFairPool.address;

export function BalanceCard() {
  const { balanceHandle, hasBalance, isDepositor } = useMyPosition();
  const { state, value, reveal, hide } = useDecryptableValue(balanceHandle, POOL);

  return (
    <section className="panel p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Your confidential balance</p>
          <p className="mt-1 text-[0.82rem] text-ink-soft">
            Held encrypted on-chain. Only you can lift the bar.
          </p>
        </div>
        <span className="mono text-[0.7rem] text-ink-faint">euint64</span>
      </div>

      <div className="mt-6 flex items-end gap-3">
        {hasBalance || isDepositor ? (
          <Redacted state={state} hint="184,320.00" suffix={TOKEN.symbol}>
            {value !== null ? fromUnits(value, true) : null}
          </Redacted>
        ) : (
          <p className="font-[family-name:var(--font-display)] text-2xl text-ink-faint">
            Not in the pool yet
          </p>
        )}
      </div>

      {(hasBalance || isDepositor) && (
        <div className="mt-5 flex items-center gap-3">
          {state === "revealed" ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={hide}>
              Hide again
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--blue btn--sm"
              onClick={reveal}
              disabled={state === "working" || !balanceHandle}
            >
              {state === "working" ? "Decrypting…" : "Decrypt to view"}
            </button>
          )}
          <span className="text-[0.74rem] text-ink-faint">
            {state === "revealed"
              ? "Shown to you only — never logged."
              : "Signs an EIP-712 request, not a transaction."}
          </span>
        </div>
      )}
    </section>
  );
}
