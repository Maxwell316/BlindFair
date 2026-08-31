"use client";

import { useMemo } from "react";
import { useAccount, useReadContract } from "wagmi";
import { poolContract, tokenContract } from "./contracts";
import { isInitializedHandle } from "../contracts/meta";

const REFETCH = 15_000;

/**
 * The connected wallet's confidential position: whether it's in the pool, and the
 * ciphertext handles for its balance / winnings / last-computed odds. The `getMy*`
 * views are `msg.sender`-scoped, so every call passes `account`.
 */
export function useMyPosition() {
  const { address } = useAccount();
  const enabled = !!address;
  const common = { query: { enabled, refetchInterval: REFETCH } } as const;

  const balance = useReadContract({
    ...poolContract,
    functionName: "getMyEncryptedBalance",
    account: address,
    ...common,
  });
  const winnings = useReadContract({
    ...poolContract,
    functionName: "getMyPendingWinnings",
    account: address,
    ...common,
  });
  const odds = useReadContract({
    ...poolContract,
    functionName: "getMyOddsHandle",
    account: address,
    ...common,
  });
  const depositor = useReadContract({
    ...poolContract,
    functionName: "isDepositor",
    args: address ? [address] : undefined,
    ...common,
  });
  const operator = useReadContract({
    ...tokenContract,
    functionName: "isOperator",
    args: address ? [address, poolContract.address] : undefined,
    ...common,
  });

  return useMemo(() => {
    const balanceHandle = balance.data as `0x${string}` | undefined;
    const winningsHandle = winnings.data as `0x${string}` | undefined;
    const oddsHandle = odds.data as `0x${string}` | undefined;
    return {
      isConnected: enabled,
      isDepositor: Boolean(depositor.data),
      isPoolOperator: Boolean(operator.data),
      balanceHandle,
      winningsHandle,
      oddsHandle,
      hasBalance: isInitializedHandle(balanceHandle),
      hasWinnings: isInitializedHandle(winningsHandle),
      hasOdds: isInitializedHandle(oddsHandle),
      isLoading: balance.isLoading || depositor.isLoading,
      refetch: () => {
        void balance.refetch();
        void winnings.refetch();
        void odds.refetch();
        void depositor.refetch();
        void operator.refetch();
      },
    };
  }, [balance, winnings, odds, depositor, operator, enabled]);
}
