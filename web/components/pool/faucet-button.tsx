"use client";

import { useAccount } from "wagmi";
import { parseUnits } from "viem";
import { CONTRACTS } from "@/lib/contracts";
import { TOKEN } from "@/lib/contracts/meta";
import { useTx } from "@/lib/hooks/useTx";
import { useMyPosition } from "@/lib/hooks/useMyPosition";

const MINT_AMOUNT = 10_000;

export function FaucetButton({ variant = "ghost" }: { variant?: "ghost" | "blue" }) {
  const { address } = useAccount();
  const tx = useTx();
  const { refetch } = useMyPosition();

  async function mint() {
    if (!address) return;
    const ok = await tx.run({
      ...CONTRACTS.confidentialToken,
      functionName: "mint",
      args: [address, parseUnits(String(MINT_AMOUNT), TOKEN.decimals)],
      label: `Mint ${MINT_AMOUNT.toLocaleString()} ${TOKEN.symbol}`,
    });
    if (ok) refetch();
  }

  return (
    <button
      type="button"
      className={`btn btn--sm ${variant === "blue" ? "btn--blue" : "btn--ghost"}`}
      onClick={mint}
      disabled={!address || tx.isBusy}
    >
      {tx.isBusy ? "Minting…" : `Get ${MINT_AMOUNT.toLocaleString()} test ${TOKEN.symbol}`}
    </button>
  );
}
