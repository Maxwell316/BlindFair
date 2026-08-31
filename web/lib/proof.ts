import { encodeAbiParameters, keccak256 } from "viem";
import { RAND_PRECISION } from "./contracts/meta";
import type { DrawRecord } from "./hooks/useDraws";

/**
 * Independently re-derive `selectionProofHash` from the public draw record — the exact
 * `keccak256(abi.encode(...))` the contract computes in `_computeSelectionProofHash`.
 * Runs entirely in the browser; no RPC, no wallet. If this matches the stored hash, the
 * record's binding fields (randomness, pool commitment, depositor snapshot, winner
 * handle, precision) are exactly what the draw transaction wrote.
 */
export function recomputeSelectionProofHash(draw: DrawRecord): `0x${string}` {
  const encoded = encodeAbiParameters(
    [
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "bytes32" },
      { type: "bytes32" },
      { type: "bytes32" },
      { type: "bytes32" },
      { type: "uint64" },
    ],
    [
      BigInt(draw.roundId),
      BigInt(draw.timestamp),
      draw.prizeAmount,
      BigInt(draw.depositorCount),
      draw.randomnessHandle,
      draw.totalPoolCommitment,
      draw.depositorsSnapshot,
      draw.winnerHandle,
      RAND_PRECISION,
    ],
  );
  return keccak256(encoded);
}

export const ZERO32 = "0x0000000000000000000000000000000000000000000000000000000000000000";
