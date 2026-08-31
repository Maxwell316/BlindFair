export type RedactState = "hidden" | "working" | "revealed";

type RedactedProps = {
  state: RedactState;
  /** Plausible filler shown (blurred) under the bar so it has real width. */
  hint?: string;
  /** Revealed text — shown only once `state === "revealed"`. */
  children?: React.ReactNode;
  suffix?: string;
  className?: string;
};

/**
 * The house signature: a confidential value is always *typeset*, then painted over
 * with a royal-blue security bar. Revealing wipes the bar away left-to-right.
 */
export function Redacted({ state, hint = "000,000.00", children, suffix, className = "" }: RedactedProps) {
  const shown = state === "revealed" ? children : hint;
  return (
    <span
      className={`redact text-[1.05em] ${className}`}
      data-state={state}
      role="text"
      aria-label={
        state === "revealed"
          ? undefined
          : state === "working"
            ? "Decrypting"
            : "Encrypted value — hidden"
      }
    >
      <span className="redact__value">{shown}</span>
      {suffix && state === "revealed" && (
        <span className="ml-1 text-[0.72em] font-medium tracking-wide text-ink-soft">{suffix}</span>
      )}
      {state !== "revealed" && <span className="redact__bar" aria-hidden />}
    </span>
  );
}
