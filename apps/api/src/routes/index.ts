import {
  AskMatchRequestSchema,
  bucketApiToDb,
  bucketDbToApi,
  CreateChatMessageRequestSchema,
  CreatePredictionRequestSchema,
  LoginRequestSchema,
  MatchFormatSchema,
  MatchModeSchema,
  MatchStatusSchema,
  NEWS_CATEGORIES,
  NewsCategorySchema,
  ReplayControlRequestSchema,
  SignupRequestSchema,
  SummarizeNewsRequestSchema,
  type ChatMessageDTO,
  type LeaderboardEntryDTO,
  type MatchesListResponse,
  type PredictionDTO,
} from "@krikbuzz/shared-types";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { env, isProviderConfigured } from "../config/env.js";
import { prisma } from "../database/prisma.js";
import { optionalAuth, requireAuth, requireRole, signToken } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { validateBody } from "../middleware/validate.js";
import { getCricketProvider } from "../providers/index.js";
import { Errors } from "../utils/errors.js";
import { matchEventBus } from "../websocket/eventBus.js";
import { askTheMatch } from "../modules/ask/askService.js";
import { moderateChatMessage } from "../modules/chat/moderationService.js";
import {
  buildGroundedMatchContext,
  getMatchBallsSince,
  getMatchDetail,
  getMatchScorecard,
  listMatches,
} from "../modules/matches/matchService.js";
import { controlReplayMatch } from "../modules/matches/replayService.js";
import { listCricketNews, summarizeNewsArticle } from "../modules/news/newsService.js";
import { canSubmitPredictionForOver } from "../modules/predictions/predictionRules.js";
import { openApiDocument } from "../docs/openapi.js";

export const apiRouter = Router();

const authRateLimit = createRateLimiter({
  name: "auth",
  maxRequests: 20,
  windowSeconds: 60,
  message: "Too many authentication attempts. Please try again in a minute.",
});

const chatRateLimit = createRateLimiter({
  name: "chat",
  maxRequests: 5,
  windowSeconds: 10,
  keyFn: (req) => req.user?.id ?? req.ip ?? "anon",
  message: "Chat rate limit exceeded: maximum 5 messages every 10 seconds.",
});

// ===== Health =====
apiRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    const provider = getCricketProvider();
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      provider: {
        name: provider.name,
        configured: provider.capabilities.configured,
      },
    });
  }),
);

// ===== OpenAPI Spec =====
apiRouter.get("/openapi.json", (_req, res) => {
  res.json(openApiDocument);
});

// ===== Provider Capabilities =====
apiRouter.get("/provider/status", (_req, res) => {
  const provider = getCricketProvider();
  res.json({
    ...provider.capabilities,
    aiConfigured: env.AI_PROVIDER !== "none" && env.AI_API_KEY.trim().length > 0,
    aiProvider: env.AI_PROVIDER,
    syncIntervalSeconds: env.MATCH_SYNC_INTERVAL_SECONDS,
    delayedThresholdSeconds: env.DATA_DELAYED_THRESHOLD_SECONDS,
    staleThresholdSeconds: env.DATA_STALE_THRESHOLD_SECONDS,
  });
});

// ===== Authentication =====
apiRouter.post(
  "/auth/signup",
  authRateLimit,
  validateBody(SignupRequestSchema),
  asyncHandler(async (req, res) => {
    const { email, password, name } = req.body as z.infer<typeof SignupRequestSchema>;
    const normalizedEmail = email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw Errors.conflict("An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    // Security: NEVER trust a role supplied by the frontend; always create as FAN
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name,
        passwordHash,
        role: "FAN",
      },
      select: { id: true, name: true, email: true, role: true },
    });

    const token = signToken(user);
    res.status(201).json({ token, user });
  }),
);

