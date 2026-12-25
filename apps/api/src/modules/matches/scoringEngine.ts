import type { MatchFormat } from "@krikbuzz/shared-types";

export interface DeliveryForScoring {
  innings: number;
  overNumber: number;
  ballNumber: number;
  battingTeamId: string;
  batterId: string | null;
  bowlerId: string | null;
  runs: number; // runs off the bat
  extras: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty: number;
  totalRuns: number;
  wicket: boolean;
  dismissalType: string | null;
  dismissedBatterId: string | null;
  isLegalDelivery: boolean;
}

export interface ComputedBatterStats {
  playerId: string;
  battingOrder: number;
  runs: number;
  balls: number; // legal balls faced (excludes wides)
  fours: number;
  sixes: number;
  strikeRate: number | null;
  isOut: boolean;
  dismissalText: string | null;
}

export interface ComputedBowlerStats {
  playerId: string;
  legalBalls: number;
  oversDisplay: string;
  maidens: number;
  runs: number; // bat + wides + no-balls (excludes byes/leg-byes/penalty)
  wickets: number; // excludes run out, retired out, timed out, obstructing field
  economy: number | null;
  wides: number;
  noBalls: number;
}

export interface ComputedInningsSummary {
  inningsNumber: number;
  battingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  runRate: number | null;
  extrasTotal: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
  batters: ComputedBatterStats[];
  bowlers: ComputedBowlerStats[];
  fallOfWickets: Array<{
    wicketNumber: number;
    score: number;
    overBall: string;
    batterId: string | null;
    dismissalType: string | null;
  }>;
}

const NON_BOWLER_DISMISSALS = new Set([
  "run out",
  "run_out",
  "runout",
  "retired hurt",
  "retired out",
  "retired_out",
  "timed out",
  "timed_out",
  "obstructing the field",
  "handled the ball",
]);

const NON_WICKET_DISMISSALS = new Set(["retired hurt", "retired_hurt"]);

export function getDefaultMaxOvers(format: MatchFormat): number | null {
  switch (format) {
    case "T10":
      return 10;
    case "T20":
      return 20;
    case "ODI":
      return 50;
    case "TEST":
      return null;
    default:
      return null;
  }
}

export function isLegalDeliveryFromExtras(wides: number, noBalls: number): boolean {
  return wides === 0 && noBalls === 0;
}

