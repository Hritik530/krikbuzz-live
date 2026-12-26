import { z } from "zod";

export const UserRoleSchema = z.enum(["FAN", "ADMIN"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const MatchFormatSchema = z.enum(["TEST", "ODI", "T20", "T10", "OTHER"]);
export type MatchFormat = z.infer<typeof MatchFormatSchema>;

export const MatchStatusSchema = z.enum([
  "UPCOMING",
  "LIVE",
  "INNINGS_BREAK",
  "COMPLETED",
  "ABANDONED",
  "DELAYED",
]);
export type MatchStatus = z.infer<typeof MatchStatusSchema>;

export const MatchModeSchema = z.enum(["LIVE", "REPLAY"]);
export type MatchMode = z.infer<typeof MatchModeSchema>;

export const DataFreshnessSchema = z.enum(["FRESH", "DELAYED", "STALE", "UNAVAILABLE"]);
export type DataFreshness = z.infer<typeof DataFreshnessSchema>;

export const PredictionBucketApiSchema = z.enum(["0-5", "6-10", "11+"]);
export type PredictionBucketApi = z.infer<typeof PredictionBucketApiSchema>;

export const ModerationStatusSchema = z.enum(["APPROVED", "REJECTED", "PENDING_REVIEW"]);
export type ModerationStatus = z.infer<typeof ModerationStatusSchema>;

// ===== Auth Contracts =====
export const SignupRequestSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(2).max(80),
});
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const PublicUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  role: UserRoleSchema,
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const AuthResponseSchema = z.object({
  token: z.string(),
  user: PublicUserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

// ===== Core Match Contracts =====
export interface TeamDTO {
  id: string;
  externalTeamId: string;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
}

export interface PlayerDTO {
  id: string;
  externalPlayerId: string;
  name: string;
  role: string | null;
  imageUrl: string | null;
  teamId: string | null;
}

export interface FreshnessMeta {
  sourceProvider: string;
  externalMatchId: string;
  sourceUpdatedAt: string | null;
  fetchedAt: string | null;
  lastSuccessfulSyncAt: string | null;
  dataFreshness: DataFreshness;
  matchMode: MatchMode;
}

export interface InningsSummaryDTO {
  inningsNumber: number;
  battingTeamId: string;
  battingTeamName: string;
  battingTeamShortName: string | null;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number | null;
  extrasTotal: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
  isCompleted: boolean;
  providerRuns: number | null;
  providerWkts: number | null;
  providerOvers: string | null;
}

export interface MatchListItemDTO extends FreshnessMeta {
  id: string;
  title: string;
  seriesName: string | null;
  format: MatchFormat;
  venue: string | null;
  startTime: string | null;
  status: MatchStatus;
  statusNote: string | null;
  resultText: string | null;
  currentInnings: number;
  teamA: TeamDTO;
  teamB: TeamDTO;
  innings: InningsSummaryDTO[];
  targetRuns: number | null;
  requiredRunRate: number | null;
  remainingRuns: number | null;
  remainingLegalBalls: number | null;
  scoreReconciled: boolean;
  discrepancyNote: string | null;
  replayActive: boolean;
}

export interface MatchDetailDTO extends MatchListItemDTO {
  tossText: string | null;
  maxOversPerInnings: number | null;
  lastSeq: number;
  activeBatters: Array<{
    playerId: string;
    name: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    strikeRate: number | null;
  }>;
  activeBowler: {
    playerId: string;
    name: string;
    overs: string;
    maidens: number;
    runs: number;
    wickets: number;
    economy: number | null;
  } | null;
  lastWicket: {
    seq: number;
    innings: number;
    overBall: string;
    batterName: string | null;
    bowlerName: string | null;
    dismissalType: string | null;
  } | null;
}

export interface MatchesListResponse {
  matches: MatchListItemDTO[];
  providerConfigured: boolean;
  providerName: string;
  message: string | null;
}

export interface BattingEntryDTO {
  playerId: string;
  externalPlayerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number | null;
  isOut: boolean;
  dismissalText: string | null;
}

export interface BowlingEntryDTO {
  playerId: string;
  externalPlayerId: string;
  name: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number | null;
  wides: number;
  noBalls: number;
}

export interface ScorecardInningsDTO {
  inningsNumber: number;
  battingTeam: TeamDTO;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number | null;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    penalties: number;
  };
  batting: BattingEntryDTO[];
  bowling: BowlingEntryDTO[];
  fallOfWickets: Array<{
    wicketNumber: number;
    score: number;
    overBall: string;
    batterName: string | null;
    dismissalType: string | null;
  }>;
}

export interface ScorecardResponseDTO extends FreshnessMeta {
  matchId: string;
  title: string;
  status: MatchStatus;
  scoreReconciled: boolean;
  discrepancyNote: string | null;
  innings: ScorecardInningsDTO[];
}

export interface DeliveryDTO {
  seq: number;
  providerEventId: string;
  innings: number;
  overNumber: number;
  ballNumber: number;
  battingTeamId: string;
  batterName: string | null;
  bowlerName: string | null;
  runs: number;
  extras: number;
  extraType: string | null;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty: number;
  totalRuns: number;
  wicket: boolean;
  dismissalType: string | null;
  dismissedBatterName: string | null;
  isLegalDelivery: boolean;
  isCorrected: boolean;
  revision: number;
  providerTimestamp: string | null;
  rawEventSummary: string | null;
  commentary: {
    text: string;
    aiGenerated: boolean;
    aiModel: string | null;
  } | null;
}

export interface BallsResponseDTO {
  balls: DeliveryDTO[];
  lastSeq: number;
}

// ===== Predictions & Leaderboard =====
export const CreatePredictionRequestSchema = z.object({
  innings: z.number().int().min(1).max(4),
  over: z.number().int().min(1).max(200),
  bucket: PredictionBucketApiSchema,
});
export type CreatePredictionRequest = z.infer<typeof CreatePredictionRequestSchema>;

export interface PredictionDTO {
  id: string;
  userId: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucketApi;
  points: number | null;
  actualRuns: number | null;
  actualBucket: PredictionBucketApi | null;
  settledAt: string | null;
  createdAt: string;
}

export interface LeaderboardEntryDTO {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  totalPredictions: number;
  exactPredictions: number;
  adjacentPredictions: number;
}

export interface LeaderboardResponseDTO {
  matchId: string;
  leaderboard: LeaderboardEntryDTO[];
}

// ===== Chat =====
export const CreateChatMessageRequestSchema = z.object({
  text: z.string().trim().min(1, "Message cannot be empty").max(500, "Message too long"),
});
export type CreateChatMessageRequest = z.infer<typeof CreateChatMessageRequestSchema>;

export interface ChatMessageDTO {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  moderationStatus: ModerationStatus;
  createdAt: string;
}

export interface ChatHistoryResponseDTO {
  messages: ChatMessageDTO[];
  nextCursor: string | null;
  hasMore: boolean;
}

// ===== Ask the Match =====
export const AskMatchRequestSchema = z.object({
  question: z.string().trim().min(2, "Question is too short").max(400, "Question is too long"),
});
export type AskMatchRequest = z.infer<typeof AskMatchRequestSchema>;

export interface AskMatchResponseDTO {
  answer: string;
  verified: boolean;
  dataFreshness: DataFreshness;
  sourceUpdatedAt: string | null;
  factsUsed: string[];
}

// ===== Replay Control (Admin Only) =====
export const ReplayControlRequestSchema = z.object({
  action: z.enum(["start", "pause", "reset", "step"]).default("start"),
  intervalMs: z.number().int().min(500).max(15000).optional(),
});
export type ReplayControlRequest = z.infer<typeof ReplayControlRequestSchema>;

export interface ReplayControlResponseDTO {
  matchId: string;
  matchMode: MatchMode;
  replayActive: boolean;
  cursorSeq: number;
  totalStoredDeliveries: number;
  message: string;
}

// ===== WebSocket Events =====
export type WsServerEvent =
  | {
      type: "connected";
      matchId: string;
      lastSeq: number;
      matchMode: MatchMode;
      dataFreshness: DataFreshness;
    }
  | {
      type: "ball";
      matchId: string;
      seq: number;
      delivery: DeliveryDTO;
    }
  | {
      type: "ball_correction";
      matchId: string;
      seq: number;
      delivery: DeliveryDTO;
    }
  | {
      type: "score_update";
      matchId: string;
      match: MatchDetailDTO;
    }
  | {
      type: "commentary";
      matchId: string;
      deliverySeq: number;
      deliveryId: string;
      text: string;
      aiGenerated: boolean;
      aiModel: string | null;
    }
  | {
      type: "chat";
      matchId: string;
      message: ChatMessageDTO;
    }
  | {
      type: "prediction_settled";
      matchId: string;
      innings: number;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucketApi;
    }
  | {
      type: "error";
      message: string;
      code?: string;
    };

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface HealthResponse {
  status: "ok" | "degraded";
  timestamp?: string;
  provider?: {
    name: string;
    configured: boolean;
  };
}

// Helper for mapping PredictionBucket DB enum <-> API string
export function bucketApiToDb(bucket: PredictionBucketApi): "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS" {
  switch (bucket) {
    case "0-5":
      return "ZERO_TO_FIVE";
    case "6-10":
      return "SIX_TO_TEN";
    case "11+":
      return "ELEVEN_PLUS";
  }
}

export function bucketDbToApi(bucket: "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS"): PredictionBucketApi {
  switch (bucket) {
    case "ZERO_TO_FIVE":
      return "0-5";
    case "SIX_TO_TEN":
      return "6-10";
    case "ELEVEN_PLUS":
      return "11+";
  }
}

// ===== Cricket News Contracts =====
export const NewsCategorySchema = z.enum([
  "LATEST",
  "INTERNATIONAL",
  "INDIA",
  "WOMENS",
  "TEST",
  "ODI",
  "T20",
  "LEAGUES",
  "PLAYER",
  "SERIES",
]);
export type NewsCategory = z.infer<typeof NewsCategorySchema>;

export interface NewsCategoryMeta {
  id: NewsCategory;
  label: string;
}

export const NEWS_CATEGORIES: NewsCategoryMeta[] = [
  { id: "LATEST", label: "Latest Cricket News" },
  { id: "INTERNATIONAL", label: "International Cricket" },
  { id: "INDIA", label: "India Cricket" },
  { id: "WOMENS", label: "Women's Cricket" },
  { id: "TEST", label: "Test Cricket" },
  { id: "ODI", label: "ODI Cricket" },
  { id: "T20", label: "T20 Cricket" },
  { id: "LEAGUES", label: "IPL & T20 Leagues" },
  { id: "PLAYER", label: "Player News" },
  { id: "SERIES", label: "Series & Tournaments" },
];

export interface NewsArticleDTO {
  id: string;
  title: string;
  summary: string | null;
  aiSummary: string | null;
  isAiSummary: boolean;
  url: string;
  imageUrl: string | null;
  sourceName: string;
  publishedAt: string | null;
  category: NewsCategory;
  categories: NewsCategory[];
}

export interface NewsListResponseDTO {
  articles: NewsArticleDTO[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  providerConfigured: boolean;
  providerName: string;
  cached: boolean;
  fetchedAt: string | null;
  aiSummariesAvailable: boolean;
  message: string | null;
}

export const SummarizeNewsRequestSchema = z.object({
  articleId: z.string().trim().min(1).max(256),
});
export type SummarizeNewsRequest = z.infer<typeof SummarizeNewsRequestSchema>;

export interface SummarizeNewsResponseDTO {
  articleId: string;
  aiSummary: string;
  isAiSummary: true;
  sourceUrl: string;
  sourceName: string;
  model: string;
  disclaimer: string;
}
