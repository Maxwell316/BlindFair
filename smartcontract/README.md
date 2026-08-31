# BlindFair — Smart Contracts

A confidential, **no-loss** prize pool on the [Zama Protocol](https://docs.zama.org/protocol) (fhEVM).
Deposit a confidential token into a shared pool; deposit amounts and running balances stay
FHE-encrypted end to end. Every interval the accrued yield is awarded to **one** depositor by a
deposit-weighted, FHE-random draw that runs **entirely over ciphertext** — no individual balance
is ever decrypted on-chain, and the winner's identity stays encrypted until they choose to claim.

Principal is withdrawable at any time, even while the pool is paused.

## The Proof Panel (the core differentiator)

Every draw writes a public `DrawRecord` containing **only** non-sensitive data — timestamp,
plaintext prize amount, depositor count — plus four `bytes32` commitments:

| field | meaning |
|---|---|
| `randomnessHandle` | ciphertext handle of the random selection point `p`, produced by the FHEVM coprocessor **inside** the draw tx (cannot be chosen/grinded by the caller) and made **publicly decryptable** — anyone can later reveal the single integer `p ∈ [0, 65536)`, which leaks nothing about any balance, and confirm it was real coprocessor randomness |
| `totalPoolCommitment` | `keccak256(handle(totalPoolBalance), roundId)` — binds the draw to the real encrypted pool total at that instant, without revealing it |
| `depositorsSnapshot` | `keccak256(depositors)` at draw time |
| `winnerHandle` | ciphertext handle of the encrypted winner index (exists only as a tamper-evidence commitment; not decryptable by anyone) |

`selectionProofHash` is `keccak256` over all of the above + `RAND_PRECISION`.

**`verifyDrawFairness(roundId) → (bool, string)`** re-derives `selectionProofHash` purely from
public state and checks every commitment is present and consistent. It is a `view`, needs **no
wallet and no decryption**, and is callable by literally anyone — that is the function the
frontend Proof Panel calls live. `markDrawVerified(roundId)` persists the result (`verified` flag +
`DrawVerified` event).

## Contracts

| contract | role |
|---|---|
| [`ConfidentialToken.sol`](contracts/ConfidentialToken.sol) | Compact, self-contained ERC‑7984‑style confidential token used as the deposit / prize asset. Encrypted balances + transfer amounts; time-boxed operators (`setOperator`) instead of encrypted allowances; permissionless plaintext `mint` faucet. **Deviation from production:** a real deployment should swap this for OpenZeppelin's audited `ERC7984` from `openzeppelin-confidential-contracts`. |
| [`BlindFairPool.sol`](contracts/BlindFairPool.sol) | The pool: deposits, encrypted balance accounting, weighted FHE draw, claims, withdrawals, Proof Panel. The `YieldReserve` is folded in as the plaintext `yieldReserve` + `fundYieldReserve()`. |

### Token approach — chosen: **confidential token**

`contract.md` allowed either a plain ERC‑20 wrapper or ERC‑7984. We use a **confidential token**
so deposit amounts are encrypted on the wire too — a plain ERC‑20 `transferFrom` would publish
every deposit amount and defeat the product's one-line pitch. The pool pulls funds via
`transferFromHandle` after the depositor approves it as an operator (`token.setOperator(pool, …)`)
— this is the "Approve → Deposit" two-step the frontend spec describes.

## Weighted selection algorithm

Cumulative-weight walk with a single random point, all over ciphertext (see `_selectWinner`):

1. Draw `p` uniformly in `[0, RAND_PRECISION)` (`RAND_PRECISION = 2**16`, a power of two as
   required by `FHE.randEuint64(upperBound)`); make it publicly decryptable.
2. Let `pT = p * totalPoolBalance`. Walk depositors keeping `cum += balance_i * RAND_PRECISION`.
   Depositor `i` wins the first time `pT < cum`. Because `p < RAND_PRECISION`,
   `pT < RAND_PRECISION * total = final cum`, so **exactly one** winner is always chosen and
   `P(win_i) = balance_i / total`.
3. `_creditWinner` then rewrites **every** depositor's `pendingWinnings` via `FHE.select`, but
   only the entry whose index equals the encrypted `winnerIndex` actually increases — so the
   prize is credited without the contract (or anyone) learning who won.

**Overflow envelope:** with `RAND_PRECISION = 2**16`, all arithmetic stays inside `euint64` as
long as the **pool total** stays below ~`2**48` base units (~281M tokens at 6 decimals). The
faucet and demo amounts are far below this. Probability granularity is `1/65536` (~15 ppm).

**Claim:** `claim()` transfers the winner's *encrypted* `pendingWinnings` handle straight to them
via a confidential token transfer — nothing is decrypted on-chain, no amount is emitted. It is
idempotent (a second call transfers an encrypted zero). A depositor who never won reverts
`NoPendingWinnings`; a non-depositor reverts `NotDepositor`.

## Confidentiality & Leakage

**Private (never revealed on-chain):**
- every individual deposit balance and its history
- every individual `pendingWinnings` amount
- the winner's identity — until that winner voluntarily calls `claim()`
- the encrypted pool total (only a commitment hash is public)
- a depositor's exact share / odds (only a coarse 5%-resolution bucket, decryptable by that
  depositor alone)

