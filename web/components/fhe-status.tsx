"use client";

import { useEffect } from "react";
import { useFhevm } from "@/lib/fhe/FhevmProvider";

/**
 * Warms up the FHEVM instance when a wallet-facing screen mounts and surfaces a thin
 * status line while the (one-time) wasm download runs or if it fails.
 */
export function FheStatus() {
  const { status, error, ensure } = useFhevm();

  useEffect(() => {
    if (status === "idle") void ensure().catch(() => {});
  }, [status, ensure]);

  if (status === "ready" || status === "idle") return null;

  return (
    <div
      className={`mb-6 flex items-center gap-3 border px-4 py-2.5 text-[0.8rem] ${
        status === "error" ? "border-alarm text-alarm" : "border-line text-ink-soft"
      }`}
      role="status"
    >
      {status === "loading" && (
        <span className="h-2 w-2 shrink-0 animate-pulse bg-royal" aria-hidden />
      )}
      {status === "loading"
        ? "Starting the encryption engine (one-time ~5 MB download)…"
        : `Encryption engine failed to start — ${error ?? "unknown error"}.`}
      {status === "error" && (
        <button
          type="button"
          className="ml-auto underline hover:no-underline"
          onClick={() => void ensure().catch(() => {})}
        >
          Retry
        </button>
      )}
    </div>
  );
}
