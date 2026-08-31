import Link from "next/link";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`group inline-flex items-baseline gap-[0.1rem] ${className}`}
      aria-label="BlindFair — home"
    >
      <span className="font-[family-name:var(--font-display)] text-[1.32rem] leading-none tracking-[-0.02em] text-ink">
        Blind
      </span>
      <span className="relative font-[family-name:var(--font-display)] text-[1.32rem] leading-none tracking-[-0.02em] text-royal">
        Fair
        <span
          aria-hidden
          className="absolute -bottom-[3px] left-0 h-[2px] w-full origin-left scale-x-100 bg-royal transition-transform duration-300 group-hover:scale-x-0"
        />
      </span>
    </Link>
  );
}