export function formatOversFromLegalBalls(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInCurrentOver = safeBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number | null {
  if (legalBalls <= 0) return null;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateRequiredRunRate(
  targetRuns: number | null,
  currentRuns: number,
  legalBallsBowled: number,
  maxOversPerInnings: number | null,
): { requiredRunRate: number | null; remainingRuns: number | null; remainingLegalBalls: number | null } {
  if (targetRuns === null || maxOversPerInnings === null) {
    return { requiredRunRate: null, remainingRuns: null, remainingLegalBalls: null };
  }
  const totalLegalBalls = maxOversPerInnings * 6;
  const remainingRuns = Math.max(0, targetRuns - currentRuns);
  const remainingLegalBalls = Math.max(0, totalLegalBalls - legalBallsBowled);

  if (remainingRuns === 0) {
    return { requiredRunRate: 0, remainingRuns: 0, remainingLegalBalls };
  }
  if (remainingLegalBalls <= 0) {
    return { requiredRunRate: null, remainingRuns, remainingLegalBalls: 0 };
  }
  return {
    requiredRunRate: Number(((remainingRuns * 6) / remainingLegalBalls).toFixed(2)),
    remainingRuns,
    remainingLegalBalls,
  };
}

export function isBowlerCreditedWicket(dismissalType: string | null): boolean {
  if (!dismissalType) return true;
  return !NON_BOWLER_DISMISSALS.has(dismissalType.trim().toLowerCase());
}

export function countsAsTeamWicket(wicket: boolean, dismissalType: string | null): boolean {
  if (!wicket) return false;
  if (!dismissalType) return true;
  return !NON_WICKET_DISMISSALS.has(dismissalType.trim().toLowerCase());
}

export function computeInningsScore(
  inningsNumber: number,
  battingTeamId: string,
  deliveries: DeliveryForScoring[],
): ComputedInningsSummary {
  const ordered = [...deliveries].filter((d) => d.innings === inningsNumber);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;
  let penalties = 0;

  const batterMap = new Map<string, ComputedBatterStats>();
  const bowlerMap = new Map<string, ComputedBowlerStats>();
  const bowlerOverRuns = new Map<string, Map<number, { runs: number; legalBalls: number }>>();
  const fallOfWickets: ComputedInningsSummary["fallOfWickets"] = [];
  let battingOrderCounter = 1;

  for (const d of ordered) {
    const computedTotal = d.totalRuns || d.runs + d.extras;
    runs += computedTotal;
    wides += d.wides;
    noBalls += d.noBalls;
    byes += d.byes;
    legByes += d.legByes;
    penalties += d.penalty;

    const legal = d.isLegalDelivery && isLegalDeliveryFromExtras(d.wides, d.noBalls);
    if (legal) {
      legalBalls += 1;
    }

    // Batting stats
    if (d.batterId) {
      let batter = batterMap.get(d.batterId);
      if (!batter) {
        batter = {
          playerId: d.batterId,
          battingOrder: battingOrderCounter++,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: null,
          isOut: false,
          dismissalText: null,
        };
        batterMap.set(d.batterId, batter);
      }
      // Wides do NOT count as a ball faced by the batter; no-balls DO count as a ball faced
      if (d.wides === 0) {
        batter.balls += 1;
      }
      batter.runs += d.runs;
      if (d.runs === 4 && d.byes === 0 && d.legByes === 0 && d.wides === 0) {
        batter.fours += 1;
      } else if (d.runs === 6 && d.byes === 0 && d.legByes === 0 && d.wides === 0) {
        batter.sixes += 1;
      }
      batter.strikeRate = batter.balls > 0 ? Number(((batter.runs / batter.balls) * 100).toFixed(2)) : null;
    }

    // Bowling stats
    if (d.bowlerId) {
      let bowler = bowlerMap.get(d.bowlerId);
      if (!bowler) {
        bowler = {
          playerId: d.bowlerId,
          legalBalls: 0,
          oversDisplay: "0.0",
          maidens: 0,
          runs: 0,
          wickets: 0,
          economy: null,
          wides: 0,
          noBalls: 0,
        };
        bowlerMap.set(d.bowlerId, bowler);
      }
      const concededByBowler = d.runs + d.wides + d.noBalls;
      bowler.runs += concededByBowler;
      bowler.wides += d.wides;
      bowler.noBalls += d.noBalls;
      if (legal) {
        bowler.legalBalls += 1;
      }
      if (countsAsTeamWicket(d.wicket, d.dismissalType) && isBowlerCreditedWicket(d.dismissalType)) {
        bowler.wickets += 1;
      }
      bowler.oversDisplay = formatOversFromLegalBalls(bowler.legalBalls);
      bowler.economy = calculateRunRate(bowler.runs, bowler.legalBalls);

      let perOver = bowlerOverRuns.get(d.bowlerId);
      if (!perOver) {
        perOver = new Map();
        bowlerOverRuns.set(d.bowlerId, perOver);
      }
      const overEntry = perOver.get(d.overNumber) ?? { runs: 0, legalBalls: 0 };
      overEntry.runs += concededByBowler;
      if (legal) overEntry.legalBalls += 1;
      perOver.set(d.overNumber, overEntry);
    }

    // Wicket handling
    if (countsAsTeamWicket(d.wicket, d.dismissalType)) {
      wickets += 1;
      const outId = d.dismissedBatterId ?? d.batterId;
      if (outId) {
        const outBatter = batterMap.get(outId);
        if (outBatter) {
          outBatter.isOut = true;
          outBatter.dismissalText = d.dismissalType ?? "out";
        }
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        overBall: formatOversFromLegalBalls(legalBalls),
        batterId: outId,
        dismissalType: d.dismissalType,
      });
    }
  }

  // Maiden overs per bowler
  for (const [bowlerId, perOver] of bowlerOverRuns.entries()) {
    const bowler = bowlerMap.get(bowlerId);
    if (!bowler) continue;
    let maidens = 0;
    for (const overStat of perOver.values()) {
      if (overStat.legalBalls === 6 && overStat.runs === 0) {
        maidens += 1;
      }
    }
    bowler.maidens = maidens;
  }

  const extrasTotal = wides + noBalls + byes + legByes + penalties;

  return {
    inningsNumber,
    battingTeamId,
    runs,
    wickets,
    legalBalls,
    oversDisplay: formatOversFromLegalBalls(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    extrasTotal,
    wides,
    noBalls,
    byes,
    legByes,
    penalties,
    batters: [...batterMap.values()].sort((a, b) => a.battingOrder - b.battingOrder),
    bowlers: [...bowlerMap.values()],
    fallOfWickets,
  };
}

export function reconcileWithProviderScore(
  computed: { runs: number; wickets: number; oversDisplay: string },
  provider: { runs: number | null; wickets: number | null; overs: string | null },
): { reconciled: boolean; note: string | null } {
  const diffs: string[] = [];
  if (provider.runs !== null && provider.runs !== computed.runs) {
    diffs.push(`runs mismatch (computed=${computed.runs}, provider=${provider.runs})`);
  }
  if (provider.wickets !== null && provider.wickets !== computed.wickets) {
    diffs.push(`wickets mismatch (computed=${computed.wickets}, provider=${provider.wickets})`);
  }
  if (provider.overs !== null && normalizeOvers(provider.overs) !== normalizeOvers(computed.oversDisplay)) {
    diffs.push(`overs mismatch (computed=${computed.oversDisplay}, provider=${provider.overs})`);
  }
  if (diffs.length === 0) {
    return { reconciled: true, note: null };
  }
  return {
    reconciled: false,
    note: `Reconciliation discrepancy detected: ${diffs.join("; ")}`,
  };
}

function normalizeOvers(overs: string): string {
  const trimmed = overs.trim();
  if (!trimmed.includes(".")) return `${trimmed}.0`;
  return trimmed;
}
