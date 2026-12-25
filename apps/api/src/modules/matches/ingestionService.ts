import type { DeliveryDTO } from "@krikbuzz/shared-types";
import { prisma } from "../../database/prisma.js";
import { releaseLock, safeCacheDel, tryAcquireLock } from "../../database/redis.js";
import {
  getCricketProvider,
  type NormalizedBall,
  type NormalizedMatch,
  type NormalizedPlayer,
  type NormalizedTeam,
} from "../../providers/index.js";
import { logger } from "../../utils/logger.js";
import { matchEventBus } from "../../websocket/eventBus.js";
import { generateGroundedDeliveryCommentary } from "../commentary/commentaryService.js";
import { calculatePredictionPoints, runsToPredictionBucket } from "../predictions/predictionRules.js";
import { bucketDbToApi } from "@krikbuzz/shared-types";
import { getMatchDetail } from "./matchService.js";
import {
  computeInningsScore,
  reconcileWithProviderScore,
} from "./scoringEngine.js";

async function upsertTeam(provider: string, team: NormalizedTeam): Promise<string> {
  const row = await prisma.team.upsert({
    where: { provider_externalTeamId: { provider, externalTeamId: team.externalTeamId } },
    create: {
      provider,
      externalTeamId: team.externalTeamId,
      name: team.name,
      shortName: team.shortName,
      logoUrl: team.logoUrl,
    },
    update: {
      name: team.name,
      ...(team.shortName ? { shortName: team.shortName } : {}),
      ...(team.logoUrl ? { logoUrl: team.logoUrl } : {}),
    },
  });
  return row.id;
}

async function upsertPlayer(
  provider: string,
  player: NormalizedPlayer | null,
  teamIdMap: Map<string, string>,
): Promise<string | null> {
  if (!player) return null;
  const teamId = player.externalTeamId ? teamIdMap.get(player.externalTeamId) ?? null : null;
  const row = await prisma.player.upsert({
    where: { provider_externalPlayerId: { provider, externalPlayerId: player.externalPlayerId } },
    create: {
      provider,
      externalPlayerId: player.externalPlayerId,
      name: player.name,
      role: player.role,
      battingStyle: player.battingStyle,
      bowlingStyle: player.bowlingStyle,
      imageUrl: player.imageUrl,
      teamId,
    },
    update: {
      name: player.name,
      ...(player.role ? { role: player.role } : {}),
      ...(player.imageUrl ? { imageUrl: player.imageUrl } : {}),
      ...(teamId ? { teamId } : {}),
    },
  });
  return row.id;
}

