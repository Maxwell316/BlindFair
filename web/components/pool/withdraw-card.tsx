"use client";

import { useMemo, useState } from "react";
import { useAccount } from "wagmi";
import { toast } from "sonner";
import { CONTRACTS } from "@/lib/contracts";
import { TOKEN } from "@/lib/contracts/meta";
import { toUnits } from "@/lib/format";
import { toFriendlyError } from "@/lib/errors";
import { useTx } from "@/lib/hooks/useTx";
import { useMyPosition } from "@/lib/hooks/useMyPosition";
import { usePoolStats } from "@/lib/hooks/usePool";
import { useEncryptedInput } from "@/lib/fhe/useEncryptedInput";

const POOL = CONTRACTS.blindFairPool.address;

export function WithdrawCard() {
  const { address } = useAccount();
  const { isDepositor, refetch } = useMyPosition();
  const { refetch: refetchStats } = usePoolStats();
  const encrypt = useEncryptedInput();
  const allTx = useTx();
  const partialTx = useTx();

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [encrypting, setEncrypting] = useState(false);

  const parsed = useMemo(() => {
    if (!amount.trim()) return { units: null as bigint | null, error: null as string | null };
    try {
      return { units: toUnits(amount), error: null };
    } catch (err) {
      return { units: null, error: err instanceof Error ? err.message : "Invalid amount" };
    }
  }, [amount]);

  const busy = allTx.isBusy || partialTx.isBusy || encrypting;

  async function withdrawAll() {
    const ok = await allTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "withdrawAll",
      label: "Withdraw all",
    });
    if (ok) {
      refetch();
      refetchStats();
    }
  }

  async function withdrawPartial() {
    if (!address || !parsed.units) return;
    setEncrypting(true);
    let enc;
    try {
      enc = await encrypt(POOL, address, parsed.units);
    } catch (err) {
      const f = toFriendlyError(err);
      toast.error("Couldn't encrypt the amount", { description: f.detail ?? f.title });
      setEncrypting(false);
      return;
    }
    setEncrypting(false);
    const ok = await partialTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "withdraw",
      args: [enc.handle, enc.inputProof],
      label: "Withdraw",
    });
    if (ok) {
      setAmount("");
      setOpen(false);
      refetch();
      refetchStats();
    }
  }

  return (
    <section className="panel p-6">
      <p className="eyebrow">Withdraw</p>
      <p className="mt-1 text-[0.82rem] text-ink-soft">
        No-loss, always. Your full principal comes back whether or not you&rsquo;ve ever won — even while paused.
      </p>

      <button
        type="button"
        className="btn mt-5 w-full"
        onClick={withdrawAll}
        disabled={busy || !isDepositor}
      >
        {allTx.isBusy ? "Withdrawing…" : "Withdraw all principal"}
      </button>

      <button
        type="button"
        className="mt-3 text-[0.78rem] text-ink-soft underline decoration-line underline-offset-4 hover:text-royal"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "Hide partial withdrawal" : "Withdraw a specific amount instead"}
      </button>

      {open && (
        <div className="mt-4 border-t border-line-soft pt-4">
          <div className="flex items-stretch">
            <input
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="field !rounded-r-none"
              aria-invalid={!!parsed.error}
              aria-label="Amount to withdraw"
            />
            <span className="inline-flex items-center border border-l-0 border-line bg-paper-sunk px-3 text-[0.8rem] font-medium text-ink-soft">
              {TOKEN.symbol}
            </span>
          </div>
          {parsed.error && <p className="mt-2 text-[0.76rem] text-alarm">{parsed.error}</p>}
          <p className="mt-2 text-[0.74rem] text-ink-faint">
            If you ask for more than you hold, the contract quietly clamps it to your balance — it never reverts, never decrypts.
          </p>
          <button
            type="button"
            className="btn btn--ghost mt-3 w-full"
            onClick={withdrawPartial}
            disabled={busy || !parsed.units || !isDepositor}
          >
            {encrypting ? "Encrypting…" : partialTx.isBusy ? "Withdrawing…" : "Encrypt & withdraw"}
          </button>
        </div>
      )}

      {!isDepositor && (
        <p className="mt-4 text-[0.76rem] text-ink-faint">Nothing to withdraw — this wallet isn&rsquo;t in the pool.</p>
      )}
    </section>
  );
}
