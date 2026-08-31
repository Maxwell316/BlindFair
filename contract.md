# Blind Fair — Smart Contract Specification

## Project Summary
Blind Fair is a confidential, no-loss prize savings dApp (a private "PoolTogether") built on the Zama Protocol (fhEVM). Users deposit an ERC-20 into a shared pool. Deposit amounts and balances stay encrypted end-to-end using FHE. At regular intervals, the pool's accrued yield is distributed to one or more depositors via an on-chain, deposit-weighted, FHE-random draw. Winners decrypt and claim privately via EIP-712 user decryption. Principal is withdrawable at any time — no loss.

The key differentiator: a **Proof Panel** — a public, on-chain-verifiable mechanism that lets ANY observer confirm the draw was fair (properly random, properly weighted by encrypted deposits) WITHOUT ever seeing any individual's balance.

Target network: **Sepolia** (Zama fhEVM testnet config).

---

## Tech Stack

- Solidity ^0.8.24
- Zama fhEVM library (`@fhevm/solidity`) — `euint64`, `ebool`, `FHE.*` operations
- ERC-7984 confidential token standard (encrypted balances/transfers) for the deposit token and/or internal accounting
- Zama Relayer SDK integration points (for EIP-712 user decryption — handled contract-side via `FHE.allow` / `FHE.allowTransient` grants)
- OpenZeppelin contracts (Ownable, ReentrancyGuard, SafeERC20) for the non-FHE plumbing
- Hardhat for dev/deploy/test (Zama fhEVM hardhat plugin)

---

## Contracts Overview

1. **ConfidentialToken.sol** — ERC-7984-compliant confidential test token (the deposit asset), OR a wrapper around a standard ERC-20 test token if a pre-deployed confidential token is used instead (document which approach is taken).
2. **BlindFairPool.sol** — the core prize pool contract: deposits, encrypted balance accounting, draw mechanics, claims, withdrawals, and the Proof Panel verification logic.
3. **YieldReserve.sol** (optional, can be folded into BlindFairPool) — mock/admin-funded yield source that feeds the prize pot each round. README must document how a real yield strategy (e.g. a Morpho vault) would plug in instead.

---

## BlindFairPool.sol — Full Function List

### State Variables
- `IERC20 depositToken` — underlying test ERC-20 (or IConfidentialToken if using ERC-7984 directly)
- `mapping(address => euint64) encryptedBalances` — each user's encrypted deposit balance
- `mapping(address => euint64) pendingWinnings` — encrypted unclaimed prize amount per user
- `address[] depositors` — list of active depositor addresses (for iterating weighted draw candidates)
- `mapping(address => bool) isDepositor` — membership check
- `euint64 totalPoolBalance` — encrypted running total of all deposits (sum of encrypted balances)
- `uint256 yieldReserve` — plaintext accumulated yield available for the next prize (yield itself need not be confidential — only individual balances/winnings must be)
- `uint256 drawInterval` — seconds between draws
- `uint256 lastDrawTimestamp`
- `uint256 currentRound`
- `mapping(uint256 => DrawRecord) drawHistory` — public draw metadata for the Proof Panel
- `address admin` / `Ownable`

### DrawRecord struct (public, for Proof Panel)
```solidity
struct DrawRecord {
    uint256 roundId;
    uint256 timestamp;
    uint256 prizeAmount;          // plaintext yield amount awarded (not who got it)
    bytes32 randomnessCommitment; // commitment/hash tied to the FHE random seed used
    bytes32 selectionProofHash;   // hash of the encrypted selection computation trace
    address winnerCommitment;     // encrypted winner reference (address stays private until claimed/decrypted by winner)
    bool verified;                 // flips true once verification routine has been run
}
```

### Core Functions

1. **`deposit(uint256 plaintextApprovalAmount, einput encryptedAmount, bytes calldata inputProof) external`**
   - Pulls approved ERC-20 from user (standard `transferFrom`) or accepts an ERC-7984 confidential transfer in.
   - Converts/validates the encrypted amount via `FHE.fromExternal`.
   - Adds to `encryptedBalances[msg.sender]` via `FHE.add`.
   - Adds user to `depositors` if new.
   - Grants `FHE.allow(encryptedBalances[msg.sender], msg.sender)` so depositor can decrypt their own balance.
   - Updates `totalPoolBalance`.
   - Emits `Deposited(address indexed user, uint256 timestamp)` — NO amount in the event (keep it confidential).

2. **`withdraw(einput encryptedAmount, bytes calldata inputProof) external` (or `withdrawAll()`)**
   - Verifies (via `FHE.select`/`FHE.le` comparison) requested amount ≤ current encrypted balance without ever decrypting on-chain.
   - Subtracts from `encryptedBalances[msg.sender]`.
   - Transfers underlying ERC-20 back to user.
   - Removes from `depositors` if balance reaches zero (encrypted zero-check pattern, documented).
   - Emits `Withdrawn(address indexed user, uint256 timestamp)`.

3. **`triggerDraw() external`**
   - Callable by anyone once `block.timestamp >= lastDrawTimestamp + drawInterval` (keeper-friendly, permissionless) OR admin-only fallback — document chosen approach.
   - Requires `yieldReserve > 0` and `depositors.length > 0`.
   - Generates FHE randomness: `FHE.randEuint64()` (or bounded variant).
   - Runs **deposit-weighted winner selection** entirely over encrypted balances (see Selection Algorithm below).
   - Stores encrypted winner reference, increments `currentRound`, resets `lastDrawTimestamp`.
   - Writes a new `DrawRecord` (public fields only — no balances).
   - Credits `pendingWinnings[winner]` (encrypted) with the round's prize.
   - Emits `DrawTriggered(uint256 indexed roundId, uint256 timestamp, uint256 prizeAmount)`.