export async function upsertMatchFromNormalized(
  match: NormalizedMatch,
  mode: "LIVE" | "REPLAY" = "LIVE",
): Promise<string> {
  const teamAId = await upsertTeam(match.provider, match.teamA);
  const teamBId = await upsertTeam(match.provider, match.teamB);
  const teamIdMap = new Map<string, string>([
    [match.teamA.externalTeamId, teamAId],
    [match.teamB.externalTeamId, teamBId],
  ]);

  const now = new Date();
  const saved = await prisma.match.upsert({
    where: {
      provider_externalMatchId: {
        provider: match.provider,
        externalMatchId: match.externalMatchId,
      },
    },
    create: {
      provider: match.provider,
      externalMatchId: match.externalMatchId,
      seriesName: match.seriesName,
      title: match.title,
      format: match.format,
      teamAId,
      teamBId,
      venue: match.venue,
      tossText: match.tossText,
      tossWinnerTeamId: match.tossWinnerExternalTeamId
        ? teamIdMap.get(match.tossWinnerExternalTeamId) ?? null
        : null,
      tossDecision: match.tossDecision,
      startTime: match.startTime,
      status: match.status,
      statusNote: match.statusNote,
      matchMode: mode,
      currentInnings: match.currentInnings,
      maxOversPerInnings: match.maxOversPerInnings,
      targetRuns: match.targetRuns,
      resultText: match.resultText,
      winnerTeamId: match.winnerExternalTeamId
        ? teamIdMap.get(match.winnerExternalTeamId) ?? null
        : null,
      dataFreshness: "FRESH",
      sourceUpdatedAt: match.sourceUpdatedAt,
      fetchedAt: now,
      lastSuccessfulSyncAt: now,
      lastSyncError: null,
    },
    update: {
      seriesName: match.seriesName,
      title: match.title,
      format: match.format,
      venue: match.venue,
      tossText: match.tossText,
      startTime: match.startTime,
      status: match.status,
      statusNote: match.statusNote,
      currentInnings: match.currentInnings,
      maxOversPerInnings: match.maxOversPerInnings,
      targetRuns: match.targetRuns,
      resultText: match.resultText,
      winnerTeamId: match.winnerExternalTeamId
        ? teamIdMap.get(match.winnerExternalTeamId) ?? null
        : null,
      dataFreshness: "FRESH",
      sourceUpdatedAt: match.sourceUpdatedAt,
      fetchedAt: now,
      lastSuccessfulSyncAt: now,
      lastSyncError: null,
    },
  });

  // Upsert provider-reported innings summaries
  for (const inn of match.inningsScores) {
    const battingTeamId = teamIdMap.get(inn.externalBattingTeamId) ?? teamAId;
    const [ov, bl] = String(inn.overs).split(".");
    const legalBalls = (Number.parseInt(ov ?? "0", 10) || 0) * 6 + (Number.parseInt(bl ?? "0", 10) || 0);
    await prisma.innings.upsert({
      where: {
        matchId_inningsNumber: { matchId: saved.id, inningsNumber: inn.inningsNumber },
      },
      create: {
        matchId: saved.id,
        inningsNumber: inn.inningsNumber,
        battingTeamId,
        runs: inn.runs,
        wickets: inn.wickets,
        legalBalls,
        oversDisplay: inn.overs,
        providerRuns: inn.runs,
        providerWkts: inn.wickets,
        providerOvers: inn.overs,
      },
      update: {
        battingTeamId,
        providerRuns: inn.runs,
        providerWkts: inn.wickets,
        providerOvers: inn.overs,
        runs: inn.runs,
        wickets: inn.wickets,
        legalBalls,
        oversDisplay: inn.overs,
      },
    });
  }

  return saved.id;
}

/**
 * Settles pending predictions for any completed over in the given match & innings.
 */
export async function settleCompletedOverPredictions(
  matchId: string,
  innings: number,
  completedOverNumberZeroIndexed: number,
): Promise<void> {
  const overOneIndexed = completedOverNumberZeroIndexed + 1;
  const overDeliveries = await prisma.delivery.findMany({
    where: { matchId, innings, overNumber: completedOverNumberZeroIndexed, isReleased: true },
  });
  const legalCount = overDeliveries.filter((d) => d.isLegalDelivery).length;
  if (legalCount < 6) return;

  const totalRuns = overDeliveries.reduce((sum, d) => sum + d.totalRuns, 0);
  const actualBucketApi = runsToPredictionBucket(totalRuns);
  const actualBucketDb =
    actualBucketApi === "0-5" ? "ZERO_TO_FIVE" : actualBucketApi === "6-10" ? "SIX_TO_TEN" : "ELEVEN_PLUS";

  const pending = await prisma.prediction.findMany({
    where: { matchId, innings, over: overOneIndexed, settledAt: null },
  });
  if (pending.length === 0) return;

  const now = new Date();
  for (const pred of pending) {
    const pts = calculatePredictionPoints(bucketDbToApi(pred.bucket), actualBucketApi);
    await prisma.prediction.update({
      where: { id: pred.id },
      data: {
        points: pts,
        actualRuns: totalRuns,
        actualBucket: actualBucketDb,
        settledAt: now,
      },
    });
  }

  await matchEventBus.publish(matchId, {
    type: "prediction_settled",
    matchId,
    innings,
    over: overOneIndexed,
    actualRuns: totalRuns,
    actualBucket: actualBucketApi,
  });
}

/**
 * Recomputes verified innings totals, batting/bowling cards from persisted released deliveries
 * and reconciles against provider-reported totals.
 */
