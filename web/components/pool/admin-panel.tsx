"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { parseUnits } from "viem";
import { CONTRACTS } from "@/lib/contracts";
import { TOKEN } from "@/lib/contracts/meta";
import { usePoolStats } from "@/lib/hooks/usePool";
import { useMyPosition } from "@/lib/hooks/useMyPosition";
import { useTx } from "@/lib/hooks/useTx";

const POOL = CONTRACTS.blindFairPool.address;
const OPERATOR_WINDOW = 365 * 24 * 60 * 60;

/** Only rendered for the deployment owner — folds away for everyone else. */
export function AdminPanel() {
  const { address } = useAccount();
  const { stats, refetch } = usePoolStats();
  const { isPoolOperator, refetch: refetchMe } = useMyPosition();
  const pauseTx = useTx();
  const fundTx = useTx();
  const approveTx = useTx();
  const [fund, setFund] = useState("");

  if (!stats || !address || address.toLowerCase() !== stats.owner.toLowerCase()) return null;

  async function togglePause() {
    const ok = await pauseTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: stats!.paused ? "unpause" : "pause",
      label: stats!.paused ? "Unpause pool" : "Pause pool",
    });
    if (ok) refetch();
  }

  async function approve() {
    const until = BigInt(Math.floor(Date.now() / 1000) + OPERATOR_WINDOW);
    const ok = await approveTx.run({
      ...CONTRACTS.confidentialToken,
      functionName: "setOperator",
      args: [POOL, until],
      label: "Approve pool as operator",
    });
    if (ok) refetchMe();
  }

  async function fundReserve() {
    const amount = parseUnits(fund || "0", TOKEN.decimals);
    if (amount <= 0n) return;
    const ok = await fundTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "fundYieldReserve",
      args: [amount],
      label: "Fund prize reserve",
    });
    if (ok) {
      setFund("");
      refetch();
    }
  }

  return (
    <section className="panel panel--sunk p-6">
      <p className="eyebrow">Admin · owner only</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn--ghost btn--sm" onClick={togglePause} disabled={pauseTx.isBusy}>
          {stats.paused ? "Unpause pool" : "Pause pool"}
        </button>
        <span className="mono text-[0.72rem] text-ink-faint">
          interval {stats.drawInterval}s · {stats.permissionlessDraw ? "permissionless" : "owner-only"} draw
        </span>
      </div>

      <div className="mt-4 border-t border-line-soft pt-4">
        {!isPoolOperator ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={approve} disabled={approveTx.isBusy}>
            Approve pool to pull your bfUSD (needed to fund)
          </button>
        ) : (
          <div className="flex items-stretch gap-2">
            <input
              className="field !py-2 !text-[0.9rem]"
              inputMode="decimal"
              placeholder={`Prize to add (${TOKEN.symbol})`}
              value={fund}
              onChange={(e) => setFund(e.target.value)}
            />
            <button type="button" className="btn btn--blue btn--sm shrink-0" onClick={fundReserve} disabled={fundTx.isBusy}>
              {fundTx.isBusy ? "Funding…" : "Fund reserve"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
