"use client";

import { useCallback } from "react";
import { useFhevm } from "./FhevmProvider";

/**
 * Reveals a publicly-decryptable handle (e.g. the draw's random selection point).
 * No wallet, no signature — anyone can call this.
 */
export function usePublicDecrypt() {
  const { ensure } = useFhevm();

  return useCallback(
    async (handles: string[]): Promise<Record<string, bigint>> => {
      const instance = await ensure();
      const { clearValues } = await instance.publicDecrypt(handles);
      const out: Record<string, bigint> = {};
      for (const [handle, value] of Object.entries(clearValues)) {
        out[handle.toLowerCase()] = typeof value === "bigint" ? value : BigInt(Number(value));
      }
      return out;
    },
    [ensure],
  );
}