export async function recomputeMatchAggregates(matchId: string): Promise<void> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { innings: true },
  });
  if (!match) return;

  const deliveries = await prisma.delivery.findMany({
    where: { matchId, isReleased: true },
    orderBy: [{ innings: "asc" }, { seq: "asc" }],
  });
  if (deliveries.length === 0) return;

  const inningsNums = [...new Set(deliveries.map((d) => d.innings))].sort((a, b) => a - b);
  let allReconciled = true;
  const notes: string[] = [];

  for (const innNum of inningsNums) {
    const innDeliveries = deliveries.filter((d) => d.innings === innNum);
    const battingTeamId = innDeliveries[0].battingTeamId;
    const computed = computeInningsScore(innNum, battingTeamId, innDeliveries);
    const existingInn = match.innings.find((i) => i.inningsNumber === innNum);

    if (existingInn) {
      const rec = reconcileWithProviderScore(computed, {
        runs: existingInn.providerRuns,
        wickets: existingInn.providerWkts,
        overs: existingInn.providerOvers,
      });
      if (!rec.reconciled && rec.note) {
        allReconciled = false;
        notes.push(`Innings ${innNum}: ${rec.note}`);
      }
    }

    await prisma.innings.upsert({
      where: { matchId_inningsNumber: { matchId, inningsNumber: innNum } },
      create: {
        matchId,
        inningsNumber: innNum,
        battingTeamId,
        runs: computed.runs,
        wickets: computed.wickets,
        legalBalls: computed.legalBalls,
        oversDisplay: computed.oversDisplay,
        extrasTotal: computed.extrasTotal,
        wides: computed.wides,
        noBalls: computed.noBalls,
        byes: computed.byes,
        legByes: computed.legByes,
        penalties: computed.penalties,
      },
      update: {
        battingTeamId,
        runs: computed.runs,
        wickets: computed.wickets,
        legalBalls: computed.legalBalls,
        oversDisplay: computed.oversDisplay,
        extrasTotal: computed.extrasTotal,
        wides: computed.wides,
        noBalls: computed.noBalls,
        byes: computed.byes,
        legByes: computed.legByes,
        penalties: computed.penalties,
      },
    });

    for (const b of computed.batters) {
      await prisma.battingScorecard.upsert({
        where: { matchId_innings_playerId: { matchId, innings: innNum, playerId: b.playerId } },
        create: {
          matchId,
          innings: innNum,
          playerId: b.playerId,
          battingOrder: b.battingOrder,
          runs: b.runs,
          balls: b.balls,
          fours: b.fours,
          sixes: b.sixes,
          strikeRate: b.strikeRate,
          isOut: b.isOut,
          dismissalText: b.dismissalText,
        },
        update: {
          battingOrder: b.battingOrder,
          runs: b.runs,
          balls: b.balls,
          fours: b.fours,
          sixes: b.sixes,
          strikeRate: b.strikeRate,
          isOut: b.isOut,
          dismissalText: b.dismissalText,
        },
      });
    }

    for (const bw of computed.bowlers) {
      await prisma.bowlingScorecard.upsert({
        where: { matchId_innings_playerId: { matchId, innings: innNum, playerId: bw.playerId } },
        create: {
          matchId,
          innings: innNum,
          playerId: bw.playerId,
          oversDisplay: bw.oversDisplay,
          legalBalls: bw.legalBalls,
          maidens: bw.maidens,
          runs: bw.runs,
          wickets: bw.wickets,
          economy: bw.economy,
          wides: bw.wides,
          noBalls: bw.noBalls,
        },
        update: {
          oversDisplay: bw.oversDisplay,
          legalBalls: bw.legalBalls,
          maidens: bw.maidens,
          runs: bw.runs,
          wickets: bw.wickets,
          economy: bw.economy,
          wides: bw.wides,
          noBalls: bw.noBalls,
        },
      });
    }
  }

  const latestInnings = Math.max(...inningsNums);
  const firstInn = await prisma.innings.findUnique({
    where: { matchId_inningsNumber: { matchId, inningsNumber: 1 } },
  });

  await prisma.match.update({
    where: { id: matchId },
    data: {
      currentInnings: latestInnings,
      targetRuns:
        match.format !== "TEST" && latestInnings >= 2 && firstInn ? firstInn.runs + 1 : match.targetRuns,
      scoreReconciled: allReconciled,
      discrepancyNote: notes.length > 0 ? notes.join(" | ") : null,
    },
  });

  await safeCacheDel(`match:detail:${matchId}`);
}

