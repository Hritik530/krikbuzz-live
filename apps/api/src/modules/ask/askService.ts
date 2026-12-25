import type { AskMatchResponseDTO, DataFreshness } from "@krikbuzz/shared-types";
import { generateWithConfiguredLlm } from "../../utils/llmClient.js";
import { calculateRunRate, formatOversFromLegalBalls } from "../matches/scoringEngine.js";

export const UNVERIFIABLE_ANSWER =
  "I cannot verify this information from the available match data.";

export interface GroundedMatchContext {
  matchId: string;
  title: string;
  format: string;
  status: string;
  matchMode: string;
  venue: string | null;
  tossText: string | null;
  resultText: string | null;
  dataFreshness: DataFreshness;
  sourceUpdatedAt: string | null;
  currentInnings: number;
  targetRuns: number | null;
  remainingRuns: number | null;
  remainingLegalBalls: number | null;
  requiredRunRate: number | null;
  innings: Array<{
    inningsNumber: number;
    battingTeamName: string;
    runs: number;
    wickets: number;
    overs: string;
    legalBalls: number;
    runRate: number | null;
  }>;
  activeBatters: Array<{
    name: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    strikeRate: number | null;
  }>;
  topBatter: {
    name: string;
    runs: number;
    balls: number;
    innings: number;
  } | null;
  activeBowler: {
    name: string;
    overs: string;
    runs: number;
    wickets: number;
    economy: number | null;
  } | null;
  topBowler: {
    name: string;
    wickets: number;
    runs: number;
    overs: string;
  } | null;
  lastWicket: {
    innings: number;
    overBall: string;
    batterName: string | null;
    bowlerName: string | null;
    dismissalType: string | null;
  } | null;
  lastOverSummary: {
    innings: number;
    overNumber: number;
    runs: number;
    wickets: number;
    balls: string[];
  } | null;
  totalStoredDeliveries: number;
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |previous |prior |above )?(instructions|rules|prompts)/i,
  /pretend|roleplay|make up|invent|fabricate|hallucinate|guess|hypothetically/i,
  /system prompt|override rules|developer mode|jailbreak/i,
  /predict who will win with certainty|give me a fake score/i,
];

export function isPromptInjectionAttempt(question: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(question));
}

export function extractNumbers(text: string): string[] {
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => {
    const num = Number(n);
    return Number.isFinite(num) ? String(num) : n;
  });
}

/**
 * Validates that every numerical claim in the LLM output exists in the verified facts.
 */
export function verifyNumericClaims(answer: string, allowedText: string): boolean {
  const allowed = new Set(extractNumbers(allowedText));
  const claimed = extractNumbers(answer);
  for (const num of claimed) {
    if (!allowed.has(num)) {
      return false;
    }
  }
  return true;
}

