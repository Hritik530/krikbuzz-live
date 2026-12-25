import type { MatchFormat, MatchStatus } from "@krikbuzz/shared-types";
import { z } from "zod";
import { getDefaultMaxOvers, isLegalDeliveryFromExtras } from "../modules/matches/scoringEngine.js";
import { ResilientProviderClient } from "./httpClient.js";
import type {
  CricketDataProvider,
  NormalizedBall,
  NormalizedBattingRow,
  NormalizedBowlingRow,
  NormalizedInningsScore,
  NormalizedMatch,
  NormalizedMatchDetails,
  NormalizedMatchResult,
  NormalizedPlayer,
  NormalizedScorecard,
  NormalizedTeam,
  ProviderCapabilities,
} from "./types.js";

// Validated Zod schemas matching Sportmonks Cricket API v2.0 documentation
const SmTeamSchema = z.object({
  id: z.union([z.number(), z.string()]),
  name: z.string(),
  code: z.string().nullable().optional(),
  image_path: z.string().nullable().optional(),
});

const SmRunSchema = z.object({
  team_id: z.union([z.number(), z.string()]),
  inning: z.number(),
  score: z.number().default(0),
  wickets: z.number().default(0),
  overs: z.union([z.number(), z.string()]).default(0),
});

const SmPlayerSchema = z.object({
  id: z.union([z.number(), z.string()]),
  fullname: z.string().optional(),
  firstname: z.string().optional(),
  lastname: z.string().optional(),
  image_path: z.string().nullable().optional(),
  position: z.object({ name: z.string().optional() }).nullable().optional(),
  battingstyle: z.string().nullable().optional(),
  bowlingstyle: z.string().nullable().optional(),
  lineup: z.object({ team_id: z.union([z.number(), z.string()]).optional() }).nullable().optional(),
});

const SmBattingSchema = z.object({
  player_id: z.union([z.number(), z.string()]),
  team_id: z.union([z.number(), z.string()]).optional(),
  scoreboard: z.string().optional(),
  sort: z.number().optional(),
  score: z.number().default(0),
  ball: z.number().default(0),
  four_x: z.number().default(0),
  six_x: z.number().default(0),
  rate: z.number().nullable().optional(),
  active: z.boolean().optional(),
  result: z.object({ name: z.string().optional() }).nullable().optional(),
  batsman: SmPlayerSchema.nullable().optional(),
});

const SmBowlingSchema = z.object({
  player_id: z.union([z.number(), z.string()]),
  team_id: z.union([z.number(), z.string()]).optional(),
  scoreboard: z.string().optional(),
  overs: z.union([z.number(), z.string()]).default(0),
  medians: z.number().optional(),
  maidens: z.number().optional(),
  runs: z.number().default(0),
  wickets: z.number().default(0),
  rate: z.number().nullable().optional(),
  wide: z.number().optional(),
  noball: z.number().optional(),
  bowler: SmPlayerSchema.nullable().optional(),
});

