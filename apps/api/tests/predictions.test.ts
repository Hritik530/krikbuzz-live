import { describe, expect, it } from "vitest";
import {
  calculatePredictionPoints,
  canSubmitPredictionForOver,
  runsToPredictionBucket,
} from "../src/modules/predictions/predictionRules.js";

describe("Prediction Rules", () => {
  it("maps runs to exact buckets", () => {
    expect(runsToPredictionBucket(0)).toBe("0-5");
    expect(runsToPredictionBucket(5)).toBe("0-5");
    expect(runsToPredictionBucket(6)).toBe("6-10");
    expect(runsToPredictionBucket(10)).toBe("6-10");
    expect(runsToPredictionBucket(11)).toBe("11+");
    expect(runsToPredictionBucket(24)).toBe("11+");
  });

  it("awards 10 points for exact bucket, 3 for adjacent, 0 otherwise", () => {
    expect(calculatePredictionPoints("0-5", "0-5")).toBe(10);
    expect(calculatePredictionPoints("6-10", "6-10")).toBe(10);
    expect(calculatePredictionPoints("11+", "11+")).toBe(10);

    expect(calculatePredictionPoints("0-5", "6-10")).toBe(3);
    expect(calculatePredictionPoints("6-10", "0-5")).toBe(3);
    expect(calculatePredictionPoints("6-10", "11+")).toBe(3);
    expect(calculatePredictionPoints("11+", "6-10")).toBe(3);

    expect(calculatePredictionPoints("0-5", "11+")).toBe(0);
    expect(calculatePredictionPoints("11+", "0-5")).toBe(0);
  });

  it("locks predictions once an over has started or innings has passed", () => {
    // Predicting over 5 when 2 overs (12 balls) are done -> allowed
    expect(canSubmitPredictionForOver(1, 5, 1, 12, false).allowed).toBe(true);
    // Predicting over 3 when ball 1 of over 3 already exists -> locked
    expect(canSubmitPredictionForOver(1, 3, 1, 12, true).allowed).toBe(false);
    // Predicting over 2 when 13 legal balls bowled -> locked
    expect(canSubmitPredictionForOver(1, 2, 1, 13, false).allowed).toBe(false);
    // Predicting innings 1 during innings 2 -> locked
    expect(canSubmitPredictionForOver(1, 19, 2, 120, false).allowed).toBe(false);
  });
});
