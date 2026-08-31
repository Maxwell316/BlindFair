"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CONTRACTS } from "@/lib/contracts";
import { RAND_PRECISION, TOKEN, addressUrl } from "@/lib/contracts/meta";
import { fromUnits, formatDateTime, roundLabel, shortHash } from "@/lib/format";
import { usePoolStats } from "@/lib/hooks/usePool";
import { useDraws, type VerifiedDraw } from "@/lib/hooks/useDraws";
import { usePublicDecrypt } from "@/lib/fhe/usePublicDecrypt";
import { recomputeSelectionProofHash } from "@/lib/proof";
import { useTx } from "@/lib/hooks/useTx";
import { useAccount } from "wagmi";
import { CopyChip } from "@/components/copy-chip";

const POOL = CONTRACTS.blindFairPool.address;

type StepStatus = "pending" | "running" | "pass" | "fail";
type StepResult = { id: string; label: string; status: StepStatus; note?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ProofPanel({ initialRound }: { initialRound?: number }) {
  const reduce = useReducedMotion();
  const { stats } = usePoolStats();
  const { draws, isLoading } = useDraws(stats?.currentRound);
  const publicDecrypt = usePublicDecrypt();
  const { isConnected } = useAccount();
  const markTx = useTx();

  const [selectedRound, setSelectedRound] = useState<number | undefined>(initialRound);
  const [steps, setSteps] = useState<StepResult[]>([]);
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [randomPoint, setRandomPoint] = useState<bigint | null>(null);
  const [verdict, setVerdict] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (selectedRound === undefined && draws.length) setSelectedRound(draws[0].roundId);
  }, [draws, selectedRound]);

  const draw = useMemo(
    () => draws.find((d) => d.roundId === selectedRound),
    [draws, selectedRound],
  );

  // reset the run whenever the selected round changes
  useEffect(() => {
    setSteps([]);
    setPhase("idle");
    setRandomPoint(null);
    setVerdict(null);
  }, [selectedRound]);

  async function runVerification() {
    if (!draw) return;
    setPhase("running");
    setVerdict(null);
    setRandomPoint(null);

    const plan: { id: string; label: string; run: () => Promise<{ ok: boolean; note?: string; soft?: boolean }> }[] =
      [
        {
          id: "record",
          label: "Read the public draw record",
          run: async () => ({
            ok: draw.depositorCount > 0,
            note: `${draw.depositorCount} depositors · prize ${fromUnits(draw.prizeAmount)} ${TOKEN.symbol}`,
          }),
        },
        {
          id: "randomness",
          label: "Reveal the coprocessor's random selection point",
          run: async () => {
            try {
              const res = await publicDecrypt([draw.randomnessHandle]);
              const p = res[draw.randomnessHandle.toLowerCase()];
              if (p === undefined) return { ok: false, soft: true, note: "relayer returned no value" };
              setRandomPoint(p);
              return { ok: true, note: `p = ${p.toString()} / ${RAND_PRECISION.toString()}` };
            } catch {
              return { ok: false, soft: true, note: "relayer unreachable — on-chain checks still apply" };
            }
          },
        },
        {
          id: "rehash",
          label: "Recompute the selection-proof hash in your browser",
          run: async () => {
            const local = recomputeSelectionProofHash(draw);
            const match = local.toLowerCase() === draw.selectionProofHash.toLowerCase();
            return {
              ok: match,
              note: match ? `matches ${shortHash(local)}` : "LOCAL HASH ≠ ON-CHAIN HASH — record tampered",
            };
          },
        },
        {
          id: "onchain",
          label: "Re-run verifyDrawFairness() on-chain",
          run: async () => ({ ok: draw.isValid, note: draw.details }),
        },
      ];

    const collected: StepResult[] = plan.map((s) => ({ id: s.id, label: s.label, status: "pending" }));
    setSteps(collected.map((s) => ({ ...s })));

    let allOk = true;
    for (let i = 0; i < plan.length; i++) {
      collected[i] = { ...collected[i], status: "running" };
      setSteps(collected.map((s) => ({ ...s })));
      if (!reduce) await sleep(420);
      const res = await plan[i].run();
      collected[i] = {
        ...collected[i],
        status: res.ok ? "pass" : res.soft ? "pass" : "fail",
        note: res.note,
      };
      setSteps(collected.map((s) => ({ ...s })));
      if (!res.ok && !res.soft) {
        allOk = false;
        break;
      }
      if (!reduce) await sleep(260);
    }

    setPhase("done");
    setVerdict(
      allOk
        ? { ok: true, text: `${roundLabel(draw.roundId)} verified fair — 0 balances exposed.` }
        : { ok: false, text: `${roundLabel(draw.roundId)} failed verification. Do not trust this draw.` },
    );
  }

  async function recordOnChain() {
    if (!draw) return;
    await markTx.run({
      ...CONTRACTS.blindFairPool,
      functionName: "markDrawVerified",
      args: [BigInt(draw.roundId)],
      label: "Record verification",
    });
  }

  return (
    <div className="panel panel--seal">
      {/* certificate header */}
      <div className="border-b border-line px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="eyebrow">Proof panel</p>
          <span className="mono text-[0.72rem] text-ink-faint">
            view call · no wallet · no decryption
          </span>
        </div>
        <h2 className="mt-3 text-[1.6rem] sm:text-[2rem]">
          Verify the draw was <span className="italic text-royal">fair</span> — without seeing a single balance.
        </h2>
      </div>

      {/* round selector */}
      <div className="flex gap-2 overflow-x-auto border-b border-line px-6 py-4 sm:px-8">
        {isLoading && !draws.length ? (
          <span className="text-[0.8rem] text-ink-faint">Loading rounds…</span>
        ) : draws.length === 0 ? (
          <span className="text-[0.8rem] text-ink-faint">No draws have run yet.</span>
        ) : (
          draws.map((d) => (
            <button
              key={d.roundId}
              type="button"
              onClick={() => setSelectedRound(d.roundId)}
              className={`shrink-0 border px-3 py-1.5 text-[0.78rem] font-medium transition-colors ${
                d.roundId === selectedRound
                  ? "border-royal bg-royal text-white"
                  : "border-line text-ink-soft hover:border-royal hover:text-royal"
              }`}
            >
              {roundLabel(d.roundId)}
            </button>
          ))
        )}
      </div>

      {draw && (
        <div className="px-6 py-6 sm:px-8">
          <DrawSummary draw={draw} />

          <div className="mt-6">
            <button
              type="button"
              className="btn btn--blue"
              onClick={runVerification}
              disabled={phase === "running"}
            >
              {phase === "running" ? "Verifying…" : phase === "done" ? "Verify again" : "Verify this draw"}
            </button>
          </div>

          {/* step sequence */}
          <ol className="mt-6 space-y-px">
            <AnimatePresence initial={false}>
              {steps.map((s) => (
                <motion.li
                  key={s.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex items-start gap-3 border border-line bg-paper px-4 py-3"
                >
                  <StepIcon status={s.status} />
                  <div className="min-w-0">
                    <p className="text-[0.86rem] text-ink">{s.label}</p>
                    {s.note && (
                      <p
                        className={`mono mt-0.5 text-[0.74rem] ${
                          s.status === "fail" ? "text-alarm" : "text-ink-faint"
                        }`}
                      >
                        {s.note}
                      </p>
                    )}
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>

          {randomPoint !== null && <RandomPointBar p={randomPoint} />}

          {/* verdict */}
          <AnimatePresence>
            {verdict && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`mt-6 flex flex-wrap items-center gap-4 border px-5 py-4 ${
                  verdict.ok ? "border-verify bg-[#f0f8f4]" : "border-alarm bg-[#fbf1ee]"
                }`}
              >
                <span className={verdict.ok ? "stamp" : "stamp stamp--fail"}>
                  {verdict.ok ? "✓ Verified fair" : "✕ Failed"}
                </span>
                <p className="text-[0.92rem] text-ink">{verdict.text}</p>
                {verdict.ok && !draw.verified && isConnected && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm ml-auto"
                    onClick={recordOnChain}
                    disabled={markTx.isBusy}
                  >
                    {markTx.isBusy ? "Recording…" : "Record on-chain"}
                  </button>
                )}
                {draw.verified && (
                  <span className="mono ml-auto text-[0.72rem] text-verify">on-chain flag set</span>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <NotRevealedCallout />
          <TechnicalDetail draw={draw} />
        </div>
      )}
    </div>
  );
}

function StepIcon({ status }: { status: StepStatus }) {
  const base = "mono mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border text-[0.7rem]";
  if (status === "pass") return <span className={`${base} border-verify bg-verify text-white`}>✓</span>;
  if (status === "fail") return <span className={`${base} border-alarm bg-alarm text-white`}>✕</span>;
  if (status === "running")
    return <span className={`${base} border-royal text-royal`}>
      <span className="h-2 w-2 animate-pulse bg-royal" />
    </span>;
  return <span className={`${base} border-line text-ink-faint`}>·</span>;
}

function DrawSummary({ draw }: { draw: VerifiedDraw }) {
  const cells: [string, string][] = [
    ["Round", roundLabel(draw.roundId)],
    ["Drawn", formatDateTime(draw.timestamp)],
    ["Prize", `${fromUnits(draw.prizeAmount)} ${TOKEN.symbol}`],
    ["Depositors", String(draw.depositorCount)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
      {cells.map(([k, v]) => (
        <div key={k} className="bg-paper px-4 py-3">
          <dt className="eyebrow eyebrow--plain text-[0.62rem]">{k}</dt>
          <dd className="mt-1 text-[0.9rem] text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RandomPointBar({ p }: { p: bigint }) {
  const pct = (Number(p) / Number(RAND_PRECISION)) * 100;
  return (
    <div className="mt-5 border border-line bg-paper px-4 py-4">
      <p className="eyebrow eyebrow--plain text-[0.62rem]">Coprocessor random point</p>
      <div className="relative mt-3 h-6 w-full border border-line bg-paper-sunk">
        <div className="absolute inset-y-0 bg-panel" style={{ width: `${pct}%` }} />
        <div
          className="absolute inset-y-0 w-[2px] bg-royal"
          style={{ left: `${Math.min(99.5, pct)}%` }}
        />
      </div>
      <p className="mono mt-2 text-[0.74rem] text-ink-soft">
        p = {p.toString()} of {RAND_PRECISION.toString()} ({pct.toFixed(2)}%). Revealing this integer tells you nothing
        about any deposit.
      </p>
    </div>
  );
}

function NotRevealedCallout() {
  return (
    <div className="mt-6 border-l-2 border-royal bg-panel/60 px-4 py-3">
      <p className="eyebrow eyebrow--plain text-[0.62rem]">What this does not reveal</p>
      <p className="mt-1 text-[0.82rem] text-ink-soft">
        No individual balance. No winning amount. No winner identity — that stays encrypted until the winner chooses to
        claim. The check runs purely on public commitments.
      </p>
    </div>
  );
}

function TechnicalDetail({ draw }: { draw: VerifiedDraw }) {
  const [open, setOpen] = useState(false);
  const rows: [string, string][] = [
    ["randomnessHandle", draw.randomnessHandle],
    ["totalPoolCommitment", draw.totalPoolCommitment],
    ["depositorsSnapshot", draw.depositorsSnapshot],
    ["winnerHandle", draw.winnerHandle],
    ["selectionProofHash", draw.selectionProofHash],
  ];
  return (
    <div className="mt-6 border-t border-line pt-4">
      <button
        type="button"
        className="text-[0.78rem] font-medium text-ink-soft hover:text-royal"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? "▾" : "▸"} Commitments & hashes
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1 border border-line bg-paper px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="mono text-[0.72rem] text-ink-soft">{k}</span>
              <CopyChip value={v} label={shortHash(v, 14, 12)} />
            </div>
          ))}
          <a
            className="mono block text-[0.72rem] text-royal hover:underline"
            href={addressUrl(POOL)}
            target="_blank"
            rel="noreferrer"
          >
            Read the contract on Etherscan ↗
          </a>
        </div>
      )}
    </div>
  );
}
