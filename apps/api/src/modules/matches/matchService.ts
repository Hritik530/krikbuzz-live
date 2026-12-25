import type {
  BallsResponseDTO,
  DeliveryDTO,
  InningsSummaryDTO,
  MatchDetailDTO,
  MatchFormat,
  MatchListItemDTO,
  MatchMode,
  MatchStatus,
  ScorecardInningsDTO,
  ScorecardResponseDTO,
  TeamDTO,
} from "@krikbuzz/shared-types";
import { isProviderConfigured } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { safeCacheGet, safeCacheSet } from "../../database/redis.js";
import { computeDataFreshness } from "../../providers/freshness.js";
import { Errors } from "../../utils/errors.js";
import {
  buildLastOverSummary,
  type GroundedMatchContext,
} from "../ask/askService.js";
import {
  calculateRequiredRunRate,
  calculateRunRate,
  computeInningsScore,
  formatOversFromLegalBalls,
} from "./scoringEngine.js";

function mapTeamDTO(t: {
  id: string;
  externalTeamId: string;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
}): TeamDTO {
  return {
    id: t.id,
    externalTeamId: t.externalTeamId,
    name: t.name,
    shortName: t.shortName,
    logoUrl: t.logoUrl,
  };
}

function isLiveStatus(status: MatchStatus): boolean {
  return status === "LIVE" || status === "INNINGS_BREAK" || status === "DELAYED";
}

export async function listMatches(filters: {
  status?: MatchStatus;
  mode?: MatchMode;
  format?: MatchFormat;
}): Promise<MatchListItemDTO[]> {
  const where: Record<string, unknown> = {};
  if (filters.status) where.status = filters.status;
  if (filters.mode) where.matchMode = filters.mode;
  if (filters.format) where.format = filters.format;

  const matches = await prisma.match.findMany({
    where,
    include: {
      teamA: true,
      teamB: true,
      innings: {
        include: { battingTeam: true },
        orderBy: { inningsNumber: "asc" },
      },
    },
    orderBy: [{ status: "asc" }, { startTime: "desc" }],
    take: 100,
  });

  const configured = isProviderConfigured();
  return matches.map((m) => {
    const freshness =
      m.matchMode === "REPLAY"
        ? m.lastSuccessfulSyncAt
          ? "FRESH"
          : "UNAVAILABLE"
        : computeDataFreshness({
            providerConfigured: configured,
            sourceUpdatedAt: m.sourceUpdatedAt,
            lastSuccessfulSyncAt: m.lastSuccessfulSyncAt,
            lastSyncError: m.lastSyncError,
            isLiveMatch: isLiveStatus(m.status),
          });

    const innings: InningsSummaryDTO[] = m.innings.map((inn) => ({
      inningsNumber: inn.inningsNumber,
      battingTeamId: inn.battingTeamId,
      battingTeamName: inn.battingTeam.name,
      battingTeamShortName: inn.battingTeam.shortName,
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      overs: inn.oversDisplay,
      runRate: calculateRunRate(inn.runs, inn.legalBalls),
      extrasTotal: inn.extrasTotal,
      wides: inn.wides,
      noBalls: inn.noBalls,
      byes: inn.byes,
      legByes: inn.legByes,
      penalties: inn.penalties,
      isCompleted: inn.isCompleted,
      providerRuns: inn.providerRuns,
      providerWkts: inn.providerWkts,
      providerOvers: inn.providerOvers,
    }));

    const currentInn = innings.find((i) => i.inningsNumber === m.currentInnings) ?? innings[innings.length - 1];
    const req = calculateRequiredRunRate(
      m.targetRuns,
      currentInn?.runs ?? 0,
      currentInn?.legalBalls ?? 0,
      m.maxOversPerInnings,
    );

    return {
      id: m.id,
      title: m.title,
      seriesName: m.seriesName,
      format: m.format,
      venue: m.venue,
      startTime: m.startTime ? m.startTime.toISOString() : null,
      status: m.status,
      statusNote: m.statusNote,
      resultText: m.resultText,
      currentInnings: m.currentInnings,
      teamA: mapTeamDTO(m.teamA),
      teamB: mapTeamDTO(m.teamB),
      innings,
      targetRuns: m.targetRuns,
      requiredRunRate: req.requiredRunRate,
      remainingRuns: req.remainingRuns,
      remainingLegalBalls: req.remainingLegalBalls,
      scoreReconciled: m.scoreReconciled,
      discrepancyNote: m.discrepancyNote,
      replayActive: m.replayActive,
      sourceProvider: m.provider,
      externalMatchId: m.externalMatchId,
      sourceUpdatedAt: m.sourceUpdatedAt ? m.sourceUpdatedAt.toISOString() : null,
      fetchedAt: m.fetchedAt ? m.fetchedAt.toISOString() : null,
      lastSuccessfulSyncAt: m.lastSuccessfulSyncAt ? m.lastSuccessfulSyncAt.toISOString() : null,
      dataFreshness: freshness,
      matchMode: m.matchMode,
    };
  });
}

