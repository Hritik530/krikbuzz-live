import fs from "node:fs";
import path from "node:path";
import { prisma } from "../database/prisma.js";
import { ingestDeliveriesForMatch, upsertMatchFromNormalized } from "../modules/matches/ingestionService.js";
import { getDefaultMaxOvers, isLegalDeliveryFromExtras } from "../modules/matches/scoringEngine.js";
import type { NormalizedBall, NormalizedMatch } from "../providers/types.js";
import type { MatchFormat } from "@krikbuzz/shared-types";

/**
 * CLI utility to import a VERIFIED historical match file (Cricsheet JSON v1.1+ format)
 * into Krikbuzz Live as matchMode = "REPLAY".
 *
 * Usage:
 *   npx tsx apps/api/src/scripts/importReplayMatch.ts path/to/cricsheet-match.json <externalMatchId>
 *
 * Never fabricates teams, players, or deliveries.
 */
interface CricsheetFile {
  info: {
    match_type?: string;
    event?: { name?: string };
    venue?: string;
    city?: string;
    dates?: string[];
    teams: [string, string];
    toss?: { winner?: string; decision?: string };
    outcome?: { winner?: string; by?: Record<string, number> };
    registry?: { people?: Record<string, string> };
  };
  innings: Array<{
    team: string;
    overs: Array<{
      over: number;
      deliveries: Array<{
        batter: string;
        bowler: string;
        non_striker?: string;
        runs: { batter: number; extras: number; total: number };
        extras?: { wides?: number; noballs?: number; byes?: number; legbyes?: number; penalty?: number };
        wickets?: Array<{ kind?: string; player_out?: string }>;
      }>;
    }>;
  }>;
}

