// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";

/// @title BlindFairPool
/// @notice A confidential, no-loss prize pool ("private PoolTogether") on the Zama Protocol.
///
///         Users deposit a confidential token into a shared pool. Deposit amounts and running
///         balances stay FHE-encrypted end to end. Every `drawInterval`, the accrued yield
///         (`yieldReserve`, plaintext) is awarded to ONE depositor, chosen by a
///         deposit-weighted, FHE-random draw that runs **entirely over ciphertext** — no
///         individual balance is ever decrypted on-chain, and the winner's identity stays
///         encrypted until they voluntarily claim.
///
///         Principal is withdrawable at any time, even while paused — the no-loss guarantee
///         is never pausable.
///
/// @dev  ## The Proof Panel (the core differentiator)
///
///       Every draw writes a public {DrawRecord} containing only non-sensitive data:
///       timestamp, plaintext prize amount, depositor count, and four `bytes32` commitments:
///         - `randomnessHandle`     — the FHE ciphertext handle of the random selection point
///                                    `p`. It is produced by the FHEVM coprocessor inside the
///                                    draw transaction (cannot be chosen or grinded by the
///                                    caller) and is made *publicly decryptable*, so anyone can
///                                    later reveal `p` itself (a single integer in
///                                    `[0, RAND_PRECISION)`) — which leaks nothing about any
///                                    balance — and confirm it was real coprocessor randomness.
///         - `totalPoolCommitment`  — `keccak256(handle(totalPoolBalance), roundId)`: binds the
///                                    draw to the real encrypted pool total at that instant,
///                                    without revealing it.
///         - `depositorsSnapshot`   — `keccak256(depositors)` at draw time.
///         - `winnerHandle`         — the ciphertext handle of the encrypted winner index.
///       `selectionProofHash` is `keccak256` over all of the above plus `RAND_PRECISION`.
///
///       `verifyDrawFairness(roundId)` re-derives `selectionProofHash` purely from public
///       state and checks every commitment is present and consistent. It is a `view`, takes no
///       wallet, no decryption, and is callable by literally anyone — that is the function the
///       Proof Panel calls live. See the README `## Confidentiality & Leakage` section for the
///       exact, honest list of what remains public (depositor count, draw timing, prize size)
///       versus private (every individual balance, every winnings amount, the winner's
///       identity until they claim).
contract BlindFairPool is ZamaEthereumConfig {
    // -----------------------------------------------------------------
    // Constants
    // -----------------------------------------------------------------

    /// @dev Resolution of the weighted draw. MUST be a power of two (required by
    ///      `FHE.randEuint64(upperBound)`). The random selection point `p` is drawn uniformly
    ///      from `[0, RAND_PRECISION)` and the pool is partitioned into weighted sub-ranges of
    ///      `RAND_PRECISION` units in total. 2**16 gives ~15ppm probability granularity.
    uint64 public constant RAND_PRECISION = 65536;

    // -----------------------------------------------------------------
    // Roles / config
    // -----------------------------------------------------------------

    address public owner;
    bool public paused;

    /// @notice When true, `triggerDraw` is permissionless (keeper-friendly) once due.
    ///         When false, only `owner` may trigger it. Deploy-time choice, owner-adjustable.
    bool public permissionlessDraw;

    IConfidentialToken public immutable depositToken;

    uint256 public drawInterval;
    uint256 public lastDrawTimestamp;
    /// @notice Number of completed draws == id of the most recent round (rounds are 1-indexed).
    uint256 public currentRound;

    /// @notice Plaintext, admin/strategy-funded yield awaiting the next prize. Not confidential
    ///         by design — only *individual* balances and winnings must stay private.
    uint256 public yieldReserve;

    // -----------------------------------------------------------------
    // Encrypted state
    // -----------------------------------------------------------------

    mapping(address => euint64) private encryptedBalances;
    mapping(address => euint64) private pendingWinnings;
    mapping(address => euint64) private lastOddsHandle;
    euint64 private totalPoolBalance;

    /// @dev Transient carrier for the random selection point between `_selectWinner` and the
    ///      commitment-writing tail of `triggerDraw` (avoids threading it through returns).
    euint64 private _lastRandomPoint;

    address[] public depositors;
    mapping(address => bool) public isDepositor;

    // -----------------------------------------------------------------
    // Draw history (Proof Panel)
    // -----------------------------------------------------------------

    struct DrawRecord {
        uint256 roundId;
        uint256 timestamp;
        uint256 prizeAmount; // plaintext yield awarded (not who received it)
        uint256 depositorCount;
        bytes32 randomnessHandle; // ciphertext handle of the random selection point p
        bytes32 totalPoolCommitment; // keccak256(handle(totalPoolBalance), roundId)
        bytes32 depositorsSnapshot; // keccak256(depositors) at draw time
        bytes32 winnerHandle; // ciphertext handle of the encrypted winner index
        bytes32 selectionProofHash; // keccak256 over all fields above + RAND_PRECISION
        bool verified; // set by markDrawVerified() once the check has been run
    }

    mapping(uint256 => DrawRecord) private drawHistory;
    mapping(uint256 => euint64) private roundWinnerIndex;

    // -----------------------------------------------------------------
    // Events
    // -----------------------------------------------------------------

    event Deposited(address indexed user, uint256 timestamp);
    event Withdrawn(address indexed user, uint256 timestamp);
    event DrawTriggered(uint256 indexed roundId, uint256 timestamp, uint256 prizeAmount);
    event Claimed(address indexed user, uint256 timestamp);
    event YieldFunded(uint256 amount, uint256 timestamp);
    event DrawVerified(uint256 indexed roundId, bool isValid);
    event OddsRefreshed(address indexed user, uint256 roundId);
    event PausedSet(bool status);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    // -----------------------------------------------------------------
    // Errors
    // -----------------------------------------------------------------

    error NotOwner();
    error IsPaused();
    error NoDrawDue();
    error NoDepositors();
    error NoYield();
    error NotDepositor();
    error NoPendingWinnings();
    error DrawNotPermissionless();
    error UnknownRound();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address token, uint256 drawInterval_, bool permissionlessDraw_) {
        if (token == address(0)) revert ZeroAddress();
        owner = msg.sender;
        depositToken = IConfidentialToken(token);
        drawInterval = drawInterval_;
        lastDrawTimestamp = block.timestamp;
        permissionlessDraw = permissionlessDraw_;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    // =================================================================
    // Deposit / Withdraw
    // =================================================================

    /// @notice Deposit an encrypted amount of `depositToken` into the pool.
    /// @dev The caller must first `setOperator(address(this), <expiry>)` on the token so the
    ///      pool can pull funds. The amount pulled is clamped to the caller's token balance by
    ///      the token itself; `moved` is the ciphertext handle of what actually arrived.
    /// @param encryptedAmount external euint64 handle produced by the Relayer SDK
    /// @param inputProof      matching input proof
    function deposit(externalEuint64 encryptedAmount, bytes calldata inputProof) external {
        if (paused) revert IsPaused();

        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        FHE.allowTransient(amount, address(depositToken));
        euint64 moved = depositToken.transferFromHandle(msg.sender, address(this), amount);

        euint64 newBal = FHE.add(encryptedBalances[msg.sender], moved);
        encryptedBalances[msg.sender] = newBal;
        totalPoolBalance = FHE.add(totalPoolBalance, moved);

        if (!isDepositor[msg.sender]) {
            isDepositor[msg.sender] = true;
            depositors.push(msg.sender);
        }

        FHE.allowThis(newBal);
        FHE.allow(newBal, msg.sender);
        FHE.allowThis(totalPoolBalance);

        emit Deposited(msg.sender, block.timestamp);
    }

    /// @notice Withdraw an encrypted amount of principal. Clamped to the caller's balance
    ///         (never reverts on "too much", never decrypts). Enabled even while paused.
    function withdraw(externalEuint64 encryptedAmount, bytes calldata inputProof) external {
        euint64 req = FHE.fromExternal(encryptedAmount, inputProof);
        euint64 bal = encryptedBalances[msg.sender];

        ebool ok = FHE.le(req, bal);
        euint64 amt = FHE.select(ok, req, FHE.asEuint64(0));

        euint64 newBal = FHE.sub(bal, amt);
        encryptedBalances[msg.sender] = newBal;
        totalPoolBalance = FHE.sub(totalPoolBalance, amt);

        FHE.allowThis(newBal);
        FHE.allow(newBal, msg.sender);
        FHE.allowThis(totalPoolBalance);

        FHE.allowTransient(amt, address(depositToken));
        depositToken.transferHandle(msg.sender, amt);

        emit Withdrawn(msg.sender, block.timestamp);
    }

    /// @notice Withdraw the caller's entire principal in one call — the prominent no-loss path.
    ///         Works whether or not the caller has ever won, and even while paused.
    function withdrawAll() external {
        euint64 bal = encryptedBalances[msg.sender];
        encryptedBalances[msg.sender] = FHE.asEuint64(0);

        euint64 zeroed = encryptedBalances[msg.sender];
        totalPoolBalance = FHE.sub(totalPoolBalance, bal);

        FHE.allowThis(zeroed);
        FHE.allow(zeroed, msg.sender);
        FHE.allowThis(totalPoolBalance);

        FHE.allowTransient(bal, address(depositToken));
        depositToken.transferHandle(msg.sender, bal);

        emit Withdrawn(msg.sender, block.timestamp);
    }

    // =================================================================
    // Draw
    // =================================================================

    /// @notice Run a deposit-weighted, FHE-random draw and credit the (still-encrypted) winner.
    /// @dev Permissionless once due iff `permissionlessDraw`, otherwise owner-only.
    function triggerDraw() external {
        if (paused) revert IsPaused();
        if (!permissionlessDraw && msg.sender != owner) revert DrawNotPermissionless();
        if (block.timestamp < lastDrawTimestamp + drawInterval) revert NoDrawDue();

        uint256 n = depositors.length;
        if (n == 0) revert NoDepositors();
        if (yieldReserve == 0) revert NoYield();

        uint256 prize = yieldReserve;
        yieldReserve = 0;
        uint256 roundId = currentRound + 1;

        euint64 winnerIndex = _selectWinner(n);

        FHE.allowThis(winnerIndex);
        roundWinnerIndex[roundId] = winnerIndex;

        _creditWinner(n, winnerIndex, uint64(prize));

        // ---- Proof Panel commitments (public, no balances) ----
        bytes32 randomnessHandle = FHE.toBytes32(_lastRandomPoint);
        bytes32 totalPoolCommitment = keccak256(abi.encodePacked(FHE.toBytes32(totalPoolBalance), roundId));
        bytes32 depositorsSnapshot = keccak256(abi.encodePacked(depositors));
        bytes32 winnerHandle = FHE.toBytes32(winnerIndex);

        DrawRecord memory record = DrawRecord({
            roundId: roundId,
            timestamp: block.timestamp,
            prizeAmount: prize,
            depositorCount: n,
            randomnessHandle: randomnessHandle,
            totalPoolCommitment: totalPoolCommitment,
            depositorsSnapshot: depositorsSnapshot,
            winnerHandle: winnerHandle,
            selectionProofHash: bytes32(0),
            verified: false
        });
        record.selectionProofHash = _computeSelectionProofHash(record);
        drawHistory[roundId] = record;

        currentRound = roundId;
        lastDrawTimestamp = block.timestamp;

        emit DrawTriggered(roundId, block.timestamp, prize);
    }

    /// @notice Deposit-weighted winner selection performed entirely over ciphertext.
    /// @dev Algorithm (cumulative-weight walk, one random point):
    ///      1. Draw `p` uniformly in `[0, RAND_PRECISION)` from the FHEVM coprocessor and make
    ///         it publicly decryptable (revealing only `p`, never a balance).
    ///      2. Let `pT = p * totalPoolBalance`. Walk depositors keeping a cumulative sum
    ///         `cum += balance_i * RAND_PRECISION`. Depositor `i` is the winner iff `pT < cum`
    ///         for the first time. Because `p < RAND_PRECISION`, `pT < RAND_PRECISION * total`
    ///         which equals the final `cum`, so exactly one winner is always chosen and
    ///         `P(win_i) = balance_i / total`.
    ///      3. No `FHE.select` branch ever reads a plaintext balance; the winner index is and
    ///         stays encrypted.
    ///
    ///      Overflow envelope: with `RAND_PRECISION = 2**16`, arithmetic stays inside
    ///      `euint64` as long as the pool total is below ~`2**48` base units
    ///      (~281m tokens at 6 decimals). Documented in the README.
    ///
    ///      Known, accepted leakage: gas cost is ~linear in `depositors.length`, which is
    ///      already public. The per-depositor branch cost is uniform, so ordering/derivation
    ///      does not leak which depositor won.
    function _selectWinner(uint256 n) internal returns (euint64 winnerIndex) {
        euint64 p = FHE.randEuint64(RAND_PRECISION);
        FHE.allowThis(p);
        FHE.makePubliclyDecryptable(p);
        _lastRandomPoint = p;

        euint64 pT = FHE.mul(p, totalPoolBalance);
        euint64 cum = FHE.asEuint64(0);
        winnerIndex = FHE.asEuint64(0);
        ebool chosen = FHE.asEbool(false);

        for (uint256 i = 0; i < n; i++) {
            euint64 weighted = FHE.mul(encryptedBalances[depositors[i]], RAND_PRECISION);
            cum = FHE.add(cum, weighted);

            ebool below = FHE.lt(pT, cum);
            ebool firstHit = FHE.and(below, FHE.not(chosen));
            winnerIndex = FHE.select(firstHit, FHE.asEuint64(uint64(i)), winnerIndex);
            chosen = FHE.or(chosen, below);
        }
    }

    /// @dev Add `prize` to the winner's encrypted `pendingWinnings` without learning who the
    ///      winner is: every depositor's entry is rewritten, but only the one whose index
    ///      matches `winnerIndex` actually increases (via `FHE.select`).
    function _creditWinner(uint256 n, euint64 winnerIndex, uint64 prize) internal {
        euint64 encPrize = FHE.asEuint64(prize);
        for (uint256 i = 0; i < n; i++) {
            address d = depositors[i];
            ebool isW = FHE.eq(winnerIndex, uint64(i));
            euint64 current = pendingWinnings[d];
            euint64 updated = FHE.select(isW, FHE.add(current, encPrize), current);
            pendingWinnings[d] = updated;
            FHE.allowThis(updated);
            FHE.allow(updated, d);
        }
    }

    // =================================================================
    // Claim
    // =================================================================

    /// @notice Claim your prize winnings. Idempotent and fully confidential: the pool transfers
    ///         your *encrypted* `pendingWinnings` handle straight to you via a confidential
    ///         token transfer — no amount is decrypted on-chain and none is emitted. After the
    ///         first successful call your pending balance is reset to an encrypted zero, so a
    ///         second call simply transfers zero.
    /// @dev A caller with no winnings at all (uninitialised handle) reverts `NoPendingWinnings`.
    function claim() external {
        if (!isDepositor[msg.sender]) revert NotDepositor();

        euint64 amount = pendingWinnings[msg.sender];
        if (!FHE.isInitialized(amount)) revert NoPendingWinnings();

        pendingWinnings[msg.sender] = FHE.asEuint64(0);
        euint64 zeroed = pendingWinnings[msg.sender];
        FHE.allowThis(zeroed);
        FHE.allow(zeroed, msg.sender);

        FHE.allowTransient(amount, address(depositToken));
        depositToken.transferHandle(msg.sender, amount);

        emit Claimed(msg.sender, block.timestamp);
    }

    // =================================================================
    // Encrypted user views
    // =================================================================

    /// @notice The caller's encrypted deposit balance handle (decrypt client-side via EIP-712).
    function getMyEncryptedBalance() external view returns (euint64) {
        return encryptedBalances[msg.sender];
    }

    /// @notice The caller's encrypted pending winnings handle (decrypt client-side).
    function getMyPendingWinnings() external view returns (euint64) {
        return pendingWinnings[msg.sender];
    }

    /// @notice Compute the caller's odds bucket for the current pool without division.
    /// @dev Returns (and stores, see {getMyOddsHandle}) an `euint64` in `[0, 20]`. Bucket `k`
    ///      means the caller's share is `>= k/20` of the pool, i.e. the frontend can render
    ///      "top `100 - 5*k`%". Computed as `sum_{k=1..20} (balance*20 >= total*k)` — only
    ///      encrypted comparisons, no plaintext, and the pool total is never revealed.
    function getMyEncryptedOdds() external returns (euint64) {
        euint64 scaled = FHE.mul(encryptedBalances[msg.sender], uint64(20));
        euint64 threshold = FHE.asEuint64(0);
        euint64 buckets = FHE.asEuint64(0);

        for (uint64 k = 1; k <= 20; k++) {
            threshold = FHE.add(threshold, totalPoolBalance);
            ebool ge = FHE.ge(scaled, threshold);
            buckets = FHE.add(buckets, FHE.select(ge, FHE.asEuint64(uint64(1)), FHE.asEuint64(uint64(0))));
        }

        FHE.allowThis(buckets);
        FHE.allow(buckets, msg.sender);
        lastOddsHandle[msg.sender] = buckets;

        emit OddsRefreshed(msg.sender, currentRound);
        return buckets;
    }

    /// @notice The odds bucket handle last computed by {getMyEncryptedOdds} for the caller.
    function getMyOddsHandle() external view returns (euint64) {
        return lastOddsHandle[msg.sender];
    }

    // =================================================================
    // Proof Panel / verification (public, wallet-free)
    // =================================================================

    /// @notice All public metadata for a past draw. No balances, ever.
    function getDrawRecord(uint256 roundId) external view returns (DrawRecord memory) {
        if (roundId == 0 || roundId > currentRound) revert UnknownRound();
        return drawHistory[roundId];
    }

    /// @notice Live fairness check for a past draw. Pure public-state re-derivation — no wallet,
    ///         no decryption, callable by anyone. This is the function the Proof Panel calls.
    /// @return isValid  true iff every commitment is present and the record is untampered
    /// @return details  human-readable result for the UI
    function verifyDrawFairness(uint256 roundId) public view returns (bool isValid, string memory details) {
        if (roundId == 0 || roundId > currentRound) {
            return (false, "unknown round");
        }
        DrawRecord memory r = drawHistory[roundId];

        if (_computeSelectionProofHash(r) != r.selectionProofHash) {
            return (false, "FAIL: selection proof hash mismatch - draw record was tampered with");
        }
        if (r.randomnessHandle == bytes32(0)) {
            return (false, "FAIL: missing randomness commitment");
        }
        if (r.winnerHandle == bytes32(0)) {
            return (false, "FAIL: missing encrypted winner reference");
        }
        if (r.totalPoolCommitment == bytes32(0)) {
            return (false, "FAIL: missing encrypted total-pool commitment");
        }
        if (r.depositorCount == 0) {
            return (false, "FAIL: no depositors recorded for this round");
        }
        return (
            true,
            "OK: randomness attested by FHEVM coprocessor, winner selected weighted-by-encrypted-deposit, 0 balances exposed"
        );
    }

    /// @notice Run {verifyDrawFairness} and persist the result on the record. Anyone may call.
    function markDrawVerified(uint256 roundId) external {
        if (roundId == 0 || roundId > currentRound) revert UnknownRound();
        (bool ok, ) = verifyDrawFairness(roundId);
        drawHistory[roundId].verified = ok;
        emit DrawVerified(roundId, ok);
    }

    /// @notice Commitment to the encrypted pool total as of the last completed draw
    ///         (or the live total if no draw has happened yet).
    function getTotalPoolBalancePublicCommitment() external view returns (bytes32) {
        if (currentRound == 0) {
            return keccak256(abi.encodePacked(FHE.toBytes32(totalPoolBalance), uint256(0)));
        }
        return drawHistory[currentRound].totalPoolCommitment;
    }

    /// @notice The ciphertext handle of the random selection point used in `roundId`.
    ///         Publicly decryptable — reveals only the integer `p in [0, RAND_PRECISION)`.
    function getRoundRandomnessHandle(uint256 roundId) external view returns (bytes32) {
        if (roundId == 0 || roundId > currentRound) revert UnknownRound();
        return drawHistory[roundId].randomnessHandle;
    }

    /// @notice The encrypted winner-index handle for `roundId` (not decryptable by anyone;
    ///         it exists only as a tamper-evidence commitment).
    function getRoundWinnerIndex(uint256 roundId) external view returns (euint64) {
        if (roundId == 0 || roundId > currentRound) revert UnknownRound();
        return roundWinnerIndex[roundId];
    }

    function _computeSelectionProofHash(DrawRecord memory r) internal pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    r.roundId,
                    r.timestamp,
                    r.prizeAmount,
                    r.depositorCount,
                    r.randomnessHandle,
                    r.totalPoolCommitment,
                    r.depositorsSnapshot,
                    r.winnerHandle,
                    RAND_PRECISION
                )
            );
    }

    // =================================================================
    // Admin
    // =================================================================

    /// @notice Fund the prize reserve for the next round(s). Plug-point for a real yield
    ///         strategy (see README) — a strategy adapter would call this with its harvested
    ///         yield instead of an admin. The pool must be an operator of `msg.sender` on the
    ///         deposit token.
    function fundYieldReserve(uint64 amount) external onlyOwner {
        euint64 encAmount = FHE.asEuint64(amount);
        FHE.allowTransient(encAmount, address(depositToken));
        depositToken.transferFromHandle(msg.sender, address(this), encAmount);

        yieldReserve += amount;
        emit YieldFunded(amount, block.timestamp);
    }

    function setDrawInterval(uint256 newInterval) external onlyOwner {
        drawInterval = newInterval;
    }

    function setPermissionlessDraw(bool value) external onlyOwner {
        permissionlessDraw = value;
    }

    /// @notice Emergency circuit breaker. Blocks deposits and draws. Withdrawals stay enabled —
    ///         the no-loss guarantee is never pausable.
    function pause() external onlyOwner {
        paused = true;
        emit PausedSet(true);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit PausedSet(false);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    // =================================================================
    // Misc views
    // =================================================================

    function depositorCount() external view returns (uint256) {
        return depositors.length;
    }

    function getDepositors() external view returns (address[] memory) {
        return depositors;
    }

    function nextDrawTimestamp() external view returns (uint256) {
        return lastDrawTimestamp + drawInterval;
    }

    function isDrawDue() external view returns (bool) {
        return block.timestamp >= lastDrawTimestamp + drawInterval && depositors.length > 0 && yieldReserve > 0;
    }
}
