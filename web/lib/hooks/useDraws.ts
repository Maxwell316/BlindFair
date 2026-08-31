"use client";

import { useMemo } from "react";
import { useReadContracts } from "wagmi";
import { poolContract } from "./contracts";

export type DrawRecord = {
  roundId: number;
  timestamp: number;
  prizeAmount: bigint;
  depositorCount: number;
  randomnessHandle: `0x${string}`;
  totalPoolCommitment: `0x${string}`;
  depositorsSnapshot: `0x${string}`;
  winnerHandle: `0x${string}`;
  selectionProofHash: `0x${string}`;
  verified: boolean;
};

export type VerifiedDraw = DrawRecord & {
  isValid: boolean;
  details: string;
};

type RawRecord = {
  roundId: bigint;
  timestamp: bigint;
  prizeAmount: bigint;
  depositorCount: bigint;
  randomnessHandle: `0x${string}`;
  totalPoolCommitment: `0x${string}`;
  depositorsSnapshot: `0x${string}`;
  winnerHandle: `0x${string}`;
  selectionProofHash: `0x${string}`;
  verified: boolean;
};

export function useDraws(currentRound: number | undefined) {
  const rounds = useMemo(
    () =>
      currentRound && currentRound > 0
        ? Array.from({ length: currentRound }, (_, i) => currentRound - i) // newest first
        : [],
    [currentRound],
  );

  const query = useReadContracts({
    contracts: rounds.flatMap((round) => [
      { ...poolContract, functionName: "getDrawRecord", args: [BigInt(round)] } as const,
      { ...poolContract, functionName: "verifyDrawFairness", args: [BigInt(round)] } as const,
    ]),
    query: { enabled: rounds.length > 0, refetchInterval: 20_000 },
  });

  const draws = useMemo<VerifiedDraw[]>(() => {
    if (!query.data) return [];
    const out: VerifiedDraw[] = [];
    for (let i = 0; i < rounds.length; i++) {
      const recRes = query.data[i * 2];
      const verRes = query.data[i * 2 + 1];
      if (recRes?.status !== "success") continue;
      const r = recRes.result as unknown as RawRecord;
      const [isValid, details] =
        verRes?.status === "success"
          ? (verRes.result as unknown as readonly [boolean, string])
          : [false, "verification unavailable"];
      out.push({
        roundId: Number(r.roundId),
        timestamp: Number(r.timestamp),
        prizeAmount: r.prizeAmount,
        depositorCount: Number(r.depositorCount),
        randomnessHandle: r.randomnessHandle,
        totalPoolCommitment: r.totalPoolCommitment,
        depositorsSnapshot: r.depositorsSnapshot,
        winnerHandle: r.winnerHandle,
        selectionProofHash: r.selectionProofHash,
        verified: r.verified,
        isValid,
        details,
      });
    }
    return out;
  }, [query.data, rounds]);

  const totalAwarded = useMemo(
    () => draws.reduce((sum, d) => sum + d.prizeAmount, 0n),
    [draws],
  );

  return {
    draws,
    totalAwarded,
    isLoading: query.isLoading && rounds.length > 0,
    refetch: query.refetch,
  };
}
