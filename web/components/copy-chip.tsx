"use client";

import { useState } from "react";

export function CopyChip({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="mono inline-flex max-w-full items-center gap-2 text-[0.72rem] text-ink-soft hover:text-royal"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        } catch {
          /* clipboard blocked */
        }
      }}
      title="Copy"
    >
      <span className="truncate">{label ?? value}</span>
      <span className={copied ? "text-verify" : "text-ink-faint"}>{copied ? "copied" : "⧉"}</span>
    </button>
  );
}
