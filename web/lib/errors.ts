import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";

/** Plain-English copy for every custom error the pool / token can revert with. */
const REVERT_COPY: Record<string, string> = {
  IsPaused: "The pool is paused. Deposits and draws are on hold — withdrawals still work.",
  NoDrawDue: "The next draw isn't due yet. Check the countdown.",
  NoDepositors: "No one is in the pool this round, so there's nothing to draw.",
  NoYield: "The prize reserve is empty. It needs funding before a draw can run.",
  NotDepositor: "This wallet has never deposited, so it has nothing to claim.",
  NoPendingWinnings: "This wallet has no winnings waiting to be claimed.",
  DrawNotPermissionless: "Only the pool admin can trigger the draw on this deployment.",
  NotOwner: "That action is restricted to the pool admin.",
  NotOperator: "The pool isn't approved to move your bfUSD yet. Approve it and retry.",
  UnknownRound: "That round doesn't exist yet.",
  ZeroAddress: "Invalid address.",
  SenderNotAllowedToUseHandle:
    "Your wallet isn't authorized to decrypt this value. Refresh and try again.",
  ZamaProtocolUnsupported: "The Zama FHEVM coprocessor isn't available on this network.",
};

export type FriendlyError = {
  title: string;
  detail?: string;
  /** true when the user dismissed the wallet prompt — not really a failure. */
  rejected: boolean;
};

export function toFriendlyError(err: unknown): FriendlyError {
  if (err instanceof BaseError) {
    const rejected = err.walk((e) => e instanceof UserRejectedRequestError);
    if (rejected) {
      return { title: "Request cancelled", detail: "You dismissed the wallet prompt.", rejected: true };
    }

    const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError) as
      | ContractFunctionRevertedError
      | null;
    if (reverted) {
      const name = reverted.data?.errorName ?? reverted.reason ?? "";
      if (name && REVERT_COPY[name]) {
        return { title: "Transaction can't go through", detail: REVERT_COPY[name], rejected: false };
      }
      if (reverted.reason) {
        return { title: "Transaction reverted", detail: reverted.reason, rejected: false };
      }
    }

    if (/insufficient funds/i.test(err.message)) {
      return {
        title: "Not enough Sepolia ETH",
        detail: "You need a little test ETH to pay gas. Grab some from a Sepolia faucet.",
        rejected: false,
      };
    }

    return { title: "Something went wrong", detail: err.shortMessage, rejected: false };
  }

  if (err instanceof Error) {
    if (/rejected|denied/i.test(err.message)) {
      return { title: "Request cancelled", rejected: true };
    }
    return { title: "Something went wrong", detail: err.message, rejected: false };
  }

  return { title: "Something went wrong", rejected: false };
}
