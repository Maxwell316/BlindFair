# BlindFair

**A confidential no-loss prize pool you can still prove is fair.**

BlindFair is a private "PoolTogether" built on the [Zama Protocol](https://docs.zama.org/protocol) (FHEVM). You deposit an ERC‑7984‑style confidential token into a shared pool. Your deposit amount and running balance stay **encrypted end to end** — no other player, no block explorer, and not the people running the pool can read them. At a fixed interval the pool's accrued yield is awarded to **one depositor**, chosen by an on‑chain, deposit‑weighted, FHE‑random draw that runs **entirely over ciphertext**. Your principal is withdrawable at any time. No loss, ever.

The one feature that makes it more than a novelty: a **Proof Panel** — a public, wallet‑free page where *anyone* can cryptographically verify that a past draw was truly weighted by encrypted deposits and truly random, **without a single balance ever being exposed**.

> **Testnet only.** Deployed to Ethereum Sepolia. `bfUSD` is a faucet token with no value. Contracts are unaudited — see [Security](#security).

---

## Table of contents

- [Why this exists](#why-this-exists)
- [How it works](#how-it-works)
- [What stays public vs. private](#what-stays-public-vs-private)
- [The Proof Panel](#the-proof-panel)
- [Repository layout](#repository-layout)
- [Live deployment](#live-deployment)
- [Smart contracts](#smart-contracts)
- [Frontend](#frontend)
- [Getting started](#getting-started)
- [Testing the app: the full user flow](#testing-the-app-the-full-user-flow)
- [Hardhat CLI tasks](#hardhat-cli-tasks)
- [Yield source](#yield-source)
- [Security](#security)
- [Roadmap / out of scope](#roadmap--out-of-scope)
- [License](#license)

---

## Why this exists

Confidential DeFi has a trust problem. The moment you hide the numbers, users have to take the protocol's word that a draw, a match, or a payout was fair. That single doubt is the adoption blocker for every confidential gambling or lottery product.

BlindFair's answer is not "trust us." It's **verify it yourself, in public, right now**. Fully homomorphic encryption (FHE) lets a contract compute on data it cannot read — so the pool can:

- hold every balance encrypted,
- run a provably deposit‑weighted lottery over those encrypted balances,
- and publish enough public commitments that a disconnected visitor can re‑derive the fairness proof in their own browser.

Remove the Proof Panel and BlindFair is just another confidential lottery. With it, the actual product is *credible* confidential gambling.

---

## How it works

Five steps. The middle three happen entirely on encrypted numbers.

| # | Step | What actually happens |
|---|------|-----------------------|
| 1 | **Deposit** | The amount is encrypted in your browser via the Zama Relayer SDK. What lands on‑chain is a ciphertext handle + a zero‑knowledge input proof — useless to anyone reading it. The pool adds it to your encrypted balance (`FHE.add`) and to the encrypted pool total. |
| 2 | **Hold** | Additions, subtractions and comparisons all run on ciphertext through the FHEVM coprocessor. The contract never holds a plaintext balance — it *can't*. Only you hold an `FHE.allow` grant to decrypt your own balance (client‑side, via an EIP‑712 signature). |
| 3 | **Draw** | Once per `drawInterval`, `triggerDraw()` asks the coprocessor for a random point `p ∈ [0, 65536)` and makes it publicly decryptable. The contract then walks the encrypted cumulative deposit weights to find whose slice `p` lands in — a `FHE.lt` / `FHE.select` chain that never decrypts an individual balance. `P(win_i) = balance_i / total`. |
| 4 | **Prove** | Every draw writes a public `DrawRecord` of non‑sensitive commitments (see [The Proof Panel](#the-proof-panel)). `verifyDrawFairness(roundId)` re‑derives the selection‑proof hash from public state and confirms every commitment is present and consistent. It's a `view` — no wallet, no decryption, callable by anyone. |
| 5 | **Withdraw** | `withdrawAll()` returns your full principal at any time — even while the pool is paused, whether or not you ever won. The no‑loss guarantee is never pausable. |

### The weighted‑selection algorithm

`FHE.div` / `FHE.rem` in `@fhevm/solidity` 0.11 accept **plaintext divisors only**, and there is no async decryption‑oracle callback. The draw is written around those constraints — it multiplies and compares, it never divides by a ciphertext:

1. Draw `p` uniformly in `[0, RAND_PRECISION)` where `RAND_PRECISION = 2**16`.
2. Let `pT = p × totalPoolBalance`. Walk depositors keeping a running `cum += balance_i × RAND_PRECISION`.
3. Depositor `i` wins the first time `pT < cum`. Since `p < RAND_PRECISION`, `pT < RAND_PRECISION × total = ` the final `cum`, so exactly one winner is always chosen.
4. The winner index stays encrypted. `_creditWinner` then rewrites *every* depositor's `pendingWinnings` via `FHE.select`, so only the real winner's entry actually increases — the contract never learns who won.

**Overflow envelope:** with `RAND_PRECISION = 2**16`, arithmetic stays inside `euint64` as long as the pool total is below ~`2**48` base units (~281M tokens at 6 decimals).

**Accepted leakage:** draw gas cost is ~linear in `depositors.length`, which is already public. The per‑depositor branch cost is uniform, so it does not leak which depositor won.

---

## What stays public vs. private

Honesty about the confidentiality model matters more than a marketing claim.

| Public | Private (never revealed on‑chain) |
|--------|-----------------------------------|
| Number of depositors | Every individual deposit and balance |
| Draw timing and interval | Every winning amount |
| Prize size per round (plaintext yield) | The winner's identity — until *they* choose to claim |
| The random selection point `p`, after the fact | The encrypted winner‑index handle stays opaque forever |
| All commitment hashes in each `DrawRecord` | |

Revealing `p` (a single integer in `[0, 65536)`) tells you nothing about any deposit — it only proves the randomness was real coprocessor output and wasn't grinded by the caller.

---

## The Proof Panel

Every draw stores a public `DrawRecord`:

```solidity
struct DrawRecord {
    uint256 roundId;
    uint256 timestamp;
    uint256 prizeAmount;          // plaintext yield awarded — not who received it
    uint256 depositorCount;
    bytes32 randomnessHandle;     // ciphertext handle of the random point p (publicly decryptable)
    bytes32 totalPoolCommitment;  // keccak256(handle(totalPoolBalance), roundId)
    bytes32 depositorsSnapshot;   // keccak256(depositors) at draw time
    bytes32 winnerHandle;         // ciphertext handle of the encrypted winner index
    bytes32 selectionProofHash;   // keccak256 over all of the above + RAND_PRECISION
    bool    verified;             // set once markDrawVerified() has run
}
```

The web Proof Panel (`/proof`, works with **no wallet connected**) runs four checks on any round:

1. **Read the public draw record** — round, timestamp, depositor count, prize.
2. **Reveal the coprocessor's random point** — `publicDecrypt(randomnessHandle)` → `p / 65536`. Proves the randomness was genuine coprocessor output.
3. **Recompute the selection‑proof hash in your browser** — an independent `keccak256(abi.encode(...))` over the record's binding fields (`web/lib/proof.ts`), compared byte‑for‑byte against the stored `selectionProofHash`. If it matches, the record's randomness / pool commitment / depositor snapshot / winner handle / precision are exactly what the draw transaction wrote.
4. **Re‑run `verifyDrawFairness()` on‑chain** — a free `view` call corroborating the browser check.

Verdict: *"Round NNN verified fair — 0 balances exposed."* Anyone can optionally call `markDrawVerified(roundId)` to persist the flag on‑chain.

---

## Repository layout

```
BlindFair/
├── smartcontract/       # Hardhat 2 + @fhevm/hardhat-plugin
│   ├── contract.md                       # smart-contract specification
│   ├── contracts/
│   │   ├── ConfidentialToken.sol          # ERC-7984-style confidential deposit/prize token
│   │   ├── BlindFairPool.sol              # the pool + draw + Proof Panel
│   │   └── interfaces/IConfidentialToken.sol
│   ├── deploy/01_deploy_blindfair.ts      # hardhat-deploy: deploy + wire + export ABIs
│   ├── tasks/BlindFair.ts                 # blindfair:* CLI helpers
│   ├── test/BlindFairPool.ts              # 26 tests (FHEVM mock)
│   ├── scripts/export-to-web.mjs          # writes ABIs + addresses into web/lib/contracts
│   └── deployments/sepolia/               # committed addresses + ABIs
│
└── web/                 # Next.js 16 (App Router) + React 19
    ├── frontend.md                        # frontend specification
    ├── design-skill.md                    # design brief the UI was built against
    ├── app/                               # /, /pool, /proof, providers, globals.css
    ├── components/                        # design system + pool/proof/landing components
    ├── lib/
    │   ├── contracts/                     # generated ABIs + hand-kept meta.ts
    │   ├── fhe/                           # relayer loader, encrypt/decrypt hooks
    │   └── hooks/                         # wagmi read/tx hooks
    └── public/                            # relayer-sdk.umd.cjs + tfhe/kms wasm
```

---

## Live deployment

**Ethereum Sepolia** (chainId `11155111`), Zama FHEVM config `ZamaEthereumConfig` (`@fhevm/solidity ^0.11`). Deployed and Etherscan‑verified 2026‑08‑31.

| Contract | Address | |
|---|---|---|
| `ConfidentialToken` — `bfUSD`, 6 decimals | [`0x15Bf3F5d47dF500C20dEd503586125C3eF58B531`](https://sepolia.etherscan.io/address/0x15Bf3F5d47dF500C20dEd503586125C3eF58B531#code) | verified ✔ |
| `BlindFairPool` | [`0x08d458D1Ed0D6F3f139225D3dec94C651F9ae025`](https://sepolia.etherscan.io/address/0x08d458D1Ed0D6F3f139225D3dec94C651F9ae025#code) | verified ✔ |

- Constructor args: `BlindFairPool(0x15Bf…B531, 3600, true)` — 1‑hour interval, permissionless draws.
- Owner / deployer: `0x89a68d0731F9Bc419d606f1F31Ead04c3fBDFdd6`.
- Round 1 has been drawn (500 `bfUSD` prize) and `verifyDrawFairness(1)` returns valid.

The frontend targets this deployment out of the box.

---

## Smart contracts

### `ConfidentialToken.sol`

A compact, self‑contained ERC‑7984‑style confidential fungible token — the deposit and prize asset.

- Encrypted balances (`euint64`) and transfer amounts. **No amount is ever emitted in an event.**
- **Permissionless plaintext faucet:** `mint(address to, uint64 amount)` — the only plaintext quantity the token ever exposes.
- **Time‑boxed operators** instead of encrypted allowances: `setOperator(address operator, uint256 until)`. The pool must be an operator of a holder to pull funds.
- Transfers clamp to the sender's balance via `FHE.select` — they never revert on "insufficient funds" and never decrypt, returning the ciphertext handle of the amount actually moved.
- A production deployment should swap this for OpenZeppelin's audited `ERC7984` implementation.

> **Why a confidential token and not an ERC‑20 wrapper?** So deposit amounts are encrypted *on the wire*, not just inside the pool.

### `BlindFairPool.sol`

The core contract. Selected surface:

| Function | Notes |
|---|---|
| `deposit(externalEuint64, bytes inputProof)` | Pulls funds via `transferFromHandle`, adds to encrypted balance + pool total, grants you an `FHE.allow`. Blocked while paused. |
| `withdraw(externalEuint64, bytes)` / `withdrawAll()` | Clamped to your encrypted balance; **enabled even while paused**. |
| `triggerDraw()` | Permissionless once due (owner‑only if `permissionlessDraw` is false). Runs the weighted draw, writes the `DrawRecord`, credits the encrypted winner. Requires `yieldReserve > 0` and at least one depositor. |
| `claim()` | Moves your encrypted `pendingWinnings` handle straight to your `bfUSD` balance via a confidential transfer. Idempotent — a second call transfers an encrypted zero. No amount emitted. |
| `getMyEncryptedBalance()` / `getMyPendingWinnings()` | `view`, `msg.sender`‑scoped ciphertext handles for client‑side decryption. |
| `getMyEncryptedOdds()` | **State‑changing.** Computes your odds bucket (`0…20`, 5% granularity) via encrypted comparisons only — no division, pool total never revealed — and grants you decrypt access. Read the handle back with `getMyOddsHandle()`. |
| `getDrawRecord(roundId)` / `verifyDrawFairness(roundId)` / `markDrawVerified(roundId)` | The Proof Panel surface. All public. `verifyDrawFairness` is a wallet‑free `view`. |
| `fundYieldReserve(uint64)` | `onlyOwner` — plug‑point for a real yield strategy. |
| `pause()` / `unpause()` / `setDrawInterval()` / `setPermissionlessDraw()` | `onlyOwner`. |

**FHE constraints that shaped the design:**

- `FHE.div` / `FHE.rem` take plaintext divisors only → the draw and odds logic multiply‑and‑compare, never divide by ciphertext.
- No async decryption‑oracle callback in `@fhevm/solidity` 0.11 → the random point uses `FHE.makePubliclyDecryptable` + off‑chain `publicDecrypt`; the prize uses a direct encrypted‑handle transfer in `claim()`.
- Every encrypted value a specific user must later decrypt needs an explicit `FHE.allow(ciphertext, user)` at the point their claim to it is established.

### Tests

`smartcontract/test/BlindFairPool.ts` — **26 tests against the FHEVM mock**, covering: deposit; full & partial withdraw; draw timing (before/after interval); **statistical weighted‑selection distribution** over many seeded rounds; claim + double‑claim prevention; the **no‑loss invariant** (withdraw always returns full principal regardless of draws); encrypted odds; and the Proof Panel **including a storage‑tampered negative test**.

```bash
cd smartcontract
npm run compile && npx tsc --noEmit && npm test
```

---

## Frontend

- **Next.js 16** (App Router, Turbopack) + **React 19** + TypeScript
- **wagmi 2 / viem 2 / RainbowKit 2** — Sepolia only, with a wrong‑network guard
- **`@zama-fhe/relayer-sdk` 0.4** — client‑side amount encryption, EIP‑712 user‑decryption (balance / odds / winnings), wallet‑free public decryption (the draw's random point)
- **motion** for the verification sequence and claim moment, **sonner** for transaction toasts

### FHE plumbing

The relayer SDK ships a UMD bundle that expects its wasm at the site root. Three files are copied into `web/public/` (`relayer-sdk.umd.cjs`, `tfhe_bg.wasm`, `kms_lib_bg.wasm`); `web/lib/fhe/relayer.ts` injects the script on first use and builds a single shared instance — keeping ~5 MB of wasm entirely out of the app bundle and the Turbopack pipeline.

- `lib/fhe/useEncryptedInput.ts` — encrypt one `euint64` bound to a contract + caller
- `lib/fhe/useUserDecrypt.ts` — EIP‑712 grant, signed once per week and cached, then `userDecrypt`
- `lib/fhe/usePublicDecrypt.ts` — wallet‑free `publicDecrypt`
- `lib/fhe/useDecryptableValue.ts` — per‑handle `hidden → working → revealed` state for the UI

### Design system

Royal‑blue‑on‑paper "notarised cryptographic instrument" (tokens in `app/globals.css`): Newsreader for editorial statements, Hanken Grotesk for UI, IBM Plex Mono for hashes and figures. The signature element is the **redaction bar** (`components/redacted.tsx`) — every confidential value is typeset in full, then sealed under a royal‑blue security bar; revealing wipes the bar away left‑to‑right.

### Routes

| Route | What it is |
|---|---|
| `/` | Landing — the promise in one motion, live pool stats, the five‑step explainer, the public/private disclosure |
| `/pool` | Dashboard — encrypted balance, deposit (with the approve step), withdraw / withdraw‑all, FHE odds, claim, the draw panel with a permissionless "Trigger the draw", draw history, owner‑only admin |
| `/proof` | The Proof Panel — works with no wallet |

---

## Getting started

### Prerequisites

- **Node.js ≥ 20**
- A browser wallet (MetaMask etc.)
- A little **Sepolia ETH** for gas — e.g. [Google Cloud Sepolia faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia)

### Clone & install

```bash
git clone <this-repo> BlindFair
cd BlindFair

cd smartcontract && npm install && cd ..
cd web && npm install && cd ..
```

### Smart contracts

```bash
cd smartcontract
cp .env.example .env      # set PRIVATE_KEY, an Eth-Sepolia RPC, ETHERSCAN_API_KEY (v2)

npm run compile           # hardhat compile
npm test                  # 26 tests on the FHEVM mock
npm run coverage          # optional

# deploy your own copy
npm run deploy:sepolia    # deploys ConfidentialToken + BlindFairPool, wires operator,
                          #   and runs scripts/export-to-web.mjs into web/lib/contracts
npm run verify:sepolia
```

`.env` keys: `PRIVATE_KEY`, `UNICHAIN_SEPOLIA_RPC_URL` (an **Ethereum**‑Sepolia RPC despite the name — `SEPOLIA_RPC_URL` also works), `ETHERSCAN_API_KEY` (Etherscan API **v2**, one key). Optional deploy knobs: `BLINDFAIR_DRAW_INTERVAL`, `BLINDFAIR_PERMISSIONLESS`, `BLINDFAIR_SEED_TOKENS`, `BLINDFAIR_SEED_YIELD`.

### Web

```bash
cd web
cp .env.example .env.local
#   NEXT_PUBLIC_SEPOLIA_RPC_URL          — a dedicated Sepolia RPC key (public fallback rate-limits hard)
#   NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID — from https://cloud.reown.com (injected wallets work without it)

npm run dev               # http://localhost:3000
npm run build             # production build
```

If you deployed your own contracts, re‑run `npm run export:web` in `smartcontract/` (the deploy script already does this) to refresh `web/lib/contracts/`.

---

## Testing the app: the full user flow

The dev server runs at **http://localhost:3000**.

### 0 · Proof Panel — no wallet needed

Open **`/proof`**. Round **001** is already on‑chain. Click **"Verify this draw"** and watch the four‑step sequence resolve to *"verified fair — 0 balances exposed."* Expand **"Commitments & hashes"** for the raw `bytes32` values and an Etherscan link. This is demoable completely standalone.

### 1 · Connect

Header → **Connect wallet** → pick a wallet. If you're on the wrong chain the button turns red — click it to switch to Sepolia. Go to **`/pool`**.

### 2 · Get test tokens

Deposit card → **"Get 10,000 test bfUSD"** → confirm the `mint` transaction. Wait for the green toast.

### 3 · Deposit (the encrypted path)

1. **Approve** — first deposit only: *"Approve BlindFair to move your bfUSD"* → confirm the `setOperator` transaction.
2. Type an amount (e.g. `1000`) → **"Encrypt & deposit."**
3. *"Encrypting amount…"* runs for a few seconds (wasm, single‑thread), then your wallet prompts for `deposit(handle, proof)`.
4. Toast confirms; you're now a depositor.

> **Trap:** clicking deposit *before* minting still succeeds, but the token transfer clamps to your zero balance — you become a depositor with an encrypted balance of `0`. Just mint and deposit again; it adds to the same encrypted balance.

### 4 · Decrypt your balance

Balance card → **"Decrypt to view."** This signs an **EIP‑712 request** (not a transaction). The bar wipes away to reveal your real balance; **"Hide again"** re‑seals it. The signature is cached ~7 days.

### 5 · Encrypted odds

Odds card → **"Compute my odds"** → confirm the `getMyEncryptedOdds` transaction (it computes buckets over ciphertext) → it auto‑decrypts and fills the 20‑segment bar: *"You hold ≥ X% of the pool — roughly the top Y%."*

### 6 · Trigger a draw

The draw panel shows a live countdown to `lastDrawTimestamp + drawInterval`.

- When it reads **"Draw is due"** and the reserve is `> 0` → **"Trigger the draw"** (permissionless — anyone can).
- If the reserve shows **0**, a new round needs the **owner** to call `fundYieldReserve` (admin panel, owner wallet only).

### 7 · Claim (if you won)

After a draw, the Prize winnings card lights up → **"Reveal winnings"** (EIP‑712) → if the amount is `> 0`, **"Claim …"** → confirms `claim()`, a brief confetti moment, and the encrypted prize handle moves into your `bfUSD` balance.

### 8 · Withdraw — the no‑loss proof

Withdraw card → **"Withdraw all principal"** (`withdrawAll()`). Your full deposit returns whether or not you ever won. Try a partial withdraw too — ask for more than you hold and the contract silently clamps it.

### Multi‑wallet

Positions are per‑wallet. Connecting a different wallet does **not** inherit the first wallet's deposit — run faucet → approve → deposit again for each wallet. Two wallets make the weighted draw and odds far more interesting. Sanity‑check on Etherscan: `depositorCount()` and `isDepositor(<addr>)`.

---

## Hardhat CLI tasks

Run against `--network localhost` or `--network sepolia`:

| Task | Purpose |
|---|---|
| `blindfair:addresses` | Print deployed addresses |
| `blindfair:status` | Print pool status (round, depositors, reserve, next‑draw time) |
| `blindfair:faucet --to <addr> --amount <n>` | Mint test tokens |
| `blindfair:approve-pool` | Approve the pool as a token operator for the caller |
| `blindfair:deposit --amount <n>` | Encrypt and deposit |
| `blindfair:fund --amount <n>` | Owner: fund the yield reserve |
| `blindfair:draw` | Trigger a draw if due |
| `blindfair:verify --round <id>` | Run `verifyDrawFairness` for a round |

```bash
cd smartcontract
npx hardhat blindfair:status --network sepolia
```

---

## Yield source

`yieldReserve` is plaintext and admin‑funded in this build (`fundYieldReserve`). It is deliberately **not** confidential — only *individual* balances and winnings must stay private; the total prize per round is public anyway.

To wire a real yield strategy (e.g. a Morpho or Aave vault), a strategy adapter would:

1. hold the pool's idle principal and harvest yield off to the side,
2. periodically call `fundYieldReserve(harvestedAmount)` (the pool must be an operator of the adapter on the deposit token),

leaving the draw, claim and no‑loss guarantees unchanged. `fundYieldReserve` is the single integration point.

---

## Security

- **Unaudited.** This is a hackathon‑grade build for demonstration on a testnet.
- `ConfidentialToken` is a minimal ERC‑7984‑style token (no encrypted allowances; time‑boxed operators only). Use OpenZeppelin's audited `ERC7984` in production.
- `mint` is a permissionless faucet.
- Known, documented leakage is listed in [What stays public vs. private](#what-stays-public-vs-private) and in `smartcontract/README.md` → *Confidentiality & Leakage*.
- The `.env` file in `smartcontract/` holds a private key and is git‑ignored — never commit it.

---

## Roadmap / out of scope

Not built for the deadline, documented as future work:

- Multi‑token pools
- Mainnet deployment
- A real yield strategy adapter (plug‑point exists)
- Automated keeper for `triggerDraw` (it is permissionless, so any keeper works today)
- Multiple winners per round
- Opt‑in social sharing of wins (needs careful design to preserve the confidentiality story)

---

## License

- `smartcontract/` — MIT (per SPDX headers)
- `web/design-skill.md` — see its `LICENSE.txt` reference

Zama Protocol / FHEVM libraries retain their own licenses (`BSD-3-Clause-Clear`).