apiRouter.post(
  "/auth/login",
  authRateLimit,
  validateBody(LoginRequestSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof LoginRequestSchema>;
    const normalizedEmail = email.toLowerCase();

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      throw Errors.unauthorized("Invalid email or password");
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw Errors.unauthorized("Invalid email or password");
    }

    const publicUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
    const token = signToken(publicUser);
    res.json({ token, user: publicUser });
  }),
);

apiRouter.get(
  "/auth/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  }),
);

// ===== Matches =====
apiRouter.get(
  "/matches",
  asyncHandler(async (req, res) => {
    const statusParsed = req.query.status ? MatchStatusSchema.safeParse(String(req.query.status).toUpperCase()) : null;
    if (statusParsed && !statusParsed.success) {
      throw Errors.badRequest("Invalid status filter");
    }
    const modeParsed = req.query.mode ? MatchModeSchema.safeParse(String(req.query.mode).toUpperCase()) : null;
    if (modeParsed && !modeParsed.success) {
      throw Errors.badRequest("Invalid mode filter");
    }
    const formatParsed = req.query.format ? MatchFormatSchema.safeParse(String(req.query.format).toUpperCase()) : null;
    if (formatParsed && !formatParsed.success) {
      throw Errors.badRequest("Invalid format filter");
    }

    const matches = await listMatches({
      status: statusParsed?.success ? statusParsed.data : undefined,
      mode: modeParsed?.success ? modeParsed.data : undefined,
      format: formatParsed?.success ? formatParsed.data : undefined,
    });

    const configured = isProviderConfigured();
    const provider = getCricketProvider();
    let message: string | null = null;
    if (!configured && matches.length === 0) {
      message =
        "Live cricket data provider is not configured. Configure CRICKET_PROVIDER and CRICKET_PROVIDER_API_KEY to load real matches.";
    } else if (statusParsed?.success && statusParsed.data === "LIVE" && matches.length === 0) {
      message = "No live matches currently available.";
    }

    const response: MatchesListResponse = {
      matches,
      providerConfigured: configured,
      providerName: provider.name,
      message,
    };
    res.json(response);
  }),
);

apiRouter.get(
  "/matches/:id",
  asyncHandler(async (req, res) => {
    const detail = await getMatchDetail(String(req.params.id));
    res.json(detail);
  }),
);

apiRouter.get(
  "/matches/:id/scorecard",
  asyncHandler(async (req, res) => {
    const scorecard = await getMatchScorecard(String(req.params.id));
    res.json(scorecard);
  }),
);

apiRouter.get(
  "/matches/:id/balls",
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const exists = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!exists) throw Errors.notFound("Match not found");

    const sinceRaw = req.query.since !== undefined ? String(req.query.since) : "0";
    const since = Number.parseInt(sinceRaw, 10);
    if (!Number.isFinite(since) || since < 0) {
      throw Errors.badRequest("Query parameter 'since' must be a non-negative integer");
    }

    const result = await getMatchBallsSince(matchId, since);
    res.json(result);
  }),
);

// ===== Predictions & Leaderboard =====
apiRouter.get(
  "/matches/:id/predictions/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const rows = await prisma.prediction.findMany({
      where: { matchId, userId: req.user!.id },
      orderBy: [{ innings: "asc" }, { over: "asc" }],
    });
    const predictions: PredictionDTO[] = rows.map((p) => ({
      id: p.id,
      userId: p.userId,
      matchId: p.matchId,
      innings: p.innings,
      over: p.over,
      bucket: bucketDbToApi(p.bucket),
      points: p.points,
      actualRuns: p.actualRuns,
      actualBucket: p.actualBucket ? bucketDbToApi(p.actualBucket) : null,
      settledAt: p.settledAt ? p.settledAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    }));
    res.json({ predictions });
  }),
);

