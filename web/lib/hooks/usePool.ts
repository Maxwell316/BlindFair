"use client";

import { useMemo } from "react";
import { useReadContracts } from "wagmi";
import { poolContract } from "./contracts";
import { POOL_OWNER } from "../contracts/meta";

const REFETCH = 12_000;

export type PoolStats = {
  currentRound: number;
  depositorCount: number;
  yieldReserve: bigint;
  drawInterval: number;
  lastDrawTimestamp: number;
  nextDrawTimestamp: number;
  isDrawDue: boolean;
  paused: boolean;
  permissionlessDraw: boolean;
  owner: `0x${string}`;
};

export function usePoolStats() {
  const query = useReadContracts({
    contracts: [
      { ...poolContract, functionName: "currentRound" },
      { ...poolContract, functionName: "depositorCount" },
      { ...poolContract, functionName: "yieldReserve" },
      { ...poolContract, functionName: "drawInterval" },
      { ...poolContract, functionName: "lastDrawTimestamp" },
      { ...poolContract, functionName: "nextDrawTimestamp" },
      { ...poolContract, functionName: "isDrawDue" },
      { ...poolContract, functionName: "paused" },
      { ...poolContract, functionName: "permissionlessDraw" },
      { ...poolContract, functionName: "owner" },
    ],
    query: { refetchInterval: REFETCH },
  });

  const stats = useMemo<PoolStats | null>(() => {
    const d = query.data;
    if (!d || d.some((r) => r.status === "failure")) return null;
    const [
      currentRound,
      depositorCount,
      yieldReserve,
      drawInterval,
      lastDrawTimestamp,
      nextDrawTimestamp,
      isDrawDue,
      paused,
      permissionlessDraw,
      owner,
    ] = d.map((r) => r.result) as [
      bigint,
      bigint,
      bigint,
      bigint,
      bigint,
      bigint,
      boolean,
      boolean,
      boolean,
      `0x${string}`,
    ];
    return {
      currentRound: Number(currentRound),
      depositorCount: Number(depositorCount),
      yieldReserve,
      drawInterval: Number(drawInterval),
      lastDrawTimestamp: Number(lastDrawTimestamp),
      nextDrawTimestamp: Number(nextDrawTimestamp),
      isDrawDue,
      paused,
      permissionlessDraw,
      owner: owner ?? POOL_OWNER,
    };
  }, [query.data]);

  return { stats, isLoading: query.isLoading, refetch: query.refetch };
}