/**
 * Ingests normalized deliveries with strict deduplication by providerEventId
 * and correction support (updates existing row, emits `ball_correction`).
 */
export async function ingestDeliveriesForMatch(
  matchId: string,
  provider: string,
  balls: NormalizedBall[],
  teamIdMap: Map<string, string>,
  fallbackTeamAId: string,
  isReleased = true,
): Promise<{ inserted: number; corrected: number; emitted: DeliveryDTO[] }> {
  if (balls.length === 0) return { inserted: 0, corrected: 0, emitted: [] };

  const orderedBalls = [...balls].sort((a, b) => {
    if (a.innings !== b.innings) return a.innings - b.innings;
    if (a.overNumber !== b.overNumber) return a.overNumber - b.overNumber;
    return a.ballNumber - b.ballNumber;
  });

  const maxSeqAgg = await prisma.delivery.aggregate({
    where: { matchId },
    _max: { seq: true },
  });
  let nextSeq = (maxSeqAgg._max.seq ?? 0) + 1;

  let inserted = 0;
  let corrected = 0;
  const emitted: DeliveryDTO[] = [];
  const completedOversToSettle = new Set<string>();

  for (const ball of orderedBalls) {
    const existing = await prisma.delivery.findUnique({
      where: {
        matchId_providerEventId: {
          matchId,
          providerEventId: ball.providerEventId,
        },
      },
      include: { batter: true, bowler: true, dismissedBatter: true },
    });

    const batterId = await upsertPlayer(provider, ball.batter, teamIdMap);
    const nonStrikerId = await upsertPlayer(provider, ball.nonStriker, teamIdMap);
    const bowlerId = await upsertPlayer(provider, ball.bowler, teamIdMap);
    const dismissedBatterId = await upsertPlayer(provider, ball.dismissedBatter, teamIdMap);
    const battingTeamId = teamIdMap.get(ball.externalBattingTeamId) ?? fallbackTeamAId;
    const bowlingTeamId = ball.externalBowlingTeamId
      ? teamIdMap.get(ball.externalBowlingTeamId) ?? null
      : null;

    if (existing) {
      // Check if provider sent a correction for the existing event
      const changed =
        existing.runs !== ball.runs ||
        existing.extras !== ball.extras ||
        existing.totalRuns !== ball.totalRuns ||
        existing.wicket !== ball.wicket ||
        existing.dismissalType !== ball.dismissalType ||
        existing.isLegalDelivery !== ball.isLegalDelivery;

      if (!changed) continue;

      const updated = await prisma.delivery.update({
        where: { id: existing.id },
        data: {
          runs: ball.runs,
          extras: ball.extras,
          extraType: ball.extraType,
          wides: ball.wides,
          noBalls: ball.noBalls,
          byes: ball.byes,
          legByes: ball.legByes,
          penalty: ball.penalty,
          totalRuns: ball.totalRuns,
          wicket: ball.wicket,
          dismissalType: ball.dismissalType,
          dismissedBatterId,
          isLegalDelivery: ball.isLegalDelivery,
          rawEventSummary: ball.rawEventSummary,
          isCorrected: true,
          revision: existing.revision + 1,
        },
        include: { batter: true, bowler: true, dismissedBatter: true, commentaries: { take: 1 } },
      });

      corrected += 1;
      if (isReleased) {
        const dto: DeliveryDTO = {
          seq: updated.seq,
          providerEventId: updated.providerEventId,
          innings: updated.innings,
          overNumber: updated.overNumber,
          ballNumber: updated.ballNumber,
          battingTeamId: updated.battingTeamId,
          batterName: updated.batter?.name ?? null,
          bowlerName: updated.bowler?.name ?? null,
          runs: updated.runs,
          extras: updated.extras,
          extraType: updated.extraType,
          wides: updated.wides,
          noBalls: updated.noBalls,
          byes: updated.byes,
          legByes: updated.legByes,
          penalty: updated.penalty,
          totalRuns: updated.totalRuns,
          wicket: updated.wicket,
          dismissalType: updated.dismissalType,
          dismissedBatterName: updated.dismissedBatter?.name ?? null,
          isLegalDelivery: updated.isLegalDelivery,
          isCorrected: updated.isCorrected,
          revision: updated.revision,
          providerTimestamp: updated.providerTimestamp ? updated.providerTimestamp.toISOString() : null,
          rawEventSummary: updated.rawEventSummary,
          commentary: updated.commentaries[0]
            ? {
                text: updated.commentaries[0].text,
                aiGenerated: updated.commentaries[0].aiGenerated,
                aiModel: updated.commentaries[0].aiModel,
              }
            : null,
        };
        emitted.push(dto);
        await matchEventBus.publish(matchId, {
          type: "ball_correction",
          matchId,
          seq: dto.seq,
          delivery: dto,
        });
      }
      continue;
    }

    const seq = nextSeq++;
    const created = await prisma.delivery.create({
      data: {
        matchId,
        providerEventId: ball.providerEventId,
        seq,
        innings: ball.innings,
        overNumber: ball.overNumber,
        ballNumber: ball.ballNumber,
        battingTeamId,
        bowlingTeamId,
        batterId,
        nonStrikerId,
        bowlerId,
        runs: ball.runs,
        extras: ball.extras,
        extraType: ball.extraType,
        wides: ball.wides,
        noBalls: ball.noBalls,
        byes: ball.byes,
        legByes: ball.legByes,
        penalty: ball.penalty,
        totalRuns: ball.totalRuns,
        wicket: ball.wicket,
        dismissalType: ball.dismissalType,
        dismissedBatterId,
        isLegalDelivery: ball.isLegalDelivery,
        isReleased,
        rawEventSummary: ball.rawEventSummary,
        providerTimestamp: ball.providerTimestamp,
      },
      include: { batter: true, bowler: true, dismissedBatter: true },
    });

    inserted += 1;
    completedOversToSettle.add(`${created.innings}:${created.overNumber}`);

    if (isReleased) {
      const dto: DeliveryDTO = {
        seq: created.seq,
        providerEventId: created.providerEventId,
        innings: created.innings,
        overNumber: created.overNumber,
        ballNumber: created.ballNumber,
        battingTeamId: created.battingTeamId,
        batterName: created.batter?.name ?? null,
        bowlerName: created.bowler?.name ?? null,
        runs: created.runs,
        extras: created.extras,
        extraType: created.extraType,
        wides: created.wides,
        noBalls: created.noBalls,
        byes: created.byes,
        legByes: created.legByes,
        penalty: created.penalty,
        totalRuns: created.totalRuns,
        wicket: created.wicket,
        dismissalType: created.dismissalType,
        dismissedBatterName: created.dismissedBatter?.name ?? null,
        isLegalDelivery: created.isLegalDelivery,
        isCorrected: created.isCorrected,
        revision: created.revision,
        providerTimestamp: created.providerTimestamp ? created.providerTimestamp.toISOString() : null,
        rawEventSummary: created.rawEventSummary,
        commentary: null,
      };
      emitted.push(dto);

      // Persist before publishing — broadcast validated ball immediately
      await matchEventBus.publish(matchId, {
        type: "ball",
        matchId,
        seq: dto.seq,
        delivery: dto,
      });

      // Fire-and-forget asynchronous AI commentary generation (never blocks live scores)
      void generateGroundedDeliveryCommentary({
        id: created.id,
        matchId,
        seq: created.seq,
        innings: created.innings,
        overNumber: created.overNumber,
        ballNumber: created.ballNumber,
        batterName: dto.batterName,
        bowlerName: dto.bowlerName,
        runs: dto.runs,
        extras: dto.extras,
        extraType: dto.extraType,
        totalRuns: dto.totalRuns,
        wicket: dto.wicket,
        dismissalType: dto.dismissalType,
        dismissedBatterName: dto.dismissedBatterName,
      })
        .then(async (commentary) => {
          if (!commentary) return;
          await matchEventBus.publish(matchId, {
            type: "commentary",
            matchId,
            deliverySeq: created.seq,
            deliveryId: created.id,
            text: commentary.text,
            aiGenerated: true,
            aiModel: commentary.aiModel,
          });
        })
        .catch(() => undefined);
    }
  }

  if (isReleased && (inserted > 0 || corrected > 0)) {
    await recomputeMatchAggregates(matchId);
    for (const key of completedOversToSettle) {
      const [innStr, overStr] = key.split(":");
      await settleCompletedOverPredictions(matchId, Number(innStr), Number(overStr));
    }
    const updatedDetail = await getMatchDetail(matchId);
    await matchEventBus.publish(matchId, {
      type: "score_update",
      matchId,
      match: updatedDetail,
    });
  }

  return { inserted, corrected, emitted };
}

