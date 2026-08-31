"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { getFhevm, type FhevmInstance } from "./relayer";

type Status = "idle" | "loading" | "ready" | "error";

type FhevmContextValue = {
  status: Status;
  error: string | null;
  /** Resolve the shared instance, kicking off the (one-time) wasm load if needed. */
  ensure: () => Promise<FhevmInstance>;
  instance: FhevmInstance | null;
};

const FhevmContext = createContext<FhevmContextValue | null>(null);

export function FhevmProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const instanceRef = useRef<FhevmInstance | null>(null);

  const ensure = useCallback(async () => {
    if (instanceRef.current) return instanceRef.current;
    setStatus("loading");
    setError(null);
    try {
      const instance = await getFhevm();
      instanceRef.current = instance;
      setStatus("ready");
      return instance;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Encryption engine failed to start";
      setError(message);
      setStatus("error");
      throw err;
    }
  }, []);

  const value = useMemo<FhevmContextValue>(
    () => ({ status, error, ensure, instance: instanceRef.current }),
    [status, error, ensure],
  );

  return <FhevmContext.Provider value={value}>{children}</FhevmContext.Provider>;
}

export function useFhevm() {
  const ctx = useContext(FhevmContext);
  if (!ctx) throw new Error("useFhevm must be used inside <FhevmProvider>");
  return ctx;
}