export async function getMatchDetail(matchId: string): Promise<MatchDetailDTO> {
  const cacheKey = `match:detail:${matchId}`;
  const cached = await safeCacheGet(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as MatchDetailDTO;
    } catch {
      // Cache miss fallback
    }
  }

  const m = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      teamA: true,
      teamB: true,
      innings: {
        include: { battingTeam: true },
        orderBy: { inningsNumber: "asc" },
      },
      battingCards: {
        where: { isOut: false },
        include: { player: true },
        orderBy: { battingOrder: "desc" },
        take: 6,
      },
      bowlingCards: {
        include: { player: true },
        orderBy: { updatedAt: "desc" },
        take: 4,
      },
      deliveries: {
        where: { isReleased: true },
        orderBy: { seq: "desc" },
        take: 1,
        select: { seq: true, bowlerId: true, innings: true },
      },
    },
  });

  if (!m) {
    throw Errors.notFound("Match not found");
  }

  const lastWicketRow = await prisma.delivery.findFirst({
    where: { matchId, isReleased: true, wicket: true },
    orderBy: { seq: "desc" },
    include: { batter: true, dismissedBatter: true, bowler: true },
  });

  const configured = isProviderConfigured();
  const freshness =
    m.matchMode === "REPLAY"
      ? m.lastSuccessfulSyncAt
        ? "FRESH"
        : "UNAVAILABLE"
      : computeDataFreshness({
          providerConfigured: configured,
          sourceUpdatedAt: m.sourceUpdatedAt,
          lastSuccessfulSyncAt: m.lastSuccessfulSyncAt,
          lastSyncError: m.lastSyncError,
          isLiveMatch: isLiveStatus(m.status),
        });

  const innings: InningsSummaryDTO[] = m.innings.map((inn) => ({
    inningsNumber: inn.inningsNumber,
    battingTeamId: inn.battingTeamId,
    battingTeamName: inn.battingTeam.name,
    battingTeamShortName: inn.battingTeam.shortName,
    runs: inn.runs,
    wickets: inn.wickets,
    legalBalls: inn.legalBalls,
    overs: inn.oversDisplay,
    runRate: calculateRunRate(inn.runs, inn.legalBalls),
    extrasTotal: inn.extrasTotal,
    wides: inn.wides,
    noBalls: inn.noBalls,
    byes: inn.byes,
    legByes: inn.legByes,
    penalties: inn.penalties,
    isCompleted: inn.isCompleted,
    providerRuns: inn.providerRuns,
    providerWkts: inn.providerWkts,
    providerOvers: inn.providerOvers,
  }));

  const currentInn = innings.find((i) => i.inningsNumber === m.currentInnings) ?? innings[innings.length - 1];
  const req = calculateRequiredRunRate(
    m.targetRuns,
    currentInn?.runs ?? 0,
    currentInn?.legalBalls ?? 0,
    m.maxOversPerInnings,
  );

  const activeBatters = m.battingCards
    .filter((b) => b.innings === m.currentInnings)
    .slice(0, 2)
    .map((b) => ({
      playerId: b.playerId,
      name: b.player.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.strikeRate,
    }));

  const latestBall = m.deliveries[0] ?? null;
  const activeBowlerCard =
    (latestBall?.bowlerId
      ? m.bowlingCards.find((bw) => bw.playerId === latestBall.bowlerId && bw.innings === m.currentInnings)
      : undefined) ?? m.bowlingCards.find((bw) => bw.innings === m.currentInnings);

  const detail: MatchDetailDTO = {
    id: m.id,
    title: m.title,
    seriesName: m.seriesName,
    format: m.format,
    venue: m.venue,
    tossText: m.tossText,
    startTime: m.startTime ? m.startTime.toISOString() : null,
    status: m.status,
    statusNote: m.statusNote,
    resultText: m.resultText,
    currentInnings: m.currentInnings,
    maxOversPerInnings: m.maxOversPerInnings,
    teamA: mapTeamDTO(m.teamA),
    teamB: mapTeamDTO(m.teamB),
    innings,
    targetRuns: m.targetRuns,
    requiredRunRate: req.requiredRunRate,
    remainingRuns: req.remainingRuns,
    remainingLegalBalls: req.remainingLegalBalls,
    scoreReconciled: m.scoreReconciled,
    discrepancyNote: m.discrepancyNote,
    replayActive: m.replayActive,
    lastSeq: latestBall?.seq ?? 0,
    activeBatters,
    activeBowler: activeBowlerCard
      ? {
          playerId: activeBowlerCard.playerId,
          name: activeBowlerCard.player.name,
          overs: activeBowlerCard.oversDisplay,
          maidens: activeBowlerCard.maidens,
          runs: activeBowlerCard.runs,
          wickets: activeBowlerCard.wickets,
          economy: activeBowlerCard.economy,
        }
      : null,
    lastWicket: lastWicketRow
      ? {
          seq: lastWicketRow.seq,
          innings: lastWicketRow.innings,
          overBall: `${lastWicketRow.overNumber}.${lastWicketRow.ballNumber}`,
          batterName: lastWicketRow.dismissedBatter?.name ?? lastWicketRow.batter?.name ?? null,
          bowlerName: lastWicketRow.bowler?.name ?? null,
          dismissalType: lastWicketRow.dismissalType,
        }
      : null,
    sourceProvider: m.provider,
    externalMatchId: m.externalMatchId,
    sourceUpdatedAt: m.sourceUpdatedAt ? m.sourceUpdatedAt.toISOString() : null,
    fetchedAt: m.fetchedAt ? m.fetchedAt.toISOString() : null,
    lastSuccessfulSyncAt: m.lastSuccessfulSyncAt ? m.lastSuccessfulSyncAt.toISOString() : null,
    dataFreshness: freshness,
    matchMode: m.matchMode,
  };

  await safeCacheSet(cacheKey, JSON.stringify(detail), 5);
  return detail;
}

