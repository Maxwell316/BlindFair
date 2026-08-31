"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { toFriendlyError } from "../errors";
import { useUserDecrypt } from "./useUserDecrypt";
import type { RedactState } from "@/components/redacted";

/**
 * Wraps a single ciphertext handle: exposes a `reveal()` that runs the EIP-712
 * user-decryption and a `hide()` that puts the bar back. The revealed number never
 * leaves component state — no logging, no persistence.
 */
export function useDecryptableValue(
  handle: string | undefined,
  contractAddress: `0x${string}`,
) {
  const decrypt = useUserDecrypt(contractAddress);
  const [state, setState] = useState<RedactState>("hidden");
  const [value, setValue] = useState<bigint | null>(null);
  const handleRef = useRef(handle);

  useEffect(() => {
    if (handleRef.current !== handle) {
      handleRef.current = handle;
      setState("hidden");
      setValue(null);
    }
  }, [handle]);

  const reveal = useCallback(async () => {
    if (!handle) return;
    setState("working");
    try {
      const result = await decrypt([handle]);
      const decrypted = result[handle.toLowerCase()];
      setValue(decrypted ?? 0n);
      setState("revealed");
    } catch (err) {
      setState("hidden");
      const friendly = toFriendlyError(err);
      if (!friendly.rejected) toast.error(friendly.title, { description: friendly.detail });
    }
  }, [decrypt, handle]);

  const hide = useCallback(() => setState("hidden"), []);

  return { state, value, reveal, hide, isWorking: state === "working" };
}
