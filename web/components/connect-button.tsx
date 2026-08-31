"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { shortAddress } from "@/lib/format";

/**
 * Wallet control rendered in the house style — no rounded pill, no gradient.
 * Wrong network reads as an alarm, not a shrug.
 */
export function WalletButton() {
  return (
    <ConnectButton.Custom>
      {({ account, chain, openAccountModal, openChainModal, openConnectModal, mounted }) => {
        const ready = mounted;
        const connected = ready && account && chain;

        if (!ready) {
          return <div className="h-[38px] w-[132px] animate-pulse bg-line-soft" aria-hidden />;
        }

        if (!connected) {
          return (
            <button type="button" onClick={openConnectModal} className="btn btn--blue btn--sm">
              Connect wallet
            </button>
          );
        }

        if (chain.unsupported) {
          return (
            <button type="button" onClick={openChainModal} className="btn btn--sm !border-alarm !bg-alarm !text-white">
              Wrong network — switch
            </button>
          );
        }

        return (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openChainModal}
              className="btn btn--ghost btn--sm hidden sm:inline-flex"
              title="Sepolia testnet"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-verify" aria-hidden />
              Sepolia
            </button>
            <button type="button" onClick={openAccountModal} className="btn btn--ghost btn--sm mono">
              {shortAddress(account.address)}
            </button>
          </div>
        );
      }}
    </ConnectButton.Custom>
  );
}
