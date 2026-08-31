"use client";

import { useAccount, useSwitchChain } from "wagmi";
import { CHAIN_ID } from "@/lib/chain";
import { WalletButton } from "./connect-button";

/**
 * Gate for wallet-dependent screens. Renders a full connect / switch-network prompt
 * when the wallet isn't ready, otherwise the children.
 */
export function NetworkGuard({ children }: { children: React.ReactNode }) {
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  if (!isConnected) {
    return (
      <Prompt
        title="Connect a wallet to open the pool"
        body="Deposits, odds and claims all need a signer. Verifying past draws never does — that's the Proof panel."
      >
        <WalletButton />
      </Prompt>
    );
  }

  if (chainId !== CHAIN_ID) {
    return (
      <Prompt
        title="You're on the wrong network"
        body="BlindFair lives on Sepolia. Switch and you're back in."
      >
        <button
          type="button"
          className="btn btn--blue"
          onClick={() => switchChain({ chainId: CHAIN_ID })}
          disabled={isPending}
        >
          {isPending ? "Switching…" : "Switch to Sepolia"}
        </button>
      </Prompt>
    );
  }

  return <>{children}</>;
}

function Prompt({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[58vh] items-center justify-center">
      <div className="panel w-full max-w-lg p-8 text-center">
        <p className="eyebrow eyebrow--plain justify-center">Blind Fair</p>
        <h2 className="mt-3 text-2xl">{title}</h2>
        <p className="mx-auto mt-2 max-w-sm text-[0.86rem] text-ink-soft">{body}</p>
        <div className="mt-6 flex justify-center">{children}</div>
      </div>
    </div>
  );
}
