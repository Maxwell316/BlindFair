"use client";

import { http } from "wagmi";
import { sepolia } from "wagmi/chains";
import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  rainbowWallet,
  walletConnectWallet,
  coinbaseWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig } from "wagmi";
import { RPC_URL, WALLETCONNECT_PROJECT_ID } from "./chain";

// WalletConnect-based wallets need a project id. When it is absent we keep only
// the wallets that work without one, so local dev never throws.
const hasWc = WALLETCONNECT_PROJECT_ID.length > 0;

const connectors = connectorsForWallets(
  [
    {
      groupName: "Wallets",
      wallets: hasWc
        ? [injectedWallet, metaMaskWallet, rainbowWallet, coinbaseWallet, walletConnectWallet]
        : [injectedWallet, metaMaskWallet, coinbaseWallet],
    },
  ],
  {
    appName: "BlindFair",
    projectId: hasWc ? WALLETCONNECT_PROJECT_ID : "blindfair-dev",
  },
);

export const wagmiConfig = createConfig({
  chains: [sepolia],
  connectors,
  transports: {
    [sepolia.id]: http(RPC_URL, { batch: true }),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