apiRouter.post(
  "/matches/:id/predictions",
  requireAuth,
  validateBody(CreatePredictionRequestSchema),
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const { innings, over, bucket } = req.body as z.infer<typeof CreatePredictionRequestSchema>;

    const match = await prisma.match.findUnique({
      where: { id: matchId },
      include: { innings: true },
    });
    if (!match) throw Errors.notFound("Match not found");

    if (match.status === "COMPLETED" || match.status === "ABANDONED") {
      throw Errors.conflict("Predictions are closed for completed or abandoned matches.");
    }

    if (match.maxOversPerInnings !== null && over > match.maxOversPerInnings) {
      throw Errors.badRequest(`Over ${over} exceeds match limit of ${match.maxOversPerInnings} overs.`);
    }

    const existing = await prisma.prediction.findUnique({
      where: {
        userId_matchId_innings_over: {
          userId: req.user!.id,
          matchId,
          innings,
          over,
        },
      },
    });
    if (existing) {
      throw Errors.conflict(`You have already submitted a prediction for innings ${innings}, over ${over}.`);
    }

    const targetInningsRow = match.innings.find((i) => i.inningsNumber === innings);
    const existingDeliveryInOver = await prisma.delivery.findFirst({
      where: { matchId, innings, overNumber: over - 1, isReleased: true },
      select: { id: true },
    });

    const check = canSubmitPredictionForOver(
      innings,
      over,
      match.currentInnings,
      targetInningsRow?.legalBalls ?? 0,
      Boolean(existingDeliveryInOver),
    );
    if (!check.allowed) {
      throw Errors.conflict(check.reason ?? "Predictions for this over are locked.");
    }

    const created = await prisma.prediction.create({
      data: {
        userId: req.user!.id,
        matchId,
        innings,
        over,
        bucket: bucketApiToDb(bucket),
      },
    });

    const dto: PredictionDTO = {
      id: created.id,
      userId: created.userId,
      matchId: created.matchId,
      innings: created.innings,
      over: created.over,
      bucket: bucketDbToApi(created.bucket),
      points: created.points,
      actualRuns: created.actualRuns,
      actualBucket: created.actualBucket ? bucketDbToApi(created.actualBucket) : null,
      settledAt: null,
      createdAt: created.createdAt.toISOString(),
    };
    res.status(201).json(dto);
  }),
);

apiRouter.get(
  "/matches/:id/leaderboard",
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const exists = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!exists) throw Errors.notFound("Match not found");

    const preds = await prisma.prediction.findMany({
      where: { matchId },
      include: { user: { select: { id: true, name: true } } },
    });

    const byUser = new Map<string, Omit<LeaderboardEntryDTO, "rank">>();
    for (const p of preds) {
      const entry = byUser.get(p.userId) ?? {
        userId: p.userId,
        name: p.user.name,
        totalPoints: 0,
        totalPredictions: 0,
        exactPredictions: 0,
        adjacentPredictions: 0,
      };
      entry.totalPredictions += 1;
      if (p.points !== null) {
        entry.totalPoints += p.points;
        if (p.points === 10) entry.exactPredictions += 1;
        else if (p.points === 3) entry.adjacentPredictions += 1;
      }
      byUser.set(p.userId, entry);
    }

    const sorted = [...byUser.values()].sort(
      (a, b) =>
        b.totalPoints - a.totalPoints ||
        b.exactPredictions - a.exactPredictions ||
        a.name.localeCompare(b.name),
    );

    const leaderboard: LeaderboardEntryDTO[] = sorted.map((e, idx) => ({
      rank: idx + 1,
      ...e,
    }));

    res.json({ matchId, leaderboard });
  }),
);

// ===== Chat =====
apiRouter.get(
  "/matches/:id/chat",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const exists = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!exists) throw Errors.notFound("Match not found");

    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? "50"), 10) || 50));
    const cursor = req.query.cursor ? String(req.query.cursor) : undefined;

    const rows = await prisma.chatMessage.findMany({
      where: { matchId, moderationStatus: "APPROVED" },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const messages: ChatMessageDTO[] = sliced.reverse().map((m) => ({
      id: m.id,
      matchId: m.matchId,
      userId: m.userId,
      userName: m.user.name,
      text: m.text,
      moderationStatus: m.moderationStatus,
      createdAt: m.createdAt.toISOString(),
    }));

    res.json({
      messages,
      nextCursor: hasMore ? sliced[0]?.id ?? null : null,
      hasMore,
    });
  }),
);