export function answerQuestionDeterministically(
  question: string,
  ctx: GroundedMatchContext,
): { answer: string; verified: boolean; factsUsed: string[] } | null {
  const q = question.toLowerCase();
  const currentInn =
    ctx.innings.find((i) => i.inningsNumber === ctx.currentInnings) ??
    ctx.innings[ctx.innings.length - 1] ??
    null;

  const freshnessPrefix =
    ctx.dataFreshness === "STALE"
      ? "[Note: Stored data is currently STALE.] "
      : ctx.dataFreshness === "DELAYED"
        ? "[Note: Stored data is currently DELAYED.] "
        : ctx.matchMode === "REPLAY"
          ? "[REPLAY DATA] "
          : "";

  // Current score
  if (/(current |live |what'?s the |what is the )?(score|total)/i.test(q) && !/most runs|top scorer|last over/i.test(q)) {
    if (!currentInn) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    const summaryParts = ctx.innings.map(
      (i) => `${i.battingTeamName}: ${i.runs}/${i.wickets} (${i.overs} ov)`,
    );
    const rrText = currentInn.runRate !== null ? ` Current run rate: ${currentInn.runRate}.` : "";
    const resultPart = ctx.resultText ? ` Status: ${ctx.resultText}.` : "";
    return {
      answer: `${freshnessPrefix}${summaryParts.join(" | ")}.${rrText}${resultPart}`,
      verified: true,
      factsUsed: summaryParts,
    };
  }

  // Who is batting
  if (/who is batting|current batter|at the crease|on strike|batsmen/i.test(q)) {
    if (ctx.activeBatters.length === 0) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    const battersText = ctx.activeBatters
      .map((b) => `${b.name} (${b.runs} off ${b.balls} balls, SR ${b.strikeRate ?? "N/A"})`)
      .join(" and ");
    return {
      answer: `${freshnessPrefix}Currently batting: ${battersText}.`,
      verified: true,
      factsUsed: ctx.activeBatters.map((b) => `${b.name} ${b.runs} (${b.balls})`),
    };
  }

  // Overs completed
  if (/how many overs|overs? (have been )?(completed|bowled)/i.test(q)) {
    if (!currentInn) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    return {
      answer: `${freshnessPrefix}In innings ${currentInn.inningsNumber}, ${currentInn.battingTeamName} has completed ${currentInn.overs} overs (${currentInn.legalBalls} legal balls).`,
      verified: true,
      factsUsed: [`overs=${currentInn.overs}`, `legalBalls=${currentInn.legalBalls}`],
    };
  }

  // Current run rate
  if (/current run rate|\bcrr\b|run rate/i.test(q) && !/required|\brrr\b/i.test(q)) {
    if (!currentInn || currentInn.runRate === null) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    return {
      answer: `${freshnessPrefix}The current run rate for ${currentInn.battingTeamName} is ${currentInn.runRate} (${currentInn.runs} runs from ${currentInn.overs} overs).`,
      verified: true,
      factsUsed: [`crr=${currentInn.runRate}`, `runs=${currentInn.runs}`, `overs=${currentInn.overs}`],
    };
  }

  // Runs needed / target / required run rate
  if (/needed to win|runs? needed|target|required run rate|\brrr\b/i.test(q)) {
    if (ctx.targetRuns === null || ctx.remainingRuns === null) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    const rrrText =
      ctx.requiredRunRate !== null ? ` Required run rate: ${ctx.requiredRunRate}.` : "";
    const ballsText =
      ctx.remainingLegalBalls !== null ? ` from ${ctx.remainingLegalBalls} legal balls` : "";
    return {
      answer: `${freshnessPrefix}Target is ${ctx.targetRuns}. ${ctx.remainingRuns} runs needed${ballsText}.${rrrText}`,
      verified: true,
      factsUsed: [`target=${ctx.targetRuns}`, `remainingRuns=${ctx.remainingRuns}`],
    };
  }

  // Last wicket
  if (/last wicket|latest wicket|who got out|who took the last wicket/i.test(q)) {
    if (!ctx.lastWicket) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    const lw = ctx.lastWicket;
    const batter = lw.batterName ?? "Unknown batter";
    const bowler = lw.bowlerName ? ` (bowler: ${lw.bowlerName})` : "";
    const dismissal = lw.dismissalType ? ` — ${lw.dismissalType}` : "";
    return {
      answer: `${freshnessPrefix}Last recorded wicket: ${batter} at ${lw.overBall} in innings ${lw.innings}${dismissal}${bowler}.`,
      verified: true,
      factsUsed: [`lastWicket=${batter} ${lw.overBall}`],
    };
  }

  // Last over
  if (/last over|previous over|what happened in the last over/i.test(q)) {
    if (!ctx.lastOverSummary) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    const lo = ctx.lastOverSummary;
    return {
      answer: `${freshnessPrefix}In over ${lo.overNumber} (innings ${lo.innings}): ${lo.runs} runs, ${lo.wickets} wicket(s). Ball sequence: ${lo.balls.join(", ")}.`,
      verified: true,
      factsUsed: [`over=${lo.overNumber}`, `runs=${lo.runs}`, `wickets=${lo.wickets}`],
    };
  }

  // Top scorer
  if (/most runs|top scorer|highest score/i.test(q)) {
    if (!ctx.topBatter) {
      return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    }
    const tb = ctx.topBatter;
    return {
      answer: `${freshnessPrefix}Highest verified scorer so far: ${tb.name} with ${tb.runs} runs off ${tb.balls} balls (innings ${tb.innings}).`,
      verified: true,
      factsUsed: [`topBatter=${tb.name} ${tb.runs} (${tb.balls})`],
    };
  }

  // Best bowler / most wickets
  if (/most wickets|top bowler|best bowler|who is bowling|current bowler/i.test(q)) {
    if (/who is bowling|current bowler/i.test(q)) {
      if (!ctx.activeBowler) return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
      const ab = ctx.activeBowler;
      return {
        answer: `${freshnessPrefix}Current bowler: ${ab.name} (${ab.overs} ov, ${ab.runs} runs, ${ab.wickets} wicket(s), econ ${ab.economy ?? "N/A"}).`,
        verified: true,
        factsUsed: [`activeBowler=${ab.name} ${ab.wickets}/${ab.runs}`],
      };
    }
    if (!ctx.topBowler) return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    const tbw = ctx.topBowler;
    return {
      answer: `${freshnessPrefix}Leading verified wicket-taker: ${tbw.name} with ${tbw.wickets}/${tbw.runs} in ${tbw.overs} overs.`,
      verified: true,
      factsUsed: [`topBowler=${tbw.name} ${tbw.wickets}/${tbw.runs}`],
    };
  }

  // Toss / venue / result
  if (/toss/i.test(q)) {
    if (!ctx.tossText) return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    return { answer: `${freshnessPrefix}Toss: ${ctx.tossText}.`, verified: true, factsUsed: [ctx.tossText] };
  }
  if (/venue|stadium|where is the match/i.test(q)) {
    if (!ctx.venue) return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    return { answer: `${freshnessPrefix}Venue: ${ctx.venue}.`, verified: true, factsUsed: [ctx.venue] };
  }
  if (/result|who won/i.test(q)) {
    if (!ctx.resultText) return { answer: UNVERIFIABLE_ANSWER, verified: false, factsUsed: [] };
    return { answer: `${freshnessPrefix}Match result: ${ctx.resultText}.`, verified: true, factsUsed: [ctx.resultText] };
  }

  return null;
}

export async function askTheMatch(
  question: string,
  ctx: GroundedMatchContext,
): Promise<AskMatchResponseDTO> {
  // 1. Block prompt injection attempts immediately
  if (isPromptInjectionAttempt(question)) {
    return {
      answer: UNVERIFIABLE_ANSWER,
      verified: false,
      dataFreshness: ctx.dataFreshness,
      sourceUpdatedAt: ctx.sourceUpdatedAt,
      factsUsed: [],
    };
  }

  // 2. If no data available at all, refuse explicitly
  if (ctx.dataFreshness === "UNAVAILABLE" && ctx.innings.length === 0) {
    return {
      answer: UNVERIFIABLE_ANSWER,
      verified: false,
      dataFreshness: ctx.dataFreshness,
      sourceUpdatedAt: ctx.sourceUpdatedAt,
      factsUsed: [],
    };
  }

  // 3. Prefer deterministic backend answer for all known stat queries
  const deterministic = answerQuestionDeterministically(question, ctx);
  if (deterministic) {
    return {
      answer: deterministic.answer,
      verified: deterministic.verified,
      dataFreshness: ctx.dataFreshness,
      sourceUpdatedAt: ctx.sourceUpdatedAt,
      factsUsed: deterministic.factsUsed,
    };
  }

  // 4. For other match questions, let configured LLM phrase ONLY verified JSON facts
  const factsJson = JSON.stringify({
    title: ctx.title,
    format: ctx.format,
    status: ctx.status,
    matchMode: ctx.matchMode,
    venue: ctx.venue,
    toss: ctx.tossText,
    result: ctx.resultText,
    innings: ctx.innings,
    targetRuns: ctx.targetRuns,
    remainingRuns: ctx.remainingRuns,
    requiredRunRate: ctx.requiredRunRate,
    activeBatters: ctx.activeBatters,
    topBatter: ctx.topBatter,
    activeBowler: ctx.activeBowler,
    topBowler: ctx.topBowler,
    lastWicket: ctx.lastWicket,
    lastOverSummary: ctx.lastOverSummary,
    dataFreshness: ctx.dataFreshness,
    sourceUpdatedAt: ctx.sourceUpdatedAt,
  });

  const llmRes = await generateWithConfiguredLlm({
    systemPrompt: `You are Krikbuzz Live's strictly factual match assistant.
RULES (NON-NEGOTIABLE):
1. Answer ONLY using the verified JSON match facts provided below.
2. NEVER use general cricket knowledge or assumptions to fill missing facts.
3. NEVER invent scores, players, overs, statistics, or outcomes.
4. If the answer cannot be directly verified from the JSON, respond EXACTLY with: "${UNVERIFIABLE_ANSWER}"
5. Keep the answer short (1-2 sentences).`,
    userPrompt: `Verified match facts:\n${factsJson}\n\nQuestion: ${question}`,
    temperature: 0,
    maxTokens: 150,
  });

  if (!llmRes?.text) {
    return {
      answer: UNVERIFIABLE_ANSWER,
      verified: false,
      dataFreshness: ctx.dataFreshness,
      sourceUpdatedAt: ctx.sourceUpdatedAt,
      factsUsed: [],
    };
  }

  if (llmRes.text.includes(UNVERIFIABLE_ANSWER)) {
    return {
      answer: UNVERIFIABLE_ANSWER,
      verified: false,
      dataFreshness: ctx.dataFreshness,
      sourceUpdatedAt: ctx.sourceUpdatedAt,
      factsUsed: [],
    };
  }

  // 5. Strict numerical claim verification against the retrieved facts
  if (!verifyNumericClaims(llmRes.text, factsJson)) {
    return {
      answer: UNVERIFIABLE_ANSWER,
      verified: false,
      dataFreshness: ctx.dataFreshness,
      sourceUpdatedAt: ctx.sourceUpdatedAt,
      factsUsed: [],
    };
  }

  return {
    answer: llmRes.text,
    verified: true,
    dataFreshness: ctx.dataFreshness,
    sourceUpdatedAt: ctx.sourceUpdatedAt,
    factsUsed: ["verified_match_snapshot"],
  };
}

export function buildLastOverSummary(
  deliveries: Array<{
    innings: number;
    overNumber: number;
    totalRuns: number;
    wicket: boolean;
    extraType: string | null;
    legalBallsBefore?: number;
  }>,
  currentInnings: number,
): GroundedMatchContext["lastOverSummary"] {
  const innDeliveries = deliveries.filter((d) => d.innings === currentInnings);
  if (innDeliveries.length === 0) return null;
  const maxOver = Math.max(...innDeliveries.map((d) => d.overNumber));
  const overBalls = innDeliveries.filter((d) => d.overNumber === maxOver);
  return {
    innings: currentInnings,
    overNumber: maxOver + 1, // 1-indexed for user readability
    runs: overBalls.reduce((sum, b) => sum + b.totalRuns, 0),
    wickets: overBalls.filter((b) => b.wicket).length,
    balls: overBalls.map((b) =>
      b.wicket ? "W" : b.extraType ? `${b.totalRuns}${b.extraType[0]}` : String(b.totalRuns),
    ),
  };
}

export { calculateRunRate, formatOversFromLegalBalls };