**Public by design:**
- the number of depositors and the depositor address list (membership, not amounts)
- draw timing (`lastDrawTimestamp`, `drawInterval`, `nextDrawTimestamp`)
- the plaintext prize amount per round (`yieldReserve` and `DrawRecord.prizeAmount`)
- the random selection point `p` for each past round (an integer in `[0, 65536)` — reveals
  nothing about balances)
- `Deposited` / `Withdrawn` / `Claimed` events carry an address + timestamp, **never an amount**

**Accepted minor leakage:**
- `triggerDraw` gas cost is ~linear in `depositors.length`, which is already public. Per-depositor
  branch cost is uniform, so it does not leak which depositor won.
- After a winner claims, if they had won exactly one round, an observer can infer that round's
  (already public) prize went to them. Winnings accumulated across multiple rounds are obscured.
- The depositor set only grows (there is no encrypted-zero check to safely auto-remove a
  fully-withdrawn depositor). A zero-balance depositor contributes zero draw weight and cannot win.

## Yield source — plug-point for a real strategy

`yieldReserve` is funded by `fundYieldReserve(uint64 amount)` (owner-only in this build). It is a
**mock/admin yield source**. To plug in a real strategy (e.g. a Morpho / ERC‑4626 vault):

1. Route deposited principal into the vault instead of holding it idle in the pool
   (keep a liquidity buffer so `withdraw` / `withdrawAll` stay instant — the no-loss guarantee).
2. Add a `harvest()` that redeems `vault.totalAssets() - totalPrincipal` of accrued yield and
   calls the same internal accounting `fundYieldReserve` uses.
3. `harvest()` can be permissionless (keeper-friendly), like `triggerDraw` when
   `permissionlessDraw` is set.

Yield need not be confidential — only individual balances / winnings / identities must be — so the
plaintext `yieldReserve` is intentional.

## Develop

```bash
npm install
npm run compile
npm test            # 26 tests, FHEVM mock
npm run coverage
```

Tests cover: deposit (single/accumulate/paused), withdraw (partial/over-withdraw clamp/all/
paused), the no-loss invariant across draws, draw gating (interval / yield / depositors /
owner-only mode), **statistical weighted-selection distribution**, claim + double-claim,
encrypted odds buckets, and the Proof Panel (valid verify, public-decryptable randomness,
`markDrawVerified`, unknown round, and a **storage-tampered negative test**).

## Deploy

The FHEVM CLI supports only `--network localhost` and `--network sepolia` (not the in-process
`hardhat` network). On `hardhat` the deploy script deploys + wires the operator only.

```bash
# local
npx hardhat node                       # terminal 1
npx hardhat deploy --network localhost  # terminal 2
BLINDFAIR_SEED_YIELD=100 BLINDFAIR_SEED_TOKENS=1000000 \
  npx hardhat deploy --network localhost   # deploy + seed for a demo

# sepolia
npx hardhat vars set MNEMONIC
npx hardhat vars set INFURA_API_KEY
npx hardhat vars set ETHERSCAN_API_KEY
npx hardhat deploy --network sepolia
npx hardhat verify:sepolia
```

Deploy env knobs: `BLINDFAIR_DRAW_INTERVAL` (s, default 3600), `BLINDFAIR_PERMISSIONLESS`
(`true`/`false`, default `true`), `BLINDFAIR_SEED_TOKENS`, `BLINDFAIR_SEED_YIELD` (whole tokens).

### CLI tasks

```bash
npx hardhat blindfair:addresses
npx hardhat blindfair:faucet --to <addr> --amount 1000
npx hardhat blindfair:approve-pool
npx hardhat blindfair:deposit --amount 100
npx hardhat blindfair:fund --amount 50        # owner
npx hardhat blindfair:draw
npx hardhat blindfair:verify --round 1
npx hardhat blindfair:status
```

### Zama Sepolia addresses

The FHEVM host-contract / coprocessor / relayer addresses are **not hardcoded** here — they come
from `ZamaEthereumConfig` in `@fhevm/solidity` (`^0.11`) and the `@fhevm/hardhat-plugin`. Before a
real Sepolia deployment, confirm the current addresses against the
[Zama protocol docs](https://docs.zama.org/protocol) and bump the packages if needed.

## Function reference (`BlindFairPool`)

| function | who | notes |
|---|---|---|
| `deposit(externalEuint64, bytes)` | anyone | needs prior `token.setOperator(pool, …)`; blocked when paused |
| `withdraw(externalEuint64, bytes)` | depositor | amount clamped to balance; **works when paused** |
| `withdrawAll()` | depositor | full principal in one call; **works when paused** |
| `triggerDraw()` | anyone if `permissionlessDraw`, else owner | requires interval elapsed, `yieldReserve > 0`, `depositors > 0` |
| `claim()` | depositor | transfers encrypted winnings; idempotent |
| `getMyEncryptedBalance() / getMyPendingWinnings()` | caller | `view`, returns ciphertext handle |
| `getMyEncryptedOdds()` | caller | tx (FHE ops); stores handle, read via `getMyOddsHandle()` |
| `getDrawRecord(id)` | anyone | `view` |
| `verifyDrawFairness(id)` | anyone | `view`, no wallet — **the Proof Panel call** |
| `markDrawVerified(id)` | anyone | persists `verified` + emits |
| `getTotalPoolBalancePublicCommitment()` | anyone | `view` |
| `fundYieldReserve(uint64)` | owner | plug-point for a real yield strategy |
| `setDrawInterval / setPermissionlessDraw / pause / unpause / transferOwnership` | owner | |
