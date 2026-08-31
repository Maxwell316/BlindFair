// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/// @title IConfidentialToken
/// @notice Minimal confidential (ERC-7984-style) token interface used by {BlindFairPool}.
/// @dev Amounts are FHE ciphertext handles (`euint64`) — never plaintext. The two
///      `*Handle` functions move an already-materialised ciphertext handle owned by the
///      caller (used for contract-to-contract integration); `confidentialTransfer` takes a
///      freshly encrypted external input from an EOA.
interface IConfidentialToken {
    /// @notice Transfer `amount` (ciphertext handle) from `msg.sender` to `to`.
    /// @return sent The amount actually transferred (clamped to the sender's balance).
    function transferHandle(address to, euint64 amount) external returns (euint64 sent);

    /// @notice Transfer `amount` (ciphertext handle) from `from` to `to`.
    /// @dev `msg.sender` must be `from` or an approved operator of `from`.
    /// @return sent The amount actually transferred (clamped to `from`'s balance).
    function transferFromHandle(address from, address to, euint64 amount) external returns (euint64 sent);

    /// @notice Transfer a freshly encrypted external amount from `msg.sender` to `to`.
    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64 sent);

    /// @notice Approve `operator` to move the caller's balance until unix time `until`.
    function setOperator(address operator, uint256 until) external;

    /// @notice Returns whether `spender` may move `holder`'s balance right now.
    function isOperator(address holder, address spender) external view returns (bool);

    /// @notice The caller-visible ciphertext handle of `account`'s balance.
    function confidentialBalanceOf(address account) external view returns (euint64);
}
