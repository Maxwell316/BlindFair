import { formatClock, pad2 } from "@/lib/format";

export function CountdownClock({
  secondsLeft,
  size = "md",
}: {
  secondsLeft: number | undefined;
  size?: "sm" | "md" | "lg";
}) {
  if (secondsLeft === undefined) {
    return <span className="mono text-ink-faint">—:—:—</span>;
  }
  const { d, h, m, s } = formatClock(secondsLeft);
  const parts: [string, number][] = d > 0 ? [["d", d], ["h", h], ["m", m]] : [["h", h], ["m", m], ["s", s]];
  const cls =
    size === "lg"
      ? "text-[2.4rem] sm:text-[3.2rem]"
      : size === "sm"
        ? "text-lg"
        : "text-[1.7rem]";

  return (
    <span className={`mono inline-flex items-baseline gap-2 leading-none ${cls}`}>
      {parts.map(([label, val], i) => (
        <span key={label} className="inline-flex items-baseline">
          {i > 0 && <span className="mr-2 text-ink-faint">:</span>}
          <span className="tabular-nums text-ink">{pad2(val)}</span>
          <span className="ml-0.5 text-[0.4em] font-medium uppercase tracking-widest text-ink-faint">
            {label}
          </span>
        </span>
      ))}
    </span>
  );
}