4. **`_selectWinner(uint256 randomSeed) internal returns (euint64 winnerIndexEncrypted)`**
   - Deposit-weighted selection over encrypted balances — e.g. cumulative-weight encrypted comparison walk: compute encrypted cumulative sums, use `FHE.rem`/`FHE.lt` chain to find which depositor's encrypted cumulative range contains the random point, all without decrypting.
   - Returns an encrypted index/address reference; only decryptable by the eventual winner via later grant.
   - Document the exact algorithm and any minor information leakage (e.g., gas cost patterns) in comments.

5. **`claim() external`**
   - Requires the caller has `pendingWinnings[msg.sender]` > 0 (checked via encrypted comparison + a claim flag, not plaintext).
   - Grants `FHE.allow(pendingWinnings[msg.sender], msg.sender)` for EIP-712 user decryption.
   - On confirmed decryption/relayer callback (or direct confidential transfer), transfers the confidential prize amount to the winner via ERC-7984 confidential transfer.
   - Resets `pendingWinnings[msg.sender]` to encrypted zero.
   - Emits `Claimed(address indexed user, uint256 timestamp)` — no amount.

6. **`getMyEncryptedBalance() external view returns (euint64)`**
   - Returns the caller's encrypted balance handle (frontend decrypts client-side via relayer + EIP-712 signature).

7. **`getMyPendingWinnings() external view returns (euint64)`**
   - Returns the caller's encrypted pending winnings handle.

8. **`getMyEncryptedOdds() external returns (euint64)`**
   - Computes caller's odds this round = `FHE.div(encryptedBalances[msg.sender], totalPoolBalance)` (scaled), grants decrypt access to caller only. Powers the "Encrypted Odds" UI.

### Proof Panel / Verification Functions (the core differentiator)

9. **`getDrawRecord(uint256 roundId) external view returns (DrawRecord memory)`**
   - Public — returns all public metadata for a past draw (timestamp, prize amount, commitment hashes, verified flag). No balances.

10. **`verifyDrawFairness(uint256 roundId) external view returns (bool isValid, string memory details)`**
    - Re-derives/checks the `randomnessCommitment` against the on-chain randomness source used at that round (proves randomness wasn't manipulated after the fact).
    - Confirms `selectionProofHash` matches a recomputation trace hash (proves selection logic ran over the real encrypted balances at that timestamp, not a substituted value) — document exact commit-reveal / hash-chaining approach used.
    - Returns a human-readable verification result the frontend Proof Panel displays live.
    - This is the function the demo video centers on — must run entirely on public state, callable by literally anyone, no wallet/decryption required.

11. **`getTotalPoolBalancePublicCommitment() external view returns (bytes32)`**
    - Returns a commitment (hash) of the encrypted total pool balance at time of last draw, so verifiers can confirm the weighting was computed against the real total without revealing it.

### Admin Functions

12. **`fundYieldReserve(uint256 amount) external onlyOwner`** — admin/mock deposits yield into `yieldReserve` (documented as the plug-point for a real yield strategy).
13. **`setDrawInterval(uint256 newInterval) external onlyOwner`**
14. **`pause()` / `unpause()` external onlyOwner** — emergency circuit breaker (withdrawals should remain enabled even when paused — no-loss guarantee must never be pausable).
15. **`setDepositTokenWhitelist(...)`** (if supporting multiple test tokens) — optional.

### Events
- `Deposited(address indexed user, uint256 timestamp)`
- `Withdrawn(address indexed user, uint256 timestamp)`
- `DrawTriggered(uint256 indexed roundId, uint256 timestamp, uint256 prizeAmount)`
- `Claimed(address indexed user, uint256 timestamp)`
- `YieldFunded(uint256 amount, uint256 timestamp)`
- `DrawVerified(uint256 indexed roundId, bool isValid)`

### Errors (custom errors preferred over require strings for gas)
- `InsufficientBalance()`
- `NoDrawDue()`
- `NoDepositors()`
- `NoPendingWinnings()`
- `TransferFailed()`
- `AlreadyClaimed()`

---

## FHE-Specific Implementation Notes
- Use `euint64` for balances/amounts (document precision/decimals handling relative to the ERC-20's decimals).
- Every encrypted state variable that a specific user must later decrypt needs an explicit `FHE.allow(ciphertext, userAddress)` call at the point their claim to it is established.
- Winner selection must NOT decrypt any individual balance on-chain at any point — only the final winner's own values become decryptable, and only to that winner.
- Document any unavoidable information leakage explicitly in a `## Confidentiality & Leakage` section in the README (e.g., number of depositors is public, draw timing is public, total prize amount is public — individual balances and identities are not, until a winner voluntarily claims).

---

## Deployment Requirements
- Deploy to Sepolia with Zama's fhEVM coprocessor/relayer config (gateway/relayer addresses per current Zama Sepolia docs — verify latest addresses at build time, do not hardcode from memory).
- Provide a deploy script (Hardhat) that deploys `ConfidentialToken` (if custom) + `BlindFairPool`, wires them together, and optionally seeds initial `yieldReserve` for demo purposes.
- Provide a faucet function or script so judges can mint themselves test deposit tokens.

## Testing Requirements
- Unit tests for: deposit, withdraw (full + partial), draw triggering (before/after interval), weighted selection distribution (statistical test over many rounds with known seeds), claim, double-claim prevention, no-loss invariant (withdraw always returns full principal regardless of draws), proof panel verification (valid + tampered-record negative test).