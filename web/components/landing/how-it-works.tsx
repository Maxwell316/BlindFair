const STEPS = [
  {
    k: "Deposit",
    t: "You send an encrypted amount",
    d: "The number is encrypted in your browser before it touches the chain. What lands on-chain is a ciphertext handle — useless to anyone reading it.",
  },
  {
    k: "Hold",
    t: "Balances stay encrypted end to end",
    d: "Additions, subtractions and comparisons all run on the ciphertext via Zama's FHEVM. The contract never sees a plaintext balance — it can't.",
  },
  {
    k: "Draw",
    t: "One winner, picked over ciphertext",
    d: "Every interval, the coprocessor emits a random point. The contract walks the encrypted cumulative deposit weights to find whose slice it lands in — without decrypting a single one.",
  },
  {
    k: "Prove",
    t: "Anyone verifies the draw was fair",
    d: "The Proof panel re-derives the selection-proof hash in your browser and re-runs the on-chain check. Weighted-by-deposit, attested-random, zero balances exposed.",
  },
  {
    k: "Withdraw",
    t: "Your principal is always yours",
    d: "No-loss, not a slogan: withdraw your full deposit at any time — even while the pool is paused. Winning or not changes nothing.",
  },
];

export function HowItWorks() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
      <div className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <p className="eyebrow">How BlindFair works</p>
          <h2 className="mt-4 text-[2rem]">
            Five steps. The middle three happen entirely on encrypted numbers.
          </h2>
          <p className="mt-4 text-[0.9rem] leading-relaxed text-ink-soft">
            Fully homomorphic encryption lets a contract compute on data it can&rsquo;t read. BlindFair uses
            it so the pool can run a fair, weighted lottery without ever holding a balance in the clear.
          </p>
        </div>

        <ol className="border-t border-line">
          {STEPS.map((s, i) => (
            <li key={s.k} className="grid grid-cols-[3rem_1fr] gap-4 border-b border-line py-6">
              <span className="mono text-[0.8rem] text-royal">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <div className="flex items-baseline gap-3">
                  <span className="eyebrow eyebrow--plain text-[0.6rem]">{s.k}</span>
                  <h3 className="font-[family-name:var(--font-display)] text-[1.15rem] text-ink">{s.t}</h3>
                </div>
                <p className="mt-2 max-w-xl text-[0.88rem] leading-relaxed text-ink-soft">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
