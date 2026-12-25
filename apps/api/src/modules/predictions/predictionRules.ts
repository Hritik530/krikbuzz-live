import type { PredictionBucketApi } from "@krikbuzz/shared-types";

const BUCKET_ORDER: PredictionBucketApi[] = ["0-5", "6-10", "11+"];

export function runsToPredictionBucket(runs: number): PredictionBucketApi {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function calculatePredictionPoints(
  predicted: PredictionBucketApi,
  actual: PredictionBucketApi,
): number {
  const pIdx = BUCKET_ORDER.indexOf(predicted);
  const aIdx = BUCKET_ORDER.indexOf(actual);
  if (pIdx === -1 || aIdx === -1) return 0;
  const distance = Math.abs(pIdx - aIdx);
  if (distance === 0) return 10; // Exact bucket
  if (distance === 1) return 3; // Adjacent bucket
  return 0;
}

/**
 * A prediction for 1-indexed over N (e.g. over 10) must be submitted BEFORE over N begins.
 * Over N begins once (N - 1) * 6 legal balls have been bowled in that innings.
 * Therefore, over N is locked when legalBallsInInnings >= (N - 1) * 6 (or if any delivery in overNumber N-1 already exists).
 */
export function isPredictionLocked(
  requestedOver: number,
  legalBallsInInnings: number,
  hasAnyDeliveryInTargetOver: boolean,
): boolean {
  if (hasAnyDeliveryInTargetOver) return true;
  const overStartLegalBalls = (requestedOver - 1) * 6;
  return legalBallsInInnings >= overStartLegalBalls && requestedOver <= Math.floor(legalBallsInInnings / 6) + 1 && legalBallsInInnings > 0;
}

/**
 * Strict lock check: cannot predict over N once (N-1) overs are completed and ball 1 of over N is bowled,
 * or any past over where legalBallsInInnings > (N - 1) * 6.
 */
export function canSubmitPredictionForOver(
  targetInnings: number,
  targetOver: number,
  currentInnings: number,
  legalBallsInTargetInnings: number,
  hasAnyDeliveryInTargetOver: boolean,
): { allowed: boolean; reason?: string } {
  if (targetInnings < currentInnings) {
    return { allowed: false, reason: "This innings has already been completed." };
  }
  if (hasAnyDeliveryInTargetOver) {
    return { allowed: false, reason: `Over ${targetOver} has already started and predictions are locked.` };
  }
  if (legalBallsInTargetInnings > (targetOver - 1) * 6) {
    return { allowed: false, reason: `Over ${targetOver} has already started or finished.` };
  }
  return { allowed: true };
}
