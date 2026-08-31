// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";

/// @title ConfidentialToken
/// @notice A compact, self-contained ERC-7984-style confidential fungible token used as the
///         BlindFair deposit / prize asset. Balances and transfer amounts are FHE-encrypted
///         end to end — the only plaintext quantity ever exposed is the faucet mint amount
///         (this is a public test token; anyone may mint).
///
/// @dev    Design notes / deviations from a production ERC-7984:
///         - No encrypted allowances: spending by third parties uses time-boxed *operators*
///           (`setOperator`), which is enough for the pool integration and keeps the surface
///           small and auditable for the hackathon build.
///         - `mint` is permissionless and takes a plaintext amount — it is a faucet.
///         - Transfers clamp to the sender's balance via `FHE.select` (never revert on
///           "insufficient funds", never decrypt), returning the amount actually moved.
///         A real deployment should swap this for OpenZeppelin's audited ERC7984
///         implementation from the openzeppelin-confidential-contracts library.
contract ConfidentialToken is IConfidentialToken, ZamaEthereumConfig {
    string public name;
    string public symbol;
    uint8 public constant decimals = 6;

    /// @dev holder => operator => unix timestamp until which the operator is authorised.
    mapping(address => mapping(address => uint256)) public operatorExpiry;

    mapping(address => euint64) private _balances;

    /// @dev No amount is ever emitted — that is the whole point.
    event ConfidentialTransfer(address indexed from, address indexed to);
    event Mint(address indexed to, uint64 amount);
    event OperatorSet(address indexed holder, address indexed operator, uint256 until);

    error NotOperator();

    constructor(string memory name_, string memory symbol_) {
        name = name_;
        symbol = symbol_;
    }

    // ---------------------------------------------------------------------
    // Operators
    // ---------------------------------------------------------------------

    /// @inheritdoc IConfidentialToken
    function setOperator(address operator, uint256 until) external {
        operatorExpiry[msg.sender][operator] = until;
        emit OperatorSet(msg.sender, operator, until);
    }

    /// @inheritdoc IConfidentialToken
    function isOperator(address holder, address spender) public view returns (bool) {
        return spender == holder || operatorExpiry[holder][spender] >= block.timestamp;
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    /// @inheritdoc IConfidentialToken
    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    // ---------------------------------------------------------------------
    // Faucet
    // ---------------------------------------------------------------------

    /// @notice Mint `amount` test tokens to `to`. Permissionless faucet — demo only.
    function mint(address to, uint64 amount) external {
        euint64 newBal = FHE.add(_balances[to], FHE.asEuint64(amount));
        _balances[to] = newBal;
        FHE.allowThis(newBal);
        FHE.allow(newBal, to);
        emit Mint(to, amount);
        emit ConfidentialTransfer(address(0), to);
    }

    // ---------------------------------------------------------------------
    // Transfers
    // ---------------------------------------------------------------------

    /// @inheritdoc IConfidentialToken
    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64) {
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        return _transfer(msg.sender, to, amount);
    }

    /// @inheritdoc IConfidentialToken
    function transferHandle(address to, euint64 amount) external returns (euint64) {
        return _transfer(msg.sender, to, amount);
    }

    /// @inheritdoc IConfidentialToken
    function transferFromHandle(address from, address to, euint64 amount) external returns (euint64) {
        if (!isOperator(from, msg.sender)) revert NotOperator();
        return _transfer(from, to, amount);
    }

    /// @dev Core transfer. Clamps `amount` to `from`'s balance without decrypting anything,
    ///      and returns the ciphertext handle of the amount actually moved.
    function _transfer(address from, address to, euint64 amount) internal returns (euint64 sent) {
        euint64 fromBal = _balances[from];

        ebool canSend = FHE.le(amount, fromBal);
        sent = FHE.select(canSend, amount, FHE.asEuint64(0));

        euint64 newFrom = FHE.sub(fromBal, sent);
        euint64 newTo = FHE.add(_balances[to], sent);
        _balances[from] = newFrom;
        _balances[to] = newTo;

        // Persist ACL grants so both parties can user-decrypt their new balances,
        // and so this contract can keep operating on them in future transactions.
        FHE.allowThis(newFrom);
        FHE.allow(newFrom, from);
        FHE.allowThis(newTo);
        FHE.allow(newTo, to);

        // The caller (e.g. the pool) needs to keep chaining the returned handle.
        FHE.allowThis(sent);
        FHE.allow(sent, msg.sender);
        FHE.allow(sent, from);
        FHE.allow(sent, to);

        emit ConfidentialTransfer(from, to);
    }
}