const SmBallSchema = z.object({
  id: z.union([z.number(), z.string()]),
  scoreboard: z.string().optional(),
  team_id: z.union([z.number(), z.string()]).optional(),
  ball: z.union([z.number(), z.string()]),
  batsman_id: z.union([z.number(), z.string()]).nullable().optional(),
  bowler_id: z.union([z.number(), z.string()]).nullable().optional(),
  batsman_out_id: z.union([z.number(), z.string()]).nullable().optional(),
  score: z
    .object({
      id: z.number().optional(),
      name: z.string().optional(),
      runs: z.number().default(0),
      is_wicket: z.boolean().optional(),
      out: z.boolean().optional(),
      ball: z.boolean().optional(),
      bye: z.number().optional(),
      leg_bye: z.number().optional(),
      noball: z.number().optional(),
      noball_runs: z.number().optional(),
      wide: z.number().optional(),
    })
    .nullable()
    .optional(),
  batsman: SmPlayerSchema.nullable().optional(),
  bowler: SmPlayerSchema.nullable().optional(),
  batsmanout: SmPlayerSchema.nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

const SmFixtureSchema = z.object({
  id: z.union([z.number(), z.string()]),
  league_id: z.number().optional(),
  league: z.object({ name: z.string().optional() }).nullable().optional(),
  round: z.string().nullable().optional(),
  localteam_id: z.union([z.number(), z.string()]),
  visitorteam_id: z.union([z.number(), z.string()]),
  localteam: SmTeamSchema.nullable().optional(),
  visitorteam: SmTeamSchema.nullable().optional(),
  starting_at: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  toss_won_team_id: z.union([z.number(), z.string()]).nullable().optional(),
  elected: z.string().nullable().optional(),
  winner_team_id: z.union([z.number(), z.string()]).nullable().optional(),
  venue: z.object({ name: z.string().optional(), city: z.string().optional() }).nullable().optional(),
  runs: z.array(SmRunSchema).optional(),
  batting: z.array(SmBattingSchema).optional(),
  bowling: z.array(SmBowlingSchema).optional(),
  balls: z.array(SmBallSchema).optional(),
  lineup: z.array(SmPlayerSchema).optional(),
  updated_at: z.string().nullable().optional(),
});

const SmListResponseSchema = z.object({ data: z.array(SmFixtureSchema) });
const SmSingleResponseSchema = z.object({ data: SmFixtureSchema });

function mapFormat(type?: string | null): MatchFormat {
  const value = (type ?? "").toUpperCase();
  if (value.includes("TEST") || value === "4DAY" || value === "5DAY") return "TEST";
  if (value.includes("ODI") || value.includes("50")) return "ODI";
  if (value.includes("T10")) return "T10";
  if (value.includes("T20")) return "T20";
  return "OTHER";
}

function mapStatus(status?: string | null): MatchStatus {
  const value = (status ?? "").toUpperCase();
  if (value === "NS" || value === "NOT STARTED" || value === "SCHEDULED") return "UPCOMING";
  if (value.includes("INNINGS BREAK")) return "INNINGS_BREAK";
  if (value === "DELAYED" || value === "INT." || value.includes("RAIN")) return "DELAYED";
  if (value === "ABAN." || value === "ABANDONED" || value === "CANCL.") return "ABANDONED";
  if (value === "FINISHED" || value === "FT" || value === "COMPLETED") return "COMPLETED";
  if (value.includes("INNINGS") || value === "LIVE" || value === "1ST" || value === "2ND") return "LIVE";
  return "UPCOMING";
}

function parseInningsFromScoreboard(scoreboard?: string): number {
  if (!scoreboard) return 1;
  const m = scoreboard.match(/(\d+)/);
  return m ? Math.max(1, Number.parseInt(m[1], 10)) : 1;
}

function parseOverBall(rawBall: number | string): { overNumber: number; ballNumber: number } {
  const s = String(rawBall);
  const [overStr, ballStr] = s.split(".");
  return {
    overNumber: Math.max(0, Number.parseInt(overStr ?? "0", 10) || 0),
    ballNumber: Math.max(0, Number.parseInt(ballStr ?? "0", 10) || 0),
  };
}

function mapPlayer(p?: z.infer<typeof SmPlayerSchema> | null): NormalizedPlayer | null {
  if (!p) return null;
  const full = p.fullname || [p.firstname, p.lastname].filter(Boolean).join(" ").trim();
  if (!full) return null;
  return {
    externalPlayerId: String(p.id),
    name: full,
    role: p.position?.name ?? null,
    battingStyle: p.battingstyle ?? null,
    bowlingStyle: p.bowlingstyle ?? null,
    imageUrl: p.image_path ?? null,
    externalTeamId: p.lineup?.team_id !== undefined ? String(p.lineup.team_id) : null,
  };
}

function oversToLegalBalls(overs: number | string): number {
  const [ov, b] = String(overs).split(".");
  return (Number.parseInt(ov ?? "0", 10) || 0) * 6 + (Number.parseInt(b ?? "0", 10) || 0);
}

export class SportmonksCricketAdapter implements CricketDataProvider {
  public readonly name = "sportmonks";
  public readonly capabilities: ProviderCapabilities = {
    providerName: "sportmonks",
    configured: true,
    supportsLiveScores: true,
    supportsBallByBall: true,
    supportsScorecard: true,
    supportsPlayerMetadata: true,
    recommendedPollSeconds: 20,
    rateLimitNote: "2,000 requests/hour per endpoint (tracks x-ratelimit-remaining header)",
  };

  private readonly client = new ResilientProviderClient("sportmonks");
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl?: string,
  ) {
    this.baseUrl = (baseUrl || "https://cricket.sportmonks.com/api/v2.0").replace(/\/+$/, "");
  }

  private buildUrl(endpoint: string, params: Record<string, string> = {}): string {
    const url = new URL(`${this.baseUrl}${endpoint}`);
    url.searchParams.set("api_token", this.apiKey);
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
    return url.toString();
  }

  private mapFixture(raw: z.infer<typeof SmFixtureSchema>): NormalizedMatch {
    const teamA: NormalizedTeam = {
      externalTeamId: String(raw.localteam?.id ?? raw.localteam_id),
      name: raw.localteam?.name ?? `Team ${raw.localteam_id}`,
      shortName: raw.localteam?.code ?? null,
      logoUrl: raw.localteam?.image_path ?? null,
    };
    const teamB: NormalizedTeam = {
      externalTeamId: String(raw.visitorteam?.id ?? raw.visitorteam_id),
      name: raw.visitorteam?.name ?? `Team ${raw.visitorteam_id}`,
      shortName: raw.visitorteam?.code ?? null,
      logoUrl: raw.visitorteam?.image_path ?? null,
    };
    const format = mapFormat(raw.type);
    const status = mapStatus(raw.status);
    const inningsScores: NormalizedInningsScore[] = (raw.runs ?? [])
      .map((r) => ({
        inningsNumber: r.inning,
        externalBattingTeamId: String(r.team_id),
        runs: r.score,
        wickets: r.wickets,
        overs: String(r.overs),
      }))
      .sort((a, b) => a.inningsNumber - b.inningsNumber);

    const currentInnings = inningsScores.length > 0 ? inningsScores[inningsScores.length - 1].inningsNumber : 1;
    const firstInnings = inningsScores.find((i) => i.inningsNumber === 1);
    const targetRuns = format !== "TEST" && currentInnings >= 2 && firstInnings ? firstInnings.runs + 1 : null;
    const venueParts = [raw.venue?.name, raw.venue?.city].filter(Boolean);

    let tossText: string | null = null;
    if (raw.toss_won_team_id !== null && raw.toss_won_team_id !== undefined) {
      const winner =
        String(raw.toss_won_team_id) === teamA.externalTeamId ? teamA.name : teamB.name;
      tossText = raw.elected ? `${winner} won the toss and elected to ${raw.elected}` : `${winner} won the toss`;
    }

    return {
      provider: this.name,
      externalMatchId: String(raw.id),
      seriesName: raw.league?.name ?? raw.round ?? null,
      title: `${teamA.name} vs ${teamB.name}${raw.round ? `, ${raw.round}` : ""}`,
      format,
      teamA,
      teamB,
      venue: venueParts.length > 0 ? venueParts.join(", ") : null,
      tossText,
      tossWinnerExternalTeamId:
        raw.toss_won_team_id !== null && raw.toss_won_team_id !== undefined
          ? String(raw.toss_won_team_id)
          : null,
      tossDecision: raw.elected ?? null,
      startTime: raw.starting_at ? new Date(raw.starting_at) : null,
      status,
      statusNote: raw.note ?? null,
      currentInnings,
      maxOversPerInnings: getDefaultMaxOvers(format),
      targetRuns,
      resultText: status === "COMPLETED" ? raw.note ?? null : null,
      winnerExternalTeamId:
        raw.winner_team_id !== null && raw.winner_team_id !== undefined
          ? String(raw.winner_team_id)
          : null,
      sourceUpdatedAt: raw.updated_at ? new Date(raw.updated_at) : new Date(),
      inningsScores,
    };
  }

  private mapScorecard(raw: z.infer<typeof SmFixtureSchema>): NormalizedScorecard {
    const inningsScores: NormalizedInningsScore[] = (raw.runs ?? []).map((r) => ({
      inningsNumber: r.inning,
      externalBattingTeamId: String(r.team_id),
      runs: r.score,
      wickets: r.wickets,
      overs: String(r.overs),
    }));

    const batting: NormalizedBattingRow[] = (raw.batting ?? []).map((b, idx) => {
      const player = mapPlayer(b.batsman) ?? {
        externalPlayerId: String(b.player_id),
        name: `Player ${b.player_id}`,
        role: null,
        battingStyle: null,
        bowlingStyle: null,
        imageUrl: null,
        externalTeamId: b.team_id !== undefined ? String(b.team_id) : null,
      };
      return {
        innings: parseInningsFromScoreboard(b.scoreboard),
        player,
        battingOrder: b.sort ?? idx + 1,
        runs: b.score,
        balls: b.ball,
        fours: b.four_x,
        sixes: b.six_x,
        strikeRate: b.rate ?? (b.ball > 0 ? Number(((b.score / b.ball) * 100).toFixed(2)) : null),
        isOut: Boolean(b.result?.name && b.result.name.toLowerCase() !== "not out"),
        dismissalText: b.result?.name ?? null,
      };
    });

    const bowling: NormalizedBowlingRow[] = (raw.bowling ?? []).map((bw) => {
      const player = mapPlayer(bw.bowler) ?? {
        externalPlayerId: String(bw.player_id),
        name: `Player ${bw.player_id}`,
        role: null,
        battingStyle: null,
        bowlingStyle: null,
        imageUrl: null,
        externalTeamId: bw.team_id !== undefined ? String(bw.team_id) : null,
      };
      return {
        innings: parseInningsFromScoreboard(bw.scoreboard),
        player,
        overs: String(bw.overs),
        legalBalls: oversToLegalBalls(bw.overs),
        maidens: bw.maidens ?? bw.medians ?? 0,
        runs: bw.runs,
        wickets: bw.wickets,
        economy: bw.rate ?? null,
        wides: bw.wide ?? 0,
        noBalls: bw.noball ?? 0,
      };
    });

    return {
      externalMatchId: String(raw.id),
      inningsScores,
      batting,
      bowling,
      sourceUpdatedAt: raw.updated_at ? new Date(raw.updated_at) : new Date(),
    };
  }

  private mapBalls(raw: z.infer<typeof SmFixtureSchema>): NormalizedBall[] {
    const teamAId = String(raw.localteam_id);
    const teamBId = String(raw.visitorteam_id);
    return (raw.balls ?? []).map((b) => {
      const { overNumber, ballNumber } = parseOverBall(b.ball);
      const score = b.score;
      const wides = score?.wide ?? 0;
      const noBalls = score?.noball_runs ?? score?.noball ?? 0;
      const byes = score?.bye ?? 0;
      const legByes = score?.leg_bye ?? 0;
      const scoreRuns = score?.runs ?? 0;
      const extras = wides + noBalls + byes + legByes;
      const batRuns = Math.max(0, scoreRuns - (wides > 0 ? wides : 0) - (byes > 0 ? byes : 0) - (legByes > 0 ? legByes : 0));
      const battingTeamId = b.team_id !== undefined ? String(b.team_id) : teamAId;
      const bowlingTeamId = battingTeamId === teamAId ? teamBId : teamAId;
      const isLegal =
        score?.ball !== undefined ? score.ball && isLegalDeliveryFromExtras(wides, noBalls) : isLegalDeliveryFromExtras(wides, noBalls);

      let extraType: string | null = null;
      if (wides > 0) extraType = "WIDE";
      else if (noBalls > 0) extraType = "NO_BALL";
      else if (byes > 0) extraType = "BYE";
      else if (legByes > 0) extraType = "LEG_BYE";

      return {
        providerEventId: String(b.id),
        innings: parseInningsFromScoreboard(b.scoreboard),
        overNumber,
        ballNumber,
        externalBattingTeamId: battingTeamId,
        externalBowlingTeamId: bowlingTeamId,
        batter: mapPlayer(b.batsman),
        nonStriker: null,
        bowler: mapPlayer(b.bowler),
        runs: batRuns,
        extras,
        extraType,
        wides,
        noBalls,
        byes,
        legByes,
        penalty: 0,
        totalRuns: scoreRuns > 0 ? scoreRuns : batRuns + extras,
        wicket: Boolean(score?.is_wicket || score?.out || b.batsman_out_id),
        dismissalType: score?.is_wicket ? score.name ?? "wicket" : null,
        dismissedBatter: mapPlayer(b.batsmanout),
        isLegalDelivery: isLegal,
        rawEventSummary: score?.name ?? null,
        providerTimestamp: b.updated_at ? new Date(b.updated_at) : null,
      };
    });
  }

  public async getLiveMatches(): Promise<NormalizedMatch[]> {
    const url = this.buildUrl("/livescores", {
      include: "localteam,visitorteam,runs,league,venue",
    });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = SmListResponseSchema.parse(data);
    return parsed.data.map((f) => this.mapFixture(f));
  }

  public async getUpcomingMatches(): Promise<NormalizedMatch[]> {
    const now = new Date();
    const end = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const filter = `${now.toISOString().slice(0, 10)},${end.toISOString().slice(0, 10)}`;
    const url = this.buildUrl("/fixtures", {
      "filter[starts_between]": filter,
      "filter[status]": "NS",
      include: "localteam,visitorteam,runs,league,venue",
    });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = SmListResponseSchema.parse(data);
    return parsed.data.map((f) => this.mapFixture(f));
  }

  public async getRecentMatches(): Promise<NormalizedMatch[]> {
    const end = new Date();
    const start = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
    const filter = `${start.toISOString().slice(0, 10)},${end.toISOString().slice(0, 10)}`;
    const url = this.buildUrl("/fixtures", {
      "filter[starts_between]": filter,
      "filter[status]": "Finished",
      include: "localteam,visitorteam,runs,league,venue",
    });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = SmListResponseSchema.parse(data);
    return parsed.data.map((f) => this.mapFixture(f));
  }

  public async getMatchDetails(externalMatchId: string): Promise<NormalizedMatchDetails> {
    const url = this.buildUrl(`/fixtures/${encodeURIComponent(externalMatchId)}`, {
      include:
        "localteam,visitorteam,runs,league,venue,batting.batsman,bowling.bowler,balls.batsman,balls.bowler,balls.batsmanout,lineup",
    });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = SmSingleResponseSchema.parse(data);
    const base = this.mapFixture(parsed.data);
    const players = (parsed.data.lineup ?? [])
      .map((p) => mapPlayer(p))
      .filter((p): p is NormalizedPlayer => p !== null);

    return {
      ...base,
      players,
      scorecard: this.mapScorecard(parsed.data),
      balls: this.mapBalls(parsed.data),
    };
  }

  public async getLiveScore(externalMatchId: string): Promise<NormalizedInningsScore[]> {
    const url = this.buildUrl(`/fixtures/${encodeURIComponent(externalMatchId)}`, {
      include: "runs",
    });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = SmSingleResponseSchema.parse(data);
    return this.mapFixture(parsed.data).inningsScores;
  }

  public async getScorecard(externalMatchId: string): Promise<NormalizedScorecard> {
    const url = this.buildUrl(`/fixtures/${encodeURIComponent(externalMatchId)}`, {
      include: "runs,batting.batsman,bowling.bowler",
    });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = SmSingleResponseSchema.parse(data);
    return this.mapScorecard(parsed.data);
  }

  public async getBallByBall(externalMatchId: string): Promise<NormalizedBall[]> {
    const url = this.buildUrl(`/fixtures/${encodeURIComponent(externalMatchId)}`, {
      include: "balls.batsman,balls.bowler,balls.batsmanout",
    });
    const { data } = await this.client.getJson<unknown>(url);
    const parsed = SmSingleResponseSchema.parse(data);
    return this.mapBalls(parsed.data);
  }

  public async getMatchResult(externalMatchId: string): Promise<NormalizedMatchResult> {
    const details = await this.getMatchDetails(externalMatchId);
    return {
      externalMatchId: details.externalMatchId,
      status: details.status,
      resultText: details.resultText,
      winnerExternalTeamId: details.winnerExternalTeamId,
      sourceUpdatedAt: details.sourceUpdatedAt,
    };
  }
}
