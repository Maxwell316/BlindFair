import type { Metadata } from "next";
import { PoolScreen } from "@/components/pool/pool-screen";

export const metadata: Metadata = {
  title: "The pool",
  description:
    "Deposit, check your encrypted odds, claim winnings and withdraw — all on encrypted balances.",
};

export default function PoolPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <PoolScreen />
    </div>
  );
}
