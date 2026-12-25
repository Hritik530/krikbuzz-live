-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('FAN', 'ADMIN');
CREATE TYPE "MatchFormat" AS ENUM ('TEST', 'ODI', 'T20', 'T10', 'OTHER');
CREATE TYPE "MatchStatus" AS ENUM ('UPCOMING', 'LIVE', 'INNINGS_BREAK', 'COMPLETED', 'ABANDONED', 'DELAYED');
CREATE TYPE "MatchMode" AS ENUM ('LIVE', 'REPLAY');
CREATE TYPE "DataFreshness" AS ENUM ('FRESH', 'DELAYED', 'STALE', 'UNAVAILABLE');
CREATE TYPE "PredictionBucket" AS ENUM ('ZERO_TO_FIVE', 'SIX_TO_TEN', 'ELEVEN_PLUS');
CREATE TYPE "ModerationStatus" AS ENUM ('APPROVED', 'REJECTED', 'PENDING_REVIEW');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'FAN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalTeamId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT,
    "logoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalPlayerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "battingStyle" TEXT,
    "bowlingStyle" TEXT,
    "imageUrl" TEXT,
    "teamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalMatchId" TEXT NOT NULL,
    "seriesName" TEXT,
    "title" TEXT NOT NULL,
    "format" "MatchFormat" NOT NULL DEFAULT 'OTHER',
    "teamAId" TEXT NOT NULL,
    "teamBId" TEXT NOT NULL,
    "venue" TEXT,
    "tossText" TEXT,
    "tossWinnerTeamId" TEXT,
    "tossDecision" TEXT,
    "startTime" TIMESTAMP(3),
    "status" "MatchStatus" NOT NULL DEFAULT 'UPCOMING',
    "statusNote" TEXT,
    "matchMode" "MatchMode" NOT NULL DEFAULT 'LIVE',
    "currentInnings" INTEGER NOT NULL DEFAULT 1,
    "maxOversPerInnings" INTEGER,
    "targetRuns" INTEGER,
    "resultText" TEXT,
    "winnerTeamId" TEXT,
    "dataFreshness" "DataFreshness" NOT NULL DEFAULT 'UNAVAILABLE',
    "sourceUpdatedAt" TIMESTAMP(3),
    "fetchedAt" TIMESTAMP(3),
    "lastSuccessfulSyncAt" TIMESTAMP(3),
    "lastSyncError" TEXT,
    "scoreReconciled" BOOLEAN NOT NULL DEFAULT true,
    "discrepancyNote" TEXT,
    "replayActive" BOOLEAN NOT NULL DEFAULT false,
    "replayCursorSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Innings" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "battingTeamId" TEXT NOT NULL,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "oversDisplay" TEXT NOT NULL DEFAULT '0.0',
    "extrasTotal" INTEGER NOT NULL DEFAULT 0,
    "wides" INTEGER NOT NULL DEFAULT 0,
    "noBalls" INTEGER NOT NULL DEFAULT 0,
    "byes" INTEGER NOT NULL DEFAULT 0,
    "legByes" INTEGER NOT NULL DEFAULT 0,
    "penalties" INTEGER NOT NULL DEFAULT 0,
    "providerRuns" INTEGER,
    "providerWkts" INTEGER,
    "providerOvers" TEXT,
    "isCompleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "innings" INTEGER NOT NULL,
    "overNumber" INTEGER NOT NULL,
    "ballNumber" INTEGER NOT NULL,
    "battingTeamId" TEXT NOT NULL,
    "bowlingTeamId" TEXT,
    "batterId" TEXT,
    "nonStrikerId" TEXT,
    "bowlerId" TEXT,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "extras" INTEGER NOT NULL DEFAULT 0,
    "extraType" TEXT,
    "wides" INTEGER NOT NULL DEFAULT 0,
    "noBalls" INTEGER NOT NULL DEFAULT 0,
    "byes" INTEGER NOT NULL DEFAULT 0,
    "legByes" INTEGER NOT NULL DEFAULT 0,
    "penalty" INTEGER NOT NULL DEFAULT 0,
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "wicket" BOOLEAN NOT NULL DEFAULT false,
    "dismissalType" TEXT,
    "dismissedBatterId" TEXT,
    "isLegalDelivery" BOOLEAN NOT NULL DEFAULT true,
    "isReleased" BOOLEAN NOT NULL DEFAULT true,
    "isCorrected" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "rawEventSummary" TEXT,
    "providerTimestamp" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BattingScorecard" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "innings" INTEGER NOT NULL,
    "playerId" TEXT NOT NULL,
    "battingOrder" INTEGER NOT NULL DEFAULT 0,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "balls" INTEGER NOT NULL DEFAULT 0,
    "fours" INTEGER NOT NULL DEFAULT 0,
    "sixes" INTEGER NOT NULL DEFAULT 0,
    "strikeRate" DOUBLE PRECISION,
    "isOut" BOOLEAN NOT NULL DEFAULT false,
    "dismissalText" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BattingScorecard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BowlingScorecard" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "innings" INTEGER NOT NULL,
    "playerId" TEXT NOT NULL,
    "oversDisplay" TEXT NOT NULL DEFAULT '0.0',
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "maidens" INTEGER NOT NULL DEFAULT 0,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "economy" DOUBLE PRECISION,
    "wides" INTEGER NOT NULL DEFAULT 0,
    "noBalls" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BowlingScorecard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prediction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "innings" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "bucket" "PredictionBucket" NOT NULL,
    "points" INTEGER,
    "actualRuns" INTEGER,
    "actualBucket" "PredictionBucket",
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "moderationStatus" "ModerationStatus" NOT NULL DEFAULT 'APPROVED',
    "moderationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Commentary" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "aiGenerated" BOOLEAN NOT NULL DEFAULT true,
    "aiProvider" TEXT,
    "aiModel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Commentary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderSyncLog" (
    "id" TEXT NOT NULL,
    "matchId" TEXT,
    "provider" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "statusCode" INTEGER,
    "latencyMs" INTEGER,
    "freshness" "DataFreshness",
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProviderSyncLog_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_email_idx" ON "User"("email");

CREATE UNIQUE INDEX "Team_provider_externalTeamId_key" ON "Team"("provider", "externalTeamId");
CREATE INDEX "Team_name_idx" ON "Team"("name");

CREATE UNIQUE INDEX "Player_provider_externalPlayerId_key" ON "Player"("provider", "externalPlayerId");
CREATE INDEX "Player_teamId_idx" ON "Player"("teamId");
CREATE INDEX "Player_name_idx" ON "Player"("name");

CREATE UNIQUE INDEX "Match_provider_externalMatchId_key" ON "Match"("provider", "externalMatchId");
CREATE INDEX "Match_status_matchMode_idx" ON "Match"("status", "matchMode");
CREATE INDEX "Match_startTime_idx" ON "Match"("startTime");
CREATE INDEX "Match_dataFreshness_idx" ON "Match"("dataFreshness");

CREATE UNIQUE INDEX "Innings_matchId_inningsNumber_key" ON "Innings"("matchId", "inningsNumber");
CREATE INDEX "Innings_matchId_idx" ON "Innings"("matchId");

CREATE UNIQUE INDEX "Delivery_matchId_seq_key" ON "Delivery"("matchId", "seq");
CREATE UNIQUE INDEX "Delivery_matchId_providerEventId_key" ON "Delivery"("matchId", "providerEventId");
CREATE INDEX "Delivery_matchId_innings_overNumber_idx" ON "Delivery"("matchId", "innings", "overNumber");
CREATE INDEX "Delivery_matchId_isReleased_seq_idx" ON "Delivery"("matchId", "isReleased", "seq");

CREATE UNIQUE INDEX "BattingScorecard_matchId_innings_playerId_key" ON "BattingScorecard"("matchId", "innings", "playerId");
CREATE INDEX "BattingScorecard_matchId_innings_idx" ON "BattingScorecard"("matchId", "innings");

CREATE UNIQUE INDEX "BowlingScorecard_matchId_innings_playerId_key" ON "BowlingScorecard"("matchId", "innings", "playerId");
CREATE INDEX "BowlingScorecard_matchId_innings_idx" ON "BowlingScorecard"("matchId", "innings");

CREATE UNIQUE INDEX "Prediction_userId_matchId_innings_over_key" ON "Prediction"("userId", "matchId", "innings", "over");
CREATE INDEX "Prediction_matchId_innings_over_idx" ON "Prediction"("matchId", "innings", "over");
CREATE INDEX "Prediction_matchId_points_idx" ON "Prediction"("matchId", "points");

CREATE INDEX "ChatMessage_matchId_createdAt_idx" ON "ChatMessage"("matchId", "createdAt");
CREATE INDEX "ChatMessage_userId_createdAt_idx" ON "ChatMessage"("userId", "createdAt");

CREATE UNIQUE INDEX "Commentary_deliveryId_key" ON "Commentary"("deliveryId");
CREATE INDEX "Commentary_matchId_createdAt_idx" ON "Commentary"("matchId", "createdAt");

CREATE INDEX "ProviderSyncLog_provider_createdAt_idx" ON "ProviderSyncLog"("provider", "createdAt");
CREATE INDEX "ProviderSyncLog_matchId_createdAt_idx" ON "ProviderSyncLog"("matchId", "createdAt");

-- Foreign Keys
ALTER TABLE "Player" ADD CONSTRAINT "Player_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Match" ADD CONSTRAINT "Match_teamAId_fkey" FOREIGN KEY ("teamAId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Match" ADD CONSTRAINT "Match_teamBId_fkey" FOREIGN KEY ("teamBId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_battingTeamId_fkey" FOREIGN KEY ("battingTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_battingTeamId_fkey" FOREIGN KEY ("battingTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_bowlingTeamId_fkey" FOREIGN KEY ("bowlingTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_batterId_fkey" FOREIGN KEY ("batterId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_nonStrikerId_fkey" FOREIGN KEY ("nonStrikerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_bowlerId_fkey" FOREIGN KEY ("bowlerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_dismissedBatterId_fkey" FOREIGN KEY ("dismissedBatterId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BattingScorecard" ADD CONSTRAINT "BattingScorecard_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BattingScorecard" ADD CONSTRAINT "BattingScorecard_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BowlingScorecard" ADD CONSTRAINT "BowlingScorecard_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BowlingScorecard" ADD CONSTRAINT "BowlingScorecard_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Commentary" ADD CONSTRAINT "Commentary_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Commentary" ADD CONSTRAINT "Commentary_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProviderSyncLog" ADD CONSTRAINT "ProviderSyncLog_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE SET NULL ON UPDATE CASCADE;
