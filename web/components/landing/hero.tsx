"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { Redacted, type RedactState } from "@/components/redacted";

export function Hero() {
  const reduce = useReducedMotion();
  const [state, setState] = useState<RedactState>("hidden");

  useEffect(() => {
    if (reduce) return;
    let alive = true;
    const cycle = async () => {
      while (alive) {
        await wait(1400);
        if (!alive) break;
        setState("working");
        await wait(900);
        if (!alive) break;
        setState("revealed");
        await wait(2600);
        if (!alive) break;
        setState("hidden");
      }
    };
    void cycle();
    return () => {
      alive = false;
    };
  }, [reduce]);

  return (
    <section className="mx-auto max-w-6xl px-5 pb-16 pt-14 sm:px-8 sm:pt-20">
      <div className="grid gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
        <div>
          <p className="eyebrow">Confidential no-loss prize pool · Zama FHEVM</p>
          <h1 className="mt-5 text-[2.7rem] leading-[1.02] sm:text-[3.6rem]">
            A private prize pool you can still{" "}
            <span className="italic text-royal">prove</span> is fair.
          </h1>
          <p className="mt-5 max-w-xl text-[1.02rem] leading-relaxed text-ink-soft">
            Deposit an encrypted amount. Nobody — not other players, not us, not a block explorer — can read
            your balance. Every draw is still publicly verifiable: weighted by encrypted deposits,
            attested-random, zero balances exposed.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/pool" className="btn btn--blue">
              Open the pool
            </Link>
            <Link href="/proof" className="btn btn--ghost">
              Verify a past draw
            </Link>
          </div>
        </div>

        {/* the promise, in one motion */}
        <div className="panel panel--seal p-7 sm:p-9">
          <div className="flex items-center justify-between">
            <p className="eyebrow eyebrow--plain text-[0.62rem]">Depositor #0417 · this round</p>
            <span className="mono text-[0.68rem] text-ink-faint">euint64</span>
          </div>

          <div className="mt-7 font-[family-name:var(--font-display)] text-[2.1rem] sm:text-[2.6rem]">
            <Redacted state={reduce ? "hidden" : state} hint="742,900.00" suffix="bfUSD">
              742,900.00
            </Redacted>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-px border border-line bg-line text-[0.78rem]">
            <div className="bg-paper px-4 py-3">
              <p className="eyebrow eyebrow--plain text-[0.58rem]">On-chain</p>
              <p className="mono mt-1 text-ink">0x9c1e…a4f0</p>
            </div>
            <div className="bg-paper px-4 py-3">
              <p className="eyebrow eyebrow--plain text-[0.58rem]">Anyone can read</p>
              <p className="mt-1 text-ink">the ciphertext handle</p>
            </div>
          </div>
          <p className="mt-4 text-[0.8rem] text-ink-soft">
            {reduce
              ? "Every confidential value is typeset, then sealed. Only the owner lifts the bar."
              : state === "revealed"
                ? "…and only the owner can lift the bar."
                : "Sealed by default — even to the people running the pool."}
          </p>
        </div>
      </div>
    </section>
  );
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