function mapFormat(mt?: string): MatchFormat {
  const v = (mt ?? "").toUpperCase();
  if (v === "TEST" || v === "MDM") return "TEST";
  if (v === "ODI" || v === "ODM") return "ODI";
  if (v === "T20" || v === "IT20") return "T20";
  if (v === "T10") return "T10";
  return "OTHER";
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function main() {
  const filePath = process.argv[2];
  const externalIdArg = process.argv[3];
  if (!filePath) {
    console.error("Usage: tsx src/scripts/importReplayMatch.ts <path-to-cricsheet-json> [externalMatchId]");
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(path.resolve(filePath), "utf8")) as CricsheetFile;
  const externalMatchId = externalIdArg || path.basename(filePath, ".json");
  const [teamAName, teamBName] = raw.info.teams;
  const format = mapFormat(raw.info.match_type);
  const registry = raw.info.registry?.people ?? {};

  const match: NormalizedMatch = {
    provider: "cricsheet-verified",
    externalMatchId,
    seriesName: raw.info.event?.name ?? null,
    title: `${teamAName} vs ${teamBName}${raw.info.event?.name ? ` — ${raw.info.event.name}` : ""}`,
    format,
    teamA: {
      externalTeamId: slug(teamAName),
      name: teamAName,
      shortName: teamAName.slice(0, 3).toUpperCase(),
      logoUrl: null,
    },
    teamB: {
      externalTeamId: slug(teamBName),
      name: teamBName,
      shortName: teamBName.slice(0, 3).toUpperCase(),
      logoUrl: null,
    },
    venue: [raw.info.venue, raw.info.city].filter(Boolean).join(", ") || null,
    tossText: raw.info.toss?.winner
      ? `${raw.info.toss.winner} won the toss and elected to ${raw.info.toss.decision ?? "bat"}`
      : null,
    tossWinnerExternalTeamId: raw.info.toss?.winner ? slug(raw.info.toss.winner) : null,
    tossDecision: raw.info.toss?.decision ?? null,
    startTime: raw.info.dates?.[0] ? new Date(raw.info.dates[0]) : null,
    status: "UPCOMING",
    statusNote: "Verified historical replay loaded (not started)",
    currentInnings: 1,
    maxOversPerInnings: getDefaultMaxOvers(format),
    targetRuns: null,
    resultText: null,
    winnerExternalTeamId: raw.info.outcome?.winner ? slug(raw.info.outcome.winner) : null,
    sourceUpdatedAt: new Date(),
    inningsScores: [],
  };

  const matchId = await upsertMatchFromNormalized(match, "REPLAY");
  const dbMatch = await prisma.match.findUniqueOrThrow({
    where: { id: matchId },
    include: { teamA: true, teamB: true },
  });
  const teamIdMap = new Map<string, string>([
    [dbMatch.teamA.externalTeamId, dbMatch.teamAId],
    [dbMatch.teamB.externalTeamId, dbMatch.teamBId],
  ]);

  const balls: NormalizedBall[] = [];
  raw.innings.forEach((inn, innIdx) => {
    const inningsNum = innIdx + 1;
    const battingExtId = slug(inn.team);
    const bowlingExtId = battingExtId === slug(teamAName) ? slug(teamBName) : slug(teamAName);

    for (const overObj of inn.overs) {
      overObj.deliveries.forEach((d, ballIdx) => {
        const wides = d.extras?.wides ?? 0;
        const noBalls = d.extras?.noballs ?? 0;
        const byes = d.extras?.byes ?? 0;
        const legByes = d.extras?.legbyes ?? 0;
        const penalty = d.extras?.penalty ?? 0;
        const w = d.wickets?.[0];

        let extraType: string | null = null;
        if (wides > 0) extraType = "WIDE";
        else if (noBalls > 0) extraType = "NO_BALL";
        else if (byes > 0) extraType = "BYE";
        else if (legByes > 0) extraType = "LEG_BYE";

        balls.push({
          providerEventId: `${externalMatchId}-i${inningsNum}-o${overObj.over}-b${ballIdx + 1}`,
          innings: inningsNum,
          overNumber: overObj.over,
          ballNumber: ballIdx + 1,
          externalBattingTeamId: battingExtId,
          externalBowlingTeamId: bowlingExtId,
          batter: {
            externalPlayerId: registry[d.batter] ?? slug(d.batter),
            name: d.batter,
            role: null,
            battingStyle: null,
            bowlingStyle: null,
            imageUrl: null,
            externalTeamId: battingExtId,
          },
          nonStriker: d.non_striker
            ? {
                externalPlayerId: registry[d.non_striker] ?? slug(d.non_striker),
                name: d.non_striker,
                role: null,
                battingStyle: null,
                bowlingStyle: null,
                imageUrl: null,
                externalTeamId: battingExtId,
              }
            : null,
          bowler: {
            externalPlayerId: registry[d.bowler] ?? slug(d.bowler),
            name: d.bowler,
            role: null,
            battingStyle: null,
            bowlingStyle: null,
            imageUrl: null,
            externalTeamId: bowlingExtId,
          },
          runs: d.runs.batter,
          extras: d.runs.extras,
          extraType,
          wides,
          noBalls,
          byes,
          legByes,
          penalty,
          totalRuns: d.runs.total,
          wicket: Boolean(w),
          dismissalType: w?.kind ?? null,
          dismissedBatter: w?.player_out
            ? {
                externalPlayerId: registry[w.player_out] ?? slug(w.player_out),
                name: w.player_out,
                role: null,
                battingStyle: null,
                bowlingStyle: null,
                imageUrl: null,
                externalTeamId: battingExtId,
              }
            : null,
          isLegalDelivery: isLegalDeliveryFromExtras(wides, noBalls),
          rawEventSummary: null,
          providerTimestamp: null,
        });
      });
    }
  });

  // Load with isReleased = false so admin can start/step replay one delivery every 3 seconds
  const result = await ingestDeliveriesForMatch(
    matchId,
    "cricsheet-verified",
    balls,
    teamIdMap,
    dbMatch.teamAId,
    false,
  );

  console.log(`Imported verified replay match "${match.title}" (id=${matchId}): ${result.inserted} deliveries stored.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
