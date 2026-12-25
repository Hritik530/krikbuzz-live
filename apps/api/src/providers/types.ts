import type { MatchFormat, MatchStatus } from "@krikbuzz/shared-types";

export interface NormalizedTeam {
  externalTeamId: string;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
}

export interface NormalizedPlayer {
  externalPlayerId: string;
  name: string;
  role: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  imageUrl: string | null;
  externalTeamId: string | null;
}

export interface NormalizedInningsScore {
  inningsNumber: number;
  externalBattingTeamId: string;
  runs: number;
  wickets: number;
  overs: string;
}

export interface NormalizedMatch {
  provider: string;
  externalMatchId: string;
  seriesName: string | null;
  title: string;
  format: MatchFormat;
  teamA: NormalizedTeam;
  teamB: NormalizedTeam;
  venue: string | null;
  tossText: string | null;
  tossWinnerExternalTeamId: string | null;
  tossDecision: string | null;
  startTime: Date | null;
  status: MatchStatus;
  statusNote: string | null;
  currentInnings: number;
  maxOversPerInnings: number | null;
  targetRuns: number | null;
  resultText: string | null;
  winnerExternalTeamId: string | null;
  sourceUpdatedAt: Date | null;
  inningsScores: NormalizedInningsScore[];
}

export interface NormalizedBattingRow {
  innings: number;
  player: NormalizedPlayer;
  battingOrder: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number | null;
  isOut: boolean;
  dismissalText: string | null;
}

export interface NormalizedBowlingRow {
  innings: number;
  player: NormalizedPlayer;
  overs: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number | null;
  wides: number;
  noBalls: number;
}

export interface NormalizedBall {
  providerEventId: string;
  innings: number;
  overNumber: number;
  ballNumber: number;
  externalBattingTeamId: string;
  externalBowlingTeamId: string | null;
  batter: NormalizedPlayer | null;
  nonStriker: NormalizedPlayer | null;
  bowler: NormalizedPlayer | null;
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
  dismissedBatter: NormalizedPlayer | null;
  isLegalDelivery: boolean;
  rawEventSummary: string | null;
  providerTimestamp: Date | null;
}

export interface NormalizedScorecard {
  externalMatchId: string;
  inningsScores: NormalizedInningsScore[];
  batting: NormalizedBattingRow[];
  bowling: NormalizedBowlingRow[];
  sourceUpdatedAt: Date | null;
}

export interface NormalizedMatchDetails extends NormalizedMatch {
  players: NormalizedPlayer[];
  scorecard: NormalizedScorecard | null;
  balls: NormalizedBall[];
}

export interface NormalizedMatchResult {
  externalMatchId: string;
  status: MatchStatus;
  resultText: string | null;
  winnerExternalTeamId: string | null;
  sourceUpdatedAt: Date | null;
}

export interface ProviderCapabilities {
  providerName: string;
  configured: boolean;
  supportsLiveScores: boolean;
  supportsBallByBall: boolean;
  supportsScorecard: boolean;
  supportsPlayerMetadata: boolean;
  recommendedPollSeconds: number;
  rateLimitNote: string;
}

export interface CricketDataProvider {
  readonly name: string;
  readonly capabilities: ProviderCapabilities;
  getLiveMatches(): Promise<NormalizedMatch[]>;
  getUpcomingMatches(): Promise<NormalizedMatch[]>;
  getRecentMatches(): Promise<NormalizedMatch[]>;
  getMatchDetails(externalMatchId: string): Promise<NormalizedMatchDetails>;
  getLiveScore(externalMatchId: string): Promise<NormalizedInningsScore[]>;
  getScorecard(externalMatchId: string): Promise<NormalizedScorecard>;
  getBallByBall(externalMatchId: string): Promise<NormalizedBall[]>;
  getMatchResult(externalMatchId: string): Promise<NormalizedMatchResult>;
}