export async function runLiveSyncCycle(): Promise<{
  provider: string;
  configured: boolean;
  liveCount: number;
  upcomingCount: number;
  recentCount: number;
}> {
  const provider = getCricketProvider();
  if (!provider.capabilities.configured) {
    return {
      provider: provider.name,
      configured: false,
      liveCount: 0,
      upcomingCount: 0,
      recentCount: 0,
    };
  }

  const lockAcquired = await tryAcquireLock("lock:ingestion:global", 18);
  if (!lockAcquired) {
    return { provider: provider.name, configured: true, liveCount: 0, upcomingCount: 0, recentCount: 0 };
  }

  const startedAt = Date.now();
  try {
    const [liveMatches, upcomingMatches, recentMatches] = await Promise.all([
      provider.getLiveMatches(),
      provider.getUpcomingMatches(),
      provider.getRecentMatches(),
    ]);

    for (const m of [...liveMatches, ...upcomingMatches, ...recentMatches]) {
      const matchId = await upsertMatchFromNormalized(m, "LIVE");

      if (m.status === "LIVE" || m.status === "INNINGS_BREAK") {
        const matchLock = await tryAcquireLock(`lock:ingestion:match:${matchId}`, 15);
        if (!matchLock) continue;
        try {
          const details = await provider.getMatchDetails(m.externalMatchId);
          const dbMatch = await prisma.match.findUnique({
            where: { id: matchId },
            include: { teamA: true, teamB: true },
          });
          if (dbMatch) {
            const teamIdMap = new Map<string, string>([
              [dbMatch.teamA.externalTeamId, dbMatch.teamAId],
              [dbMatch.teamB.externalTeamId, dbMatch.teamBId],
            ]);
            if (details.balls.length > 0) {
              await ingestDeliveriesForMatch(
                matchId,
                provider.name,
                details.balls,
                teamIdMap,
                dbMatch.teamAId,
                true,
              );
            }
          }
        } catch (err) {
          await prisma.match.update({
            where: { id: matchId },
            data: {
              lastSyncError: err instanceof Error ? err.message : "Detail sync error",
              dataFreshness: "STALE",
            },
          });
        } finally {
          await releaseLock(`lock:ingestion:match:${matchId}`);
        }
      }
    }

    await prisma.providerSyncLog.create({
      data: {
        provider: provider.name,
        endpoint: "sync_cycle",
        success: true,
        statusCode: 200,
        latencyMs: Date.now() - startedAt,
        freshness: "FRESH",
      },
    });

    return {
      provider: provider.name,
      configured: true,
      liveCount: liveMatches.length,
      upcomingCount: upcomingMatches.length,
      recentCount: recentMatches.length,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Provider sync failed";
    logger.warn({ provider: provider.name, err: message }, "Live sync cycle failed; preserving last verified data as STALE");

    await prisma.match.updateMany({
      where: {
        matchMode: "LIVE",
        status: { in: ["LIVE", "INNINGS_BREAK", "DELAYED"] },
      },
      data: {
        dataFreshness: "STALE",
        lastSyncError: message,
      },
    });

    await prisma.providerSyncLog.create({
      data: {
        provider: provider.name,
        endpoint: "sync_cycle",
        success: false,
        latencyMs: Date.now() - startedAt,
        freshness: "STALE",
        errorMessage: message,
      },
    });

    return { provider: provider.name, configured: true, liveCount: 0, upcomingCount: 0, recentCount: 0 };
  } finally {
    await releaseLock("lock:ingestion:global");
  }
}
