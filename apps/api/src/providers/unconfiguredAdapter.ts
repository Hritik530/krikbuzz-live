import { Errors } from "../utils/errors.js";
import type {
  CricketDataProvider,
  NormalizedBall,
  NormalizedInningsScore,
  NormalizedMatch,
  NormalizedMatchDetails,
  NormalizedMatchResult,
  NormalizedScorecard,
  ProviderCapabilities,
} from "./types.js";

/**
 * Used when no valid CRICKET_PROVIDER_API_KEY is configured.
 * Strictly returns empty results or explicit 503 errors — NEVER invents fake cricket data.
 */
export class UnconfiguredCricketProvider implements CricketDataProvider {
  public readonly name = "unconfigured";
  public readonly capabilities: ProviderCapabilities = {
    providerName: "unconfigured",
    configured: false,
    supportsLiveScores: false,
    supportsBallByBall: false,
    supportsScorecard: false,
    supportsPlayerMetadata: false,
    recommendedPollSeconds: 60,
    rateLimitNote: "No cricket data provider API key configured.",
  };

  public async getLiveMatches(): Promise<NormalizedMatch[]> {
    return [];
  }

  public async getUpcomingMatches(): Promise<NormalizedMatch[]> {
    return [];
  }

  public async getRecentMatches(): Promise<NormalizedMatch[]> {
    return [];
  }

  public async getMatchDetails(_externalMatchId: string): Promise<NormalizedMatchDetails> {
    throw Errors.serviceUnavailable(
      "Live cricket data provider is not configured. Set CRICKET_PROVIDER and CRICKET_PROVIDER_API_KEY.",
      "PROVIDER_NOT_CONFIGURED",
    );
  }

  public async getLiveScore(_externalMatchId: string): Promise<NormalizedInningsScore[]> {
    return [];
  }

  public async getScorecard(_externalMatchId: string): Promise<NormalizedScorecard> {
    throw Errors.serviceUnavailable(
      "Live cricket data provider is not configured.",
      "PROVIDER_NOT_CONFIGURED",
    );
  }

  public async getBallByBall(_externalMatchId: string): Promise<NormalizedBall[]> {
    return [];
  }

  public async getMatchResult(_externalMatchId: string): Promise<NormalizedMatchResult> {
    throw Errors.serviceUnavailable(
      "Live cricket data provider is not configured.",
      "PROVIDER_NOT_CONFIGURED",
    );
  }
}