export async function getMatchScorecard(matchId: string): Promise<ScorecardResponseDTO> {
  const m = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      innings: {
        include: { battingTeam: true },
        orderBy: { inningsNumber: "asc" },
      },
      battingCards: {
        include: { player: true },
        orderBy: [{ innings: "asc" }, { battingOrder: "asc" }],
      },
      bowlingCards: {
        include: { player: true },
        orderBy: [{ innings: "asc" }, { wickets: "desc" }, { runs: "asc" }],
      },
      deliveries: {
        where: { isReleased: true },
        include: { dismissedBatter: true, batter: true },
        orderBy: { seq: "asc" },
      },
    },
  });

  if (!m) {
    throw Errors.notFound("Match not found");
  }

  const configured = isProviderConfigured();
  const freshness =
    m.matchMode === "REPLAY"
      ? m.lastSuccessfulSyncAt
        ? "FRESH"
        : "UNAVAILABLE"
      : computeDataFreshness({
          providerConfigured: configured,
          sourceUpdatedAt: m.sourceUpdatedAt,
          lastSuccessfulSyncAt: m.lastSuccessfulSyncAt,
          lastSyncError: m.lastSyncError,
          isLiveMatch: isLiveStatus(m.status),
        });

  const playerNameMap = new Map<string, string>();
  for (const d of m.deliveries) {
    if (d.batterId && d.batter) playerNameMap.set(d.batterId, d.batter.name);
    if (d.dismissedBatterId && d.dismissedBatter) {
      playerNameMap.set(d.dismissedBatterId, d.dismissedBatter.name);
    }
  }

  const innings: ScorecardInningsDTO[] = m.innings.map((inn) => {
    const computed = computeInningsScore(
      inn.inningsNumber,
      inn.battingTeamId,
      m.deliveries.filter((d) => d.innings === inn.inningsNumber),
    );

    const battingRows = m.battingCards
      .filter((b) => b.innings === inn.inningsNumber)
      .map((b) => ({
        playerId: b.playerId,
        externalPlayerId: b.player.externalPlayerId,
        name: b.player.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        isOut: b.isOut,
        dismissalText: b.dismissalText,
      }));

    const bowlingRows = m.bowlingCards
      .filter((bw) => bw.innings === inn.inningsNumber)
      .map((bw) => ({
        playerId: bw.playerId,
        externalPlayerId: bw.player.externalPlayerId,
        name: bw.player.name,
        overs: bw.oversDisplay,
        legalBalls: bw.legalBalls,
        maidens: bw.maidens,
        runs: bw.runs,
        wickets: bw.wickets,
        economy: bw.economy,
        wides: bw.wides,
        noBalls: bw.noBalls,
      }));

    return {
      inningsNumber: inn.inningsNumber,
      battingTeam: mapTeamDTO(inn.battingTeam),
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.oversDisplay,
      legalBalls: inn.legalBalls,
      runRate: calculateRunRate(inn.runs, inn.legalBalls),
      extras: {
        total: inn.extrasTotal,
        wides: inn.wides,
        noBalls: inn.noBalls,
        byes: inn.byes,
        legByes: inn.legByes,
        penalties: inn.penalties,
      },
      batting: battingRows,
      bowling: bowlingRows,
      fallOfWickets: computed.fallOfWickets.map((f) => ({
        wicketNumber: f.wicketNumber,
        score: f.score,
        overBall: f.overBall,
        batterName: f.batterId ? playerNameMap.get(f.batterId) ?? null : null,
        dismissalType: f.dismissalType,
      })),
    };
  });

  return {
    matchId: m.id,
    title: m.title,
    status: m.status,
    scoreReconciled: m.scoreReconciled,
    discrepancyNote: m.discrepancyNote,
    innings,
    sourceProvider: m.provider,
    externalMatchId: m.externalMatchId,
    sourceUpdatedAt: m.sourceUpdatedAt ? m.sourceUpdatedAt.toISOString() : null,
    fetchedAt: m.fetchedAt ? m.fetchedAt.toISOString() : null,
    lastSuccessfulSyncAt: m.lastSuccessfulSyncAt ? m.lastSuccessfulSyncAt.toISOString() : null,
    dataFreshness: freshness,
    matchMode: m.matchMode,
  };
}

