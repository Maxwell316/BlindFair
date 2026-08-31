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
import { FaucetButton } from "./faucet-button";

const POOL = CONTRACTS.blindFairPool.address;
const OPERATOR_WINDOW = 365 * 24 * 60 * 60;

export function DepositCard() {
  const { address } = useAccount();
  const { isPoolOperator, refetch } = useMyPosition();
  const { stats, refetch: refetchStats } = usePoolStats();
  const encrypt = useEncryptedInput();
  const approveTx = useTx();
  const depositTx = useTx();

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

  const paused = stats?.paused ?? false;
  const busy = approveTx.isBusy || depositTx.isBusy || encrypting;

  async function approve() {
    const until = BigInt(Math.floor(Date.now() / 1000) + OPERATOR_WINDOW);
    const ok = await approveTx.run({
      ...CONTRACTS.confidentialToken,
      functionName: "setOperator",
      args: [POOL, until],
      label: "Approve BlindFair",
    });
    if (ok) refetch();
  }

  async function deposit() {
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
    const ok = await depositTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "deposit",
      args: [enc.handle, enc.inputProof],
      label: "Deposit",
    });
    if (ok) {
      setAmount("");
      refetch();
      refetchStats();
    }
  }

  return (
    <section className="panel p-6">
      <p className="eyebrow">Deposit</p>
      <p className="mt-1 text-[0.82rem] text-ink-soft">
        Your amount is encrypted in the browser before it&rsquo;s sent. Principal is always withdrawable.
      </p>

      <div className="mt-5">
        <label htmlFor="deposit-amount" className="sr-only">
          Amount to deposit
        </label>
        <div className="flex items-stretch">
          <input
            id="deposit-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="field !rounded-r-none"
            aria-invalid={!!parsed.error}
          />
          <span className="inline-flex items-center border border-l-0 border-line bg-paper-sunk px-3 text-[0.8rem] font-medium text-ink-soft">
            {TOKEN.symbol}
          </span>
        </div>
        {parsed.error && <p className="mt-2 text-[0.76rem] text-alarm">{parsed.error}</p>}
      </div>

      {paused && (
        <p className="mt-4 border-l-2 border-alarm bg-paper-sunk px-3 py-2 text-[0.78rem] text-ink-soft">
          The pool is paused — new deposits are on hold. Withdrawals still work.
        </p>
      )}

      <div className="mt-5 space-y-3">
        {!isPoolOperator ? (
          <>
            <StepRow n={1} label="Approve BlindFair to move your bfUSD" done={false} />
            <button
              type="button"
              className="btn btn--blue w-full"
              onClick={approve}
              disabled={busy || !address}
            >
              {approveTx.isBusy ? "Approving…" : "Approve"}
            </button>
            <StepRow n={2} label="Encrypt & deposit" done={false} muted />
          </>
        ) : (
          <>
            <StepRow n={1} label="BlindFair approved" done />
            <button
              type="button"
              className="btn btn--blue w-full"
              onClick={deposit}
              disabled={busy || paused || !parsed.units || !address}
            >
              {encrypting
                ? "Encrypting amount…"
                : depositTx.isBusy
                  ? "Depositing…"
                  : "Encrypt & deposit"}
            </button>
          </>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-line-soft pt-4">
        <span className="text-[0.76rem] text-ink-faint">Need test tokens?</span>
        <FaucetButton />
      </div>
    </section>
  );
}

function StepRow({
  n,
  label,
  done,
  muted,
}: {
  n: number;
  label: string;
  done: boolean;
  muted?: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 text-[0.82rem] ${muted ? "text-ink-faint" : "text-ink-soft"}`}>
      <span
        className={`mono flex h-5 w-5 items-center justify-center border text-[0.7rem] ${
          done ? "border-verify bg-verify text-white" : "border-line text-ink-faint"
        }`}
      >
        {done ? "✓" : n}
      </span>
      {label}
    </div>
  );
}
