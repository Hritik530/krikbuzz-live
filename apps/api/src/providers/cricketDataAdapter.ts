import type { MatchFormat, MatchStatus } from "@krikbuzz/shared-types";
import { z } from "zod";
import { getDefaultMaxOvers } from "../modules/matches/scoringEngine.js";
import { ProviderHttpError, ResilientProviderClient } from "./httpClient.js";
import type {
  CricketDataProvider,
  NormalizedBall,
  NormalizedBattingRow,
  NormalizedBowlingRow,
  NormalizedInningsScore,
  NormalizedMatch,
  NormalizedMatchDetails,
  NormalizedMatchResult,
  NormalizedScorecard,
  NormalizedTeam,
  ProviderCapabilities,
} from "./types.js";

const CdTeamInfoSchema = z.object({
  name: z.string(),
  shortname: z.string().nullable().optional(),
  img: z.string().nullable().optional(),
});

const CdScoreSchema = z.object({
  r: z.number().default(0),
  w: z.number().default(0),
  o: z.union([z.number(), z.string()]).default(0),
  inning: z.string().default("Inning 1"),
});

const CdMatchSchema = z.object({
  id: z.string(),
  name: z.string(),
  matchType: z.string().optional(),
  status: z.string().optional(),
  venue: z.string().nullable().optional(),
  date: z.string().optional(),
  dateTimeGMT: z.string().nullable().optional(),
  teams: z.array(z.string()).default([]),
  teamInfo: z.array(CdTeamInfoSchema).optional(),
  score: z.array(CdScoreSchema).optional(),
  series_id: z.string().nullable().optional(),
  bbbEnabled: z.boolean().optional(),
  matchStarted: z.boolean().optional(),
  matchEnded: z.boolean().optional(),
});

const CdScorecardResponseSchema = z.object({
  status: z.string(),
  data: CdMatchSchema.extend({
    scorecard: z
      .array(
        z.object({
          inning: z.string(),
          batting: z
            .array(
              z.object({
                batsman: z.object({ id: z.string(), name: z.string() }),
                "dismissal-text": z.string().optional(),
                r: z.number().default(0),
                b: z.number().default(0),
                "4s": z.number().default(0),
                "6s": z.number().default(0),
                sr: z.number().nullable().optional(),
              }),
            )
            .optional(),
          bowling: z
            .array(
              z.object({
                bowler: z.object({ id: z.string(), name: z.string() }),
                o: z.union([z.number(), z.string()]).default(0),
                m: z.number().default(0),
                r: z.number().default(0),
                w: z.number().default(0),
                nb: z.number().optional(),
                wd: z.number().optional(),
                eco: z.number().nullable().optional(),
              }),
            )
            .optional(),
        }),
      )
      .optional(),
  }),
});

const CdListResponseSchema = z.object({
  status: z.string(),
  data: z.array(CdMatchSchema).default([]),
});

const CdSingleResponseSchema = z.object({
  status: z.string(),
  data: CdMatchSchema,
});

function mapFormat(type?: string): MatchFormat {
  const v = (type ?? "").toLowerCase();
  if (v === "test") return "TEST";
  if (v === "odi") return "ODI";
  if (v === "t10") return "T10";
  if (v === "t20") return "T20";
  return "OTHER";
}

function mapStatus(m: z.infer<typeof CdMatchSchema>): MatchStatus {
  const txt = (m.status ?? "").toLowerCase();
  if (m.matchEnded || txt.includes("won by") || txt.includes("drawn") || txt.includes("tied")) {
    return "COMPLETED";
  }
  if (txt.includes("abandon") || txt.includes("no result") || txt.includes("cancelled")) {
    return "ABANDONED";
  }
  if (txt.includes("innings break")) return "INNINGS_BREAK";
  if (txt.includes("rain") || txt.includes("delayed") || txt.includes("stumps")) return "DELAYED";
  if (m.matchStarted) return "LIVE";
  return "UPCOMING";
}

function slugId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function oversToLegalBalls(overs: number | string): number {
  const [o, b] = String(overs).split(".");
  return (Number.parseInt(o ?? "0", 10) || 0) * 6 + (Number.parseInt(b ?? "0", 10) || 0);
}

