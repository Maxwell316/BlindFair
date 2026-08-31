import type { Metadata } from "next";
import { FheStatus } from "@/components/fhe-status";
import { ProofPanel } from "@/components/proof/proof-panel";

export const metadata: Metadata = {
  title: "Proof panel",
  description:
    "Verify any BlindFair draw was fair — weighted by encrypted deposits, attested-random, zero balances exposed. No wallet, no decryption.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ProofPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const roundParam = Array.isArray(params.round) ? params.round[0] : params.round;
  const initialRound = roundParam ? Number(roundParam) : undefined;

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <div className="mb-6">
        <p className="eyebrow">Public verification</p>
        <h1 className="mt-2 text-[2.4rem] leading-tight">
          Don&rsquo;t trust the draw. <span className="italic text-royal">Check it.</span>
        </h1>
        <p className="mt-3 max-w-xl text-[0.92rem] leading-relaxed text-ink-soft">
          Pick any round. The panel reveals the coprocessor&rsquo;s random point, recomputes the
          selection-proof hash in your browser, and re-runs the on-chain fairness check. You never need a
          wallet, and no balance is ever exposed.
        </p>
      </div>
      <FheStatus />
      <ProofPanel initialRound={Number.isFinite(initialRound) ? initialRound : undefined} />
    </div>
  );
}
