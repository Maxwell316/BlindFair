import Link from "next/link";
import { Hero } from "@/components/landing/hero";
import { LiveStats } from "@/components/landing/live-stats";
import { HowItWorks } from "@/components/landing/how-it-works";

export default function HomePage() {
  return (
    <>
      <Hero />
      <LiveStats />

      {/* proof teaser */}
      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <div className="panel panel--seal grid gap-10 p-8 sm:p-10 lg:grid-cols-[1fr_1fr] lg:items-start lg:gap-14">
          <div>
            <p className="eyebrow">The signature feature</p>
            <h2 className="mt-4 text-[2rem]">
              Remove the Proof panel and this is just another confidential lottery.
            </h2>
            <p className="mt-4 max-w-lg text-[0.9rem] leading-relaxed text-ink-soft">
              Confidential gambling has one adoption blocker: if you can&rsquo;t see the numbers, why trust the
              draw? BlindFair answers it in public. Any visitor — no wallet, no decryption — can confirm a
              past draw was weighted by real encrypted deposits and truly random.
            </p>
            <Link href="/proof" className="btn btn--blue mt-6">
              Open the Proof panel
            </Link>
          </div>

          <div>
            <p className="eyebrow eyebrow--plain text-[0.6rem]">What every visitor runs</p>
            <ol className="mt-3 space-y-px border border-line bg-line">
              {[
                "Read the public draw record",
                "Reveal the coprocessor's random point",
                "Recompute the selection-proof hash in your browser",
                "Re-run verifyDrawFairness() on-chain",
              ].map((t, i) => (
                <li key={t} className="flex items-center gap-3 bg-paper px-4 py-3.5">
                  <span className="mono text-[0.72rem] text-royal">{String(i + 1).padStart(2, "0")}</span>
                  <span className="text-[0.85rem] text-ink">{t}</span>
                  {i === 3 && <span className="stamp ml-auto">verified fair</span>}
                </li>
              ))}
            </ol>
            <p className="mt-3 text-[0.76rem] text-ink-faint">
              Steps 1&ndash;3 need nothing but this page. Step 4 is a free read-only call.
            </p>
          </div>
        </div>
      </section>

      <HowItWorks />

      {/* leakage honesty */}
      <section className="border-t border-line bg-paper-sunk/50">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 sm:grid-cols-2 sm:px-8">
          <div>
            <p className="eyebrow eyebrow--plain">Stays public</p>
            <ul className="mt-3 space-y-2 text-[0.88rem] text-ink-soft">
              <li>— How many wallets are in the pool</li>
              <li>— When each draw runs, and the prize size</li>
              <li>— The random selection point, after the fact</li>
            </ul>
          </div>
          <div>
            <p className="eyebrow eyebrow--plain">Never public</p>
            <ul className="mt-3 space-y-2 text-[0.88rem] text-ink">
              <li>— Any individual deposit or balance</li>
              <li>— Any winning amount</li>
              <li>— Who won, until that winner chooses to claim</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20 text-center sm:px-8">
        <h2 className="mx-auto max-w-2xl text-[2.2rem]">
          Join the pool with a balance nobody can see.
        </h2>
        <div className="mt-7 flex justify-center gap-3">
          <Link href="/pool" className="btn btn--blue">
            Open the pool
          </Link>
          <Link href="/proof" className="btn btn--ghost">
            Verify a draw first
          </Link>
        </div>
      </section>
    </>
  );
}
