# Blind Fair — Frontend Specification

## Project Summary
Frontend for Blind Fair, a confidential no-loss prize savings dApp on the Zama Protocol (fhEVM, Sepolia). The UI must feel premium (Apple/Linear/Stripe-level polish per product bar), make encryption feel tangible rather than scary, and put the **Proof Panel** front and center as the app's signature feature — it's what judges will remember.

---

## Tech Stack
- Next.js (App Router) + TypeScript
- wagmi + viem for wallet/contract interaction
- RainbowKit (or ConnectKit) for wallet connect UI
- Zama Relayer SDK (`@zama-fhe/relayer-sdk` or current equivalent) for:
  - encrypting user inputs client-side before submission (deposit/withdraw amounts)
  - EIP-712 user-decryption requests (balances, odds, winnings)
- TailwindCSS + shadcn/ui components for design system consistency
- Framer Motion for transitions/animations (draw reveal, proof verification, claim confetti)
- React Query (via wagmi) for on-chain state/polling

---

## Pages / Routes

### 1. `/` — Landing Page
- Hero: one-line pitch ("A private prize pool you can still prove is fair.") + Connect Wallet CTA.
- Short animated explainer strip: Deposit → Encrypted → Draw → Provably Fair → Withdraw Anytime.
- Live pool stats (public, non-sensitive): total depositors count, total prize pool won to date, next draw countdown.
- "How Blind Fair works" section — plain-language explanation of FHE for non-crypto-native judges, no jargon overload.

### 2. `/pool` — Main Dashboard (post wallet-connect)
This is the core app screen. Sections/components:

- **Wallet Connect Bar** (top): connected address (truncated), network indicator (must show/enforce Sepolia, prompt switch if wrong network), disconnect.
- **My Confidential Balance card**: shows "🔒 Encrypted" by default with a "Decrypt to view" button that triggers the EIP-712 signature flow via Zama Relayer SDK and reveals the plaintext value client-side only (never logged/stored). Include a toggle to re-hide it.
- **Deposit panel**:
  - Amount input (plaintext UI input, encrypted client-side before submission)
  - Token approval flow (check allowance → "Approve" button → "Deposit" button, two-step, standard ERC-20 UX)
  - Loading/pending/confirmed states with tx hash link to Sepolia Etherscan
  - Error states: insufficient balance, insufficient allowance, wrong network, tx rejected, tx reverted (with human-readable reason mapping from contract custom errors)
- **Withdraw panel**:
  - "Withdraw all" (primary, prominent — reinforces no-loss guarantee) + optional partial withdraw amount input
  - Same encrypted-input pattern as deposit
