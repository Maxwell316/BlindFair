"use client";

import { useCallback, useState } from "react";
import { usePublicClient, useWriteContract } from "wagmi";
import type { Abi } from "viem";
import { toast } from "sonner";
import { toFriendlyError } from "../errors";
import { txUrl } from "../contracts/meta";

type TxState = "idle" | "signing" | "pending" | "success" | "error";

type RunArgs = {
  address: `0x${string}`;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
  /** verb shown in toasts, e.g. "Deposit" -> "Depositing…" / "Deposit confirmed" */
  label: string;
};

export function useTx() {
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [state, setState] = useState<TxState>("idle");
  const [hash, setHash] = useState<`0x${string}` | null>(null);

  const run = useCallback(
    async ({ address, abi, functionName, args = [], label }: RunArgs): Promise<`0x${string}` | null> => {
      setState("signing");
      setHash(null);
      const toastId = toast.loading(`Confirm ${label.toLowerCase()} in your wallet`);
      try {
        const txHash = await writeContractAsync({ address, abi, functionName, args } as never);
        setHash(txHash);
        setState("pending");
        toast.loading(`${label} submitted — waiting for confirmation`, {
          id: toastId,
          action: { label: "View", onClick: () => window.open(txUrl(txHash), "_blank") },
        });
        const receipt = await publicClient!.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status === "reverted") throw new Error("reverted");
        setState("success");
        toast.success(`${label} confirmed`, {
          id: toastId,
          action: { label: "Receipt", onClick: () => window.open(txUrl(txHash), "_blank") },
        });
        return txHash;
      } catch (err) {
        setState("error");
        const friendly = toFriendlyError(err);
        if (friendly.rejected) {
          toast.dismiss(toastId);
          toast(friendly.title, { description: friendly.detail });
        } else {
          toast.error(friendly.title, { id: toastId, description: friendly.detail });
        }
        return null;
      }
    },
    [publicClient, writeContractAsync],
  );

  return {
    run,
    state,
    hash,
    isBusy: state === "signing" || state === "pending",
    reset: () => setState("idle"),
  };
}
