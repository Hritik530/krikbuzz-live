import type { DeliveryDTO, ReplayControlResponseDTO } from "@krikbuzz/shared-types";
import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { safeCacheDel } from "../../database/redis.js";
import { Errors } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import { matchEventBus } from "../../websocket/eventBus.js";
import { recomputeMatchAggregates, settleCompletedOverPredictions } from "./ingestionService.js";
import { getMatchDetail } from "./matchService.js";

const activeTimers = new Map<string, NodeJS.Timeout>();

async function releaseNextReplayDelivery(matchId: string): Promise<boolean> {
  const next = await prisma.delivery.findFirst({
    where: { matchId, isReleased: false },
    orderBy: { seq: "asc" },
    include: { batter: true, bowler: true, dismissedBatter: true, commentaries: { take: 1 } },
  });

  if (!next) {
    stopReplayTimer(matchId);
    await prisma.match.update({
      where: { id: matchId },
      data: { replayActive: false, status: "COMPLETED" },
    });
    return false;
  }

  await prisma.delivery.update({
    where: { id: next.id },
    data: { isReleased: true },
  });

  await prisma.match.update({
    where: { id: matchId },
    data: {
      replayCursorSeq: next.seq,
      status: "LIVE",
      currentInnings: next.innings,
      lastSuccessfulSyncAt: new Date(),
      dataFreshness: "FRESH",
    },
  });

  await recomputeMatchAggregates(matchId);
  await settleCompletedOverPredictions(matchId, next.innings, next.overNumber);

  const dto: DeliveryDTO = {
    seq: next.seq,
    providerEventId: next.providerEventId,
    innings: next.innings,
    overNumber: next.overNumber,
    ballNumber: next.ballNumber,
    battingTeamId: next.battingTeamId,
    batterName: next.batter?.name ?? null,
    bowlerName: next.bowler?.name ?? null,
    runs: next.runs,
    extras: next.extras,
    extraType: next.extraType,
    wides: next.wides,
    noBalls: next.noBalls,
    byes: next.byes,
    legByes: next.legByes,
    penalty: next.penalty,
    totalRuns: next.totalRuns,
    wicket: next.wicket,
    dismissalType: next.dismissalType,
    dismissedBatterName: next.dismissedBatter?.name ?? null,
    isLegalDelivery: next.isLegalDelivery,
    isCorrected: next.isCorrected,
    revision: next.revision,
    providerTimestamp: next.providerTimestamp ? next.providerTimestamp.toISOString() : null,
    rawEventSummary: next.rawEventSummary,
    commentary: next.commentaries[0]
      ? {
          text: next.commentaries[0].text,
          aiGenerated: next.commentaries[0].aiGenerated,
          aiModel: next.commentaries[0].aiModel,
        }
      : null,
  };

  await matchEventBus.publish(matchId, {
    type: "ball",
    matchId,
    seq: dto.seq,
    delivery: dto,
  });

  const detail = await getMatchDetail(matchId);
  await matchEventBus.publish(matchId, {
    type: "score_update",
    matchId,
    match: detail,
  });

  return true;
}

export function stopReplayTimer(matchId: string): void {
  const existing = activeTimers.get(matchId);
  if (existing) {
    clearInterval(existing);
    activeTimers.delete(matchId);
  }
}

export async function controlReplayMatch(
  matchId: string,
  action: "start" | "pause" | "reset" | "step",
  intervalMs?: number,
): Promise<ReplayControlResponseDTO> {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) {
    throw Errors.notFound("Match not found");
  }

  // CRITICAL NON-NEGOTIABLE GUARD: Replay/simulator MUST NEVER modify LIVE matches
  if (match.matchMode !== "REPLAY") {
    throw Errors.forbidden(
      "Replay controls can only be used on REPLAY mode matches. Live provider matches cannot be simulated or altered.",
    );
  }

  const totalStoredDeliveries = await prisma.delivery.count({ where: { matchId } });
  if (totalStoredDeliveries === 0) {
    throw Errors.badRequest(
      "This replay match has no verified historical deliveries loaded. Import real historical deliveries before starting replay.",
    );
  }

  if (action === "pause") {
    stopReplayTimer(matchId);
    const updated = await prisma.match.update({
      where: { id: matchId },
      data: { replayActive: false },
    });
    return {
      matchId,
      matchMode: "REPLAY",
      replayActive: false,
      cursorSeq: updated.replayCursorSeq,
      totalStoredDeliveries,
      message: "Replay paused.",
    };
  }

  if (action === "reset") {
    stopReplayTimer(matchId);
    await prisma.$transaction([
      prisma.delivery.updateMany({ where: { matchId }, data: { isReleased: false } }),
      prisma.battingScorecard.deleteMany({ where: { matchId } }),
      prisma.bowlingScorecard.deleteMany({ where: { matchId } }),
      prisma.innings.updateMany({
        where: { matchId },
        data: {
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          oversDisplay: "0.0",
          extrasTotal: 0,
          wides: 0,
          noBalls: 0,
          byes: 0,
          legByes: 0,
          penalties: 0,
        },
      }),
      prisma.match.update({
        where: { id: matchId },
        data: { replayActive: false, replayCursorSeq: 0, status: "UPCOMING", currentInnings: 1 },
      }),
    ]);
    await safeCacheDel(`match:detail:${matchId}`);
    return {
      matchId,
      matchMode: "REPLAY",
      replayActive: false,
      cursorSeq: 0,
      totalStoredDeliveries,
      message: "Replay reset to ball 0.",
    };
  }

  if (action === "step") {
    const released = await releaseNextReplayDelivery(matchId);
    const updated = await prisma.match.findUnique({ where: { id: matchId } });
    return {
      matchId,
      matchMode: "REPLAY",
      replayActive: updated?.replayActive ?? false,
      cursorSeq: updated?.replayCursorSeq ?? 0,
      totalStoredDeliveries,
      message: released ? "Released next historical delivery." : "Replay complete — all verified deliveries released.",
    };
  }

  // action === "start"
  stopReplayTimer(matchId);
  const effectiveInterval = intervalMs ?? env.REPLAY_DELIVERY_INTERVAL_MS;
  await prisma.match.update({
    where: { id: matchId },
    data: { replayActive: true, status: "LIVE" },
  });

  const timer = setInterval(() => {
    releaseNextReplayDelivery(matchId).catch((err) => {
      logger.error({ err, matchId }, "Replay tick error");
    });
  }, effectiveInterval);
  activeTimers.set(matchId, timer);

  // Release first pending ball immediately if none started
  const updatedBefore = await prisma.match.findUnique({ where: { id: matchId } });
  return {
    matchId,
    matchMode: "REPLAY",
    replayActive: true,
    cursorSeq: updatedBefore?.replayCursorSeq ?? 0,
    totalStoredDeliveries,
    message: `Replay started — releasing one verified historical delivery every ${effectiveInterval}ms.`,
  };
}