- **My Encrypted Odds widget**: calls `getMyEncryptedOdds`, decrypts client-side, shows as a simple visual (e.g., "You're in the top 12% this round") WITHOUT ever showing absolute balances of others. Include a small "?" tooltip explaining this is computed via FHE comparison, never plaintext.
- **Next Draw countdown timer**: live countdown to `lastDrawTimestamp + drawInterval`.
- **Draw History strip**: last N draws (round #, timestamp, prize amount — no winner identity unless that winner has voluntarily claimed and revealed themselves).

### 3. `/proof` — The Proof Panel (signature feature page, also embeddable as a modal from `/pool`)
This page is the centerpiece of the demo video — build it to feel like a live cryptographic verification tool, not a static report.

- Dropdown/selector: pick any past round from `drawHistory`.
- "Verify This Draw" button → calls `verifyDrawFairness(roundId)` live on-chain (read call, no wallet needed — anyone can use this, even without connecting).
- Animated step-by-step verification sequence (Framer Motion), e.g.:
  1. "Fetching randomness commitment..." ✓
  2. "Recomputing selection proof hash..." ✓
  3. "Confirming weighted-by-encrypted-balance selection..." ✓
  4. Final result: "✅ Draw #12 verified fair — 0 balances exposed."
- Technical detail accordion (collapsed by default) showing the actual hashes/commitments for anyone who wants to dig in — signals credibility to technical judges without cluttering the primary flow.
- Explicit "What this does NOT reveal" callout box — reinforces the confidentiality story visually.

### 4. `/claim` — Claim Winnings (or a modal triggered from a "You won!" notification)
- Only visible/relevant state when `pendingWinnings` > 0 for connected wallet.
- "You Won Round #X!" celebratory reveal (confetti/animation moment — this is a "wow moment" per demo requirements).
- "Reveal & Claim" button → triggers EIP-712 signature request via Relayer SDK to decrypt `pendingWinnings`, then displays the amount, then submits `claim()` tx.
- Post-claim confirmation state with tx link.

### 5. `/history` (optional, can merge into `/pool`)
- Personal activity log: deposits, withdrawals, claims (timestamps + tx links, no amounts unless user has decrypted them for that session).

---

## Wallet Connect → Deposit → Odds/Proof → Claim → Withdraw: Full User Journey

1. **Landing** → user clicks "Connect Wallet" → RainbowKit modal → selects wallet → network check (auto-prompt switch to Sepolia if needed).
2. **First-time deposit**: land on `/pool`, see empty state ("You haven't deposited yet — join the pool"), input amount → Approve (if needed) → client-side encryption of amount via Relayer SDK → Deposit tx → confirmation toast + balance card updates to show encrypted state.
3. **Between draws**: user can check "My Encrypted Odds," watch the countdown, browse `/proof` to verify past draws (this can happen anytime, doesn't require having deposited).
4. **Draw happens** (via keeper/admin trigger — document whichever automation approach the contract uses): if triggered while user has the app open, show a live "Draw in progress..." animation, then reveal round result publicly (prize amount, NOT winner identity) with a "Check if you won" prompt.
5. **If user won**: notification/banner appears next session or via polling → `/claim` flow → EIP-712 decrypt reveal → claim tx → confetti.
6. **Withdraw**: anytime, from `/pool`, one-click "Withdraw All" fully returns principal — should work identically whether or not user has ever won, reinforcing no-loss.
7. **Proof, anytime**: user (or a completely disconnected visitor) goes to `/proof`, picks a round, verifies fairness live — this step should be demoable independent of the rest of the journey.

---

## Component List
- `<WalletConnectBar />`
- `<NetworkGuard />` — blocks/prompts on wrong network
- `<EncryptedBalanceCard />`
- `<DepositForm />`
- `<WithdrawForm />`
- `<OddsWidget />`
- `<DrawCountdown />`
- `<DrawHistoryList />`
- `<ProofPanel />` (the star component — also usable as `<ProofPanelModal />`)
- `<ClaimBanner />` / `<ClaimModal />`
- `<TxStatusToast />` (pending/success/error, links to Sepolia Etherscan)
- `<ErrorBoundary />` with human-readable mapping of contract custom errors → plain English

---

## Error Handling Requirements (explicit, must all be covered)
- Missing/insufficient token approval → clear "Approve first" state, not a raw revert.
- Insufficient balance for withdraw → inline validation before tx submission where possible.
- Wrong network → blocking banner + one-click "Switch to Sepolia" button.
- Unsupported/unapproved token in wallet → guidance to use the faucet/get the correct test token.
- Relayer/decryption request failure or timeout → retry affordance, no silent failure.
- Tx rejected by user in wallet → non-scary toast, no console-only failure.
- Tx reverted on-chain → decode custom error, show plain-English reason (e.g., "No draw due yet" instead of a raw error selector).

---

## Design Direction
- Premium, calm, "confidential finance" aesthetic — dark-mode-first, generous whitespace, subtle encryption-themed motion (e.g., particles/blur effects that "reveal" on decrypt actions) used sparingly, not gimmicky.
- Every encrypted value in the UI should visually read as encrypted by default (lock icon / blurred placeholder) until the user explicitly triggers a decrypt action — this reinforces the core product story visually on every screen, not just in copy.
- Mobile-responsive, but demo will primarily be shown on desktop for the pitch video.

---

## Faucet / Test Token Instructions (must be surfaced in-app)
- `/pool` empty state and a persistent header link should point to a "Get Test Tokens" flow — either a built-in faucet button (calls a mint function if the test token supports it) or clear instructions/link to the correct Sepolia faucet.

---

## Out of Scope for MVP (document as future work, don't build for the deadline)
- Multi-token pool support
- Mainnet deployment
- Mobile app
- Social sharing of wins (opt-in, would need careful design to stay compliant with confidentiality story)