export async function getMatchBallsSince(matchId: string, sinceSeq: number): Promise<BallsResponseDTO> {
  const rows = await prisma.delivery.findMany({
    where: {
      matchId,
      isReleased: true,
      seq: { gt: sinceSeq },
    },
    include: {
      batter: true,
      bowler: true,
      dismissedBatter: true,
      commentaries: { take: 1 },
    },
    orderBy: { seq: "asc" },
    take: 500,
  });

  const maxRow = await prisma.delivery.aggregate({
    where: { matchId, isReleased: true },
    _max: { seq: true },
  });

  const balls: DeliveryDTO[] = rows.map((d) => ({
    seq: d.seq,
    providerEventId: d.providerEventId,
    innings: d.innings,
    overNumber: d.overNumber,
    ballNumber: d.ballNumber,
    battingTeamId: d.battingTeamId,
    batterName: d.batter?.name ?? null,
    bowlerName: d.bowler?.name ?? null,
    runs: d.runs,
    extras: d.extras,
    extraType: d.extraType,
    wides: d.wides,
    noBalls: d.noBalls,
    byes: d.byes,
    legByes: d.legByes,
    penalty: d.penalty,
    totalRuns: d.totalRuns,
    wicket: d.wicket,
    dismissalType: d.dismissalType,
    dismissedBatterName: d.dismissedBatter?.name ?? null,
    isLegalDelivery: d.isLegalDelivery,
    isCorrected: d.isCorrected,
    revision: d.revision,
    providerTimestamp: d.providerTimestamp ? d.providerTimestamp.toISOString() : null,
    rawEventSummary: d.rawEventSummary,
    commentary: d.commentaries[0]
      ? {
          text: d.commentaries[0].text,
          aiGenerated: d.commentaries[0].aiGenerated,
          aiModel: d.commentaries[0].aiModel,
        }
      : null,
  }));

  return {
    balls,
    lastSeq: maxRow._max.seq ?? sinceSeq,
  };
}

