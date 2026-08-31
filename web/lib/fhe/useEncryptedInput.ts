"use client";

import { useCallback } from "react";
import { toHex } from "viem";
import { useFhevm } from "./FhevmProvider";

export type EncryptedInput = {
  handle: `0x${string}`;
  inputProof: `0x${string}`;
};

/**
 * Encrypts a single euint64 amount client-side, bound to `contractAddress` and the
 * caller. The plaintext never leaves the browser — only the ciphertext handle and its
 * zero-knowledge input proof are returned for submission.
 */
export function useEncryptedInput() {
  const { ensure } = useFhevm();

  return useCallback(
    async (
      contractAddress: `0x${string}`,
      userAddress: `0x${string}`,
      amountUnits: bigint,
    ): Promise<EncryptedInput> => {
      const instance = await ensure();
      const buffer = instance.createEncryptedInput(contractAddress, userAddress);
      buffer.add64(amountUnits);
      const { handles, inputProof } = await buffer.encrypt();
      return {
        handle: toHex(handles[0]),
        inputProof: toHex(inputProof),
      };
    },
    [ensure],
  );
}