export class CricketDataOrgAdapter implements CricketDataProvider {
  public readonly name = "cricketdata";
  public readonly capabilities: ProviderCapabilities = {
    providerName: "cricketdata",
    configured: true,
    supportsLiveScores: true,
    supportsBallByBall: false, // Ball-by-ball requires Fantasy API add-on; never fabricate balls
    supportsScorecard: true,
    supportsPlayerMetadata: true,
    recommendedPollSeconds: 30,
    rateLimitNote: "Daily quota (Free: 100 hits/day, Plan S: 2,000/day, Plan M: 10,000/day)",
  };

  private readonly client = new ResilientProviderClient("cricketdata");
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl?: string,
  ) {
    this.baseUrl = (baseUrl || "https://api.cricapi.com/v1").replace(/\/+$/, "");
  }

  private buildUrl(endpoint: string, params: Record<string, string> = {}): string {
    const url = new URL(`${this.baseUrl}${endpoint}`);
    url.searchParams.set("apikey", this.apiKey);
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
    return url.toString();
  }

  private mapMatch(m: z.infer<typeof CdMatchSchema>): NormalizedMatch {
    const infoA = m.teamInfo?.[0];
    const infoB = m.teamInfo?.[1];
    const nameA = infoA?.name ?? m.teams[0] ?? "Unknown Team A";
    const nameB = infoB?.name ?? m.teams[1] ?? "Unknown Team B";

    const teamA: NormalizedTeam = {
      externalTeamId: `cd-${slugId(infoA?.shortname || nameA)}`,
      name: nameA,
      shortName: infoA?.shortname ?? null,
      logoUrl: infoA?.img ?? null,
    };
    const teamB: NormalizedTeam = {
      externalTeamId: `cd-${slugId(infoB?.shortname || nameB)}`,
      name: nameB,
      shortName: infoB?.shortname ?? null,
      logoUrl: infoB?.img ?? null,
    };

    const format = mapFormat(m.matchType);
    const status = mapStatus(m);
    const inningsScores: NormalizedInningsScore[] = (m.score ?? []).map((s, idx) => {
      const battingTeam = s.inning.toLowerCase().includes(teamB.name.toLowerCase()) ? teamB : teamA;
      return {
        inningsNumber: idx + 1,
        externalBattingTeamId: battingTeam.externalTeamId,
        runs: s.r,
        wickets: s.w,
        overs: String(s.o),
      };
    });

    const currentInnings = inningsScores.length > 0 ? inningsScores.length : 1;
    const targetRuns =
      format !== "TEST" && inningsScores.length >= 2 ? inningsScores[0].runs + 1 : null;

    return {
      provider: this.name,
      externalMatchId: m.id,
      seriesName: m.series_id ?? null,
      title: m.name,
      format,
      teamA,
      teamB,
      venue: m.venue ?? null,
      tossText: null,
      tossWinnerExternalTeamId: null,
      tossDecision: null,
      startTime: m.dateTimeGMT ? new Date(`${m.dateTimeGMT}Z`) : m.date ? new Date(m.date) : null,
      status,
      statusNote: m.status ?? null,
      currentInnings,
      maxOversPerInnings: getDefaultMaxOvers(format),
      targetRuns,
      resultText: status === "COMPLETED" ? m.status ?? null : null,
      winnerExternalTeamId: null,
      sourceUpdatedAt: new Date(),
      inningsScores,
    };
  }

  public async getLiveMatches(): Promise<NormalizedMatch[]> {
    const url = this.buildUrl("/currentMatches", { offset: "0" });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = CdListResponseSchema.parse(data);
    if (parsed.status !== "success") {
      throw new ProviderHttpError("CricketData.org returned non-success status", 502, true);
    }
    return parsed.data.map((m) => this.mapMatch(m)).filter((m) => m.status === "LIVE" || m.status === "INNINGS_BREAK" || m.status === "DELAYED");
  }

  public async getUpcomingMatches(): Promise<NormalizedMatch[]> {
    const url = this.buildUrl("/currentMatches", { offset: "0" });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = CdListResponseSchema.parse(data);
    if (parsed.status !== "success") return [];
    return parsed.data.map((m) => this.mapMatch(m)).filter((m) => m.status === "UPCOMING");
  }

  public async getRecentMatches(): Promise<NormalizedMatch[]> {
    const url = this.buildUrl("/currentMatches", { offset: "0" });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = CdListResponseSchema.parse(data);
    if (parsed.status !== "success") return [];
    return parsed.data.map((m) => this.mapMatch(m)).filter((m) => m.status === "COMPLETED");
  }

  public async getMatchDetails(externalMatchId: string): Promise<NormalizedMatchDetails> {
    const url = this.buildUrl("/match_info", { id: externalMatchId });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = CdSingleResponseSchema.parse(data);
    if (parsed.status !== "success") {
      throw new ProviderHttpError("Failed to fetch match info from CricketData.org", 502, true);
    }
    const base = this.mapMatch(parsed.data);
    let scorecard: NormalizedScorecard | null = null;
    try {
      scorecard = await this.getScorecard(externalMatchId);
    } catch {
      scorecard = null;
    }
    return {
      ...base,
      players: [],
      scorecard,
      balls: [],
    };
  }

  public async getLiveScore(externalMatchId: string): Promise<NormalizedInningsScore[]> {
    const details = await this.getMatchDetails(externalMatchId);
    return details.inningsScores;
  }

  public async getScorecard(externalMatchId: string): Promise<NormalizedScorecard> {
    const url = this.buildUrl("/match_scorecard", { id: externalMatchId });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = CdScorecardResponseSchema.parse(data);
    if (parsed.status !== "success") {
      throw new ProviderHttpError("Failed to fetch scorecard from CricketData.org", 502, true);
    }
    const base = this.mapMatch(parsed.data);
    const batting: NormalizedBattingRow[] = [];
    const bowling: NormalizedBowlingRow[] = [];

    (parsed.data.scorecard ?? []).forEach((inn, idx) => {
      const innings = idx + 1;
      (inn.batting ?? []).forEach((b, bIdx) => {
        const dismissal = b["dismissal-text"] ?? null;
        batting.push({
          innings,
          player: {
            externalPlayerId: b.batsman.id,
            name: b.batsman.name,
            role: null,
            battingStyle: null,
            bowlingStyle: null,
            imageUrl: null,
            externalTeamId: null,
          },
          battingOrder: bIdx + 1,
          runs: b.r,
          balls: b.b,
          fours: b["4s"],
          sixes: b["6s"],
          strikeRate: b.sr ?? (b.b > 0 ? Number(((b.r / b.b) * 100).toFixed(2)) : null),
          isOut: Boolean(dismissal && !dismissal.toLowerCase().includes("not out")),
          dismissalText: dismissal,
        });
      });

      (inn.bowling ?? []).forEach((bw) => {
        bowling.push({
          innings,
          player: {
            externalPlayerId: bw.bowler.id,
            name: bw.bowler.name,
            role: null,
            battingStyle: null,
            bowlingStyle: null,
            imageUrl: null,
            externalTeamId: null,
          },
          overs: String(bw.o),
          legalBalls: oversToLegalBalls(bw.o),
          maidens: bw.m,
          runs: bw.r,
          wickets: bw.w,
          economy: bw.eco ?? null,
          wides: bw.wd ?? 0,
          noBalls: bw.nb ?? 0,
        });
      });
    });

    return {
      externalMatchId,
      inningsScores: base.inningsScores,
      batting,
      bowling,
      sourceUpdatedAt: new Date(),
    };
  }

  public async getBallByBall(_externalMatchId: string): Promise<NormalizedBall[]> {
    // CricketData.org standard tier does not include ball-by-ball unless Fantasy API add-on is enabled.
    // Never invent deliveries when the provider does not supply them.
    return [];
  }

  public async getMatchResult(externalMatchId: string): Promise<NormalizedMatchResult> {
    const details = await this.getMatchDetails(externalMatchId);
    return {
      externalMatchId,
      status: details.status,
      resultText: details.resultText,
      winnerExternalTeamId: details.winnerExternalTeamId,
      sourceUpdatedAt: details.sourceUpdatedAt,
    };
  }
}
