"use client";

import { useState } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RainbowKitProvider, lightTheme } from "@rainbow-me/rainbowkit";
import { Toaster } from "sonner";
import { wagmiConfig } from "@/lib/wagmi";
import { FhevmProvider } from "@/lib/fhe/FhevmProvider";

const rkTheme = lightTheme({
  accentColor: "#1d3fdd",
  accentColorForeground: "#ffffff",
  borderRadius: "small",
  fontStack: "system",
  overlayBlur: "small",
});

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 8_000, retry: 2, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={rkTheme} initialChain={11155111} appInfo={{ appName: "BlindFair" }}>
          <FhevmProvider>{children}</FhevmProvider>
          <Toaster
            position="top-right"
            gap={10}
            toastOptions={{
              classNames: {
                toast:
                  "!rounded-[2px] !border !border-[var(--color-line)] !bg-[var(--color-paper)] !font-[family-name:var(--font-hanken)] !text-[var(--color-ink)] !shadow-[0_8px_30px_rgba(11,16,32,0.10)]",
                title: "!text-[0.86rem] !font-semibold",
                description: "!text-[0.8rem] !text-[var(--color-ink-soft)]",
                actionButton: "!bg-[var(--color-royal)] !text-white !rounded-[2px]",
              },
            }}
          />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
