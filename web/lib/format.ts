import { formatUnits, parseUnits } from "viem";
import { TOKEN } from "./contracts/meta";

/** Parse a user-typed token amount ("125.5") into base units, or throw. */
export function toUnits(input: string): bigint {
  const clean = input.trim().replace(/,/g, "");
  if (!clean || !/^\d*\.?\d*$/.test(clean)) throw new Error("Enter a number");
  const value = parseUnits(clean, TOKEN.decimals);
  if (value <= 0n) throw new Error("Amount must be greater than zero");
  // euint64 ceiling.
  if (value > 2n ** 63n) throw new Error("Amount is too large");
  return value;
}

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const nfPrecise = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });

/** Format base units as a display string, e.g. 1234500000n -> "1,234.5". */
export function fromUnits(value: bigint | number, precise = false): string {
  const asNum = Number(formatUnits(BigInt(value), TOKEN.decimals));
  return (precise ? nfPrecise : nf).format(asNum);
}

export function formatToken(value: bigint | number, precise = false): string {
  return `${fromUnits(value, precise)} ${TOKEN.symbol}`;
}

export function shortAddress(addr?: string, size = 4): string {
  if (!addr) return "";
  return `${addr.slice(0, 2 + size)} … ${addr.slice(-size)}`;
}

export function shortHash(hash?: string, head = 10, tail = 8): string {
  if (!hash) return "";
  if (hash.length <= head + tail) return hash;
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

/** Relative time like "in 42 min" / "6 min ago". */
export function relativeTime(target: number, now = Date.now()): string {
  const diff = target * 1000 - now;
  const abs = Math.abs(diff);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60_000, "second"],
    [3_600_000, "minute"],
    [86_400_000, "hour"],
    [Infinity, "day"],
  ];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const divisors: Record<string, number> = {
    second: 1000,
    minute: 60_000,
    hour: 3_600_000,
    day: 86_400_000,
  };
  for (const [limit, unit] of units) {
    if (abs < limit) return rtf.format(Math.round(diff / divisors[unit]), unit);
  }
  return rtf.format(Math.round(diff / divisors.day), "day");
}

export function formatClock(totalSeconds: number): { d: number; h: number; m: number; s: number } {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  return {
    d: Math.floor(clamped / 86400),
    h: Math.floor((clamped % 86400) / 3600),
    m: Math.floor((clamped % 3600) / 60),
    s: clamped % 60,
  };
}

export function formatDateTime(unixSeconds: number | bigint): string {
  return new Date(Number(unixSeconds) * 1000).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export const pad2 = (n: number) => n.toString().padStart(2, "0");
export const roundLabel = (n: number | bigint) => `Round ${Number(n).toString().padStart(3, "0")}`;