apiRouter.post(
  "/matches/:id/chat",
  requireAuth,
  chatRateLimit,
  validateBody(CreateChatMessageRequestSchema),
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const { text } = req.body as z.infer<typeof CreateChatMessageRequestSchema>;

    const exists = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!exists) throw Errors.notFound("Match not found");

    const moderation = await moderateChatMessage(text);
    const saved = await prisma.chatMessage.create({
      data: {
        userId: req.user!.id,
        matchId,
        text,
        moderationStatus: moderation.status,
        moderationReason: moderation.reason,
      },
      include: { user: { select: { id: true, name: true } } },
    });

    if (!moderation.approved) {
      throw Errors.unprocessable(
        moderation.reason ?? "Message rejected by moderation.",
        "MODERATION_REJECTED",
        { messageId: saved.id, moderationStatus: "REJECTED" },
      );
    }

    const dto: ChatMessageDTO = {
      id: saved.id,
      matchId: saved.matchId,
      userId: saved.userId,
      userName: saved.user.name,
      text: saved.text,
      moderationStatus: saved.moderationStatus,
      createdAt: saved.createdAt.toISOString(),
    };

    await matchEventBus.publish(matchId, {
      type: "chat",
      matchId,
      message: dto,
    });

    res.status(201).json(dto);
  }),
);

// ===== Ask the Match =====
apiRouter.post(
  "/matches/:id/ask",
  validateBody(AskMatchRequestSchema),
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const { question } = req.body as z.infer<typeof AskMatchRequestSchema>;
    const context = await buildGroundedMatchContext(matchId);
    const response = await askTheMatch(question, context);
    res.json(response);
  }),
);

// ===== Admin Replay Control =====
apiRouter.post(
  "/matches/:id/simulate",
  requireAuth,
  requireRole("ADMIN"),
  validateBody(ReplayControlRequestSchema),
  asyncHandler(async (req, res) => {
    const matchId = String(req.params.id);
    const { action, intervalMs } = req.body as z.infer<typeof ReplayControlRequestSchema>;
    const result = await controlReplayMatch(matchId, action, intervalMs);
    res.json(result);
  }),
);

// ===== Real Cricket News =====
apiRouter.get("/news/categories", (_req, res) => {
  res.json({ categories: NEWS_CATEGORIES });
});

apiRouter.get(
  "/news",
  asyncHandler(async (req, res) => {
    const categoryRaw = req.query.category ? String(req.query.category).toUpperCase() : "LATEST";
    const categoryParsed = NewsCategorySchema.safeParse(categoryRaw);
    if (!categoryParsed.success) {
      throw Errors.badRequest("Invalid news category filter");
    }

    const page = Number.parseInt(String(req.query.page ?? "1"), 10);
    const pageSize = Number.parseInt(String(req.query.pageSize ?? "12"), 10);
    const q = req.query.q ? String(req.query.q) : undefined;
    const refresh = req.query.refresh === "true";

    const response = await listCricketNews({
      category: categoryParsed.data,
      page: Number.isFinite(page) && page >= 1 ? page : 1,
      pageSize: Number.isFinite(pageSize) && pageSize >= 1 ? pageSize : 12,
      q,
      refresh,
    });
    res.json(response);
  }),
);

const newsAiRateLimit = createRateLimiter({
  name: "news-ai",
  maxRequests: 10,
  windowSeconds: 60,
  message: "Too many AI summary requests. Please wait a moment.",
});

apiRouter.post(
  "/news/summarize",
  newsAiRateLimit,
  validateBody(SummarizeNewsRequestSchema),
  asyncHandler(async (req, res) => {
    const { articleId } = req.body as z.infer<typeof SummarizeNewsRequestSchema>;
    const summary = await summarizeNewsArticle(articleId);
    res.json(summary);
  }),
);