export async function buildGroundedMatchContext(matchId: string): Promise<GroundedMatchContext> {
  const detail = await getMatchDetail(matchId);
  const scorecard = await getMatchScorecard(matchId);
  const deliveries = await prisma.delivery.findMany({
    where: { matchId, isReleased: true },
    orderBy: { seq: "asc" },
    select: {
      innings: true,
      overNumber: true,
      totalRuns: true,
      wicket: true,
      extraType: true,
    },
  });

  let topBatter: GroundedMatchContext["topBatter"] = null;
  let topBowler: GroundedMatchContext["topBowler"] = null;

  for (const inn of scorecard.innings) {
    for (const b of inn.batting) {
      if (!topBatter || b.runs > topBatter.runs) {
        topBatter = { name: b.name, runs: b.runs, balls: b.balls, innings: inn.inningsNumber };
      }
    }
    for (const bw of inn.bowling) {
      if (
        !topBowler ||
        bw.wickets > topBowler.wickets ||
        (bw.wickets === topBowler.wickets && bw.runs < topBowler.runs)
      ) {
        topBowler = { name: bw.name, wickets: bw.wickets, runs: bw.runs, overs: bw.overs };
      }
    }
  }

  return {
    matchId: detail.id,
    title: detail.title,
    format: detail.format,
    status: detail.status,
    matchMode: detail.matchMode,
    venue: detail.venue,
    tossText: detail.tossText,
    resultText: detail.resultText,
    dataFreshness: detail.dataFreshness,
    sourceUpdatedAt: detail.sourceUpdatedAt,
    currentInnings: detail.currentInnings,
    targetRuns: detail.targetRuns,
    remainingRuns: detail.remainingRuns,
    remainingLegalBalls: detail.remainingLegalBalls,
    requiredRunRate: detail.requiredRunRate,
    innings: detail.innings.map((i) => ({
      inningsNumber: i.inningsNumber,
      battingTeamName: i.battingTeamName,
      runs: i.runs,
      wickets: i.wickets,
      overs: i.overs,
      legalBalls: i.legalBalls,
      runRate: i.runRate,
    })),
    activeBatters: detail.activeBatters.map((b) => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.strikeRate,
    })),
    topBatter,
    activeBowler: detail.activeBowler
      ? {
          name: detail.activeBowler.name,
          overs: detail.activeBowler.overs,
          runs: detail.activeBowler.runs,
          wickets: detail.activeBowler.wickets,
          economy: detail.activeBowler.economy,
        }
      : null,
    topBowler,
    lastWicket: detail.lastWicket
      ? {
          innings: detail.lastWicket.innings,
          overBall: detail.lastWicket.overBall,
          batterName: detail.lastWicket.batterName,
          bowlerName: detail.lastWicket.bowlerName,
          dismissalType: detail.lastWicket.dismissalType,
        }
      : null,
    lastOverSummary: buildLastOverSummary(deliveries, detail.currentInnings),
    totalStoredDeliveries: deliveries.length,
  };
}

export { formatOversFromLegalBalls };
