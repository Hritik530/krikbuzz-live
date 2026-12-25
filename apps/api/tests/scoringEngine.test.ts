import { describe, expect, it } from "vitest";
import {
  calculateRequiredRunRate,
  calculateRunRate,
  computeInningsScore,
  formatOversFromLegalBalls,
  reconcileWithProviderScore,
  type DeliveryForScoring,
} from "../src/modules/matches/scoringEngine.js";

function makeDelivery(overrides: Partial<DeliveryForScoring> = {}): DeliveryForScoring {
  return {
    innings: 1,
    overNumber: 0,
    ballNumber: 1,
    battingTeamId: "team-a",
    batterId: "batter-1",
    bowlerId: "bowler-1",
    runs: 0,
    extras: 0,
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    penalty: 0,
    totalRuns: 0,
    wicket: false,
    dismissalType: null,
    dismissedBatterId: null,
    isLegalDelivery: true,
    ...overrides,
  };
}

describe("Cricket Scoring Engine", () => {
  it("calculates overs from legal deliveries only (wides and no-balls excluded)", () => {
    const deliveries: DeliveryForScoring[] = [
      makeDelivery({ ballNumber: 1, runs: 1, totalRuns: 1 }),
      makeDelivery({ ballNumber: 2, extras: 1, wides: 1, totalRuns: 1, isLegalDelivery: false }),
      makeDelivery({ ballNumber: 3, runs: 4, totalRuns: 4 }),
      makeDelivery({ ballNumber: 4, runs: 1, extras: 1, noBalls: 1, totalRuns: 2, isLegalDelivery: false }),
      makeDelivery({ ballNumber: 5, extras: 2, byes: 2, totalRuns: 2 }),
      makeDelivery({ ballNumber: 6, extras: 1, legByes: 1, totalRuns: 1 }),
      makeDelivery({ ballNumber: 7, runs: 6, totalRuns: 6 }),
      makeDelivery({ ballNumber: 8, runs: 0, totalRuns: 0 }),
    ];

    const summary = computeInningsScore(1, "team-a", deliveries);
    expect(summary.legalBalls).toBe(6);
    expect(summary.oversDisplay).toBe("1.0");
    expect(summary.runs).toBe(17);
    expect(summary.wides).toBe(1);
    expect(summary.noBalls).toBe(1);
    expect(summary.byes).toBe(2);
    expect(summary.legByes).toBe(1);
    expect(summary.extrasTotal).toBe(5);
    expect(summary.runRate).toBe(17);

    // Batter faced 7 balls (wide excluded, no-ball included), scored 1+4+1+6 = 12 runs
    const batter = summary.batters.find((b) => b.playerId === "batter-1")!;
    expect(batter.runs).toBe(12);
    expect(batter.balls).toBe(7);
    expect(batter.fours).toBe(1);
    expect(batter.sixes).toBe(1);

    // Bowler concedes bat + wides + no-balls = 12 + 1 + 1 = 14 (byes/leg-byes excluded)
    const bowler = summary.bowlers.find((b) => b.playerId === "bowler-1")!;
    expect(bowler.runs).toBe(14);
    expect(bowler.legalBalls).toBe(6);
    expect(bowler.oversDisplay).toBe("1.0");
  });

  it("handles wickets and does not credit bowler for run out", () => {
    const deliveries: DeliveryForScoring[] = [
      makeDelivery({ ballNumber: 1, wicket: true, dismissalType: "caught", dismissedBatterId: "batter-1" }),
      makeDelivery({ ballNumber: 2, batterId: "batter-2", wicket: true, dismissalType: "run out", dismissedBatterId: "batter-2" }),
      makeDelivery({ ballNumber: 3, batterId: "batter-3", wicket: true, dismissalType: "retired hurt", dismissedBatterId: "batter-3" }),
    ];

    const summary = computeInningsScore(1, "team-a", deliveries);
    // retired hurt is NOT a team wicket
    expect(summary.wickets).toBe(2);
    const bowler = summary.bowlers.find((b) => b.playerId === "bowler-1")!;
    // only caught is credited to bowler
    expect(bowler.wickets).toBe(1);
  });

  it("counts maiden overs accurately", () => {
    const deliveries = Array.from({ length: 6 }, (_, i) => makeDelivery({ ballNumber: i + 1, runs: 0, totalRuns: 0 }));
    const summary = computeInningsScore(1, "team-a", deliveries);
    expect(summary.bowlers[0].maidens).toBe(1);
    expect(summary.oversDisplay).toBe("1.0");
  });

  it("calculates run rates and required run rates properly", () => {
    expect(formatOversFromLegalBalls(11)).toBe("1.5");
    expect(calculateRunRate(45, 30)).toBe(9);
    expect(calculateRunRate(0, 0)).toBeNull();

    const rrr = calculateRequiredRunRate(180, 120, 90, 20);
    expect(rrr.remainingRuns).toBe(60);
    expect(rrr.remainingLegalBalls).toBe(30);
    expect(rrr.requiredRunRate).toBe(12);
  });

  it("flags discrepancies when reconciling with provider totals", () => {
    const ok = reconcileWithProviderScore(
      { runs: 100, wickets: 3, oversDisplay: "12.4" },
      { runs: 100, wickets: 3, overs: "12.4" },
    );
    expect(ok.reconciled).toBe(true);

    const mismatch = reconcileWithProviderScore(
      { runs: 100, wickets: 3, oversDisplay: "12.4" },
      { runs: 104, wickets: 3, overs: "12.4" },
    );
    expect(mismatch.reconciled).toBe(false);
    expect(mismatch.note).toContain("runs mismatch");
  });
});
