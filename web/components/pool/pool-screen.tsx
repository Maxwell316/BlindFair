"use client";

import { NetworkGuard } from "@/components/network-guard";
import { FheStatus } from "@/components/fhe-status";
import { DrawPanel } from "./draw-panel";
import { BalanceCard } from "./balance-card";
import { DepositCard } from "./deposit-card";
import { WithdrawCard } from "./withdraw-card";
import { OddsCard } from "./odds-card";
import { WinningsCard } from "./winnings-card";
import { AdminPanel } from "./admin-panel";
import { DrawHistory } from "@/components/draw-history";
import { usePoolStats } from "@/lib/hooks/usePool";
import { useMyPosition } from "@/lib/hooks/useMyPosition";
import { roundLabel } from "@/lib/format";

export function PoolScreen() {
  return (
    <NetworkGuard>
      <FheStatus />
      <Header />
      <div className="mt-6 space-y-6">
        <DrawPanel />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <BalanceCard />
            <OddsCard />
            <WinningsCard />
          </div>
          <div className="space-y-6">
            <DepositCard />
            <WithdrawCard />
          </div>
        </div>
        <DrawHistory limit={6} />
        <AdminPanel />
      </div>
    </NetworkGuard>
  );
}

function Header() {
  const { stats } = usePoolStats();
  const { isDepositor } = useMyPosition();
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div>
        <p className="eyebrow">The pool</p>
        <h1 className="mt-2 text-[2rem]">
          {isDepositor ? "Your confidential position" : "Join the pool"}
        </h1>
      </div>
      <p className="mono text-[0.78rem] text-ink-faint">
        {stats ? `${roundLabel(stats.currentRound)} settled · ${stats.depositorCount} depositors` : "loading…"}
      </p>
    </div>
  );
}
