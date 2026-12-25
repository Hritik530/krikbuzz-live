import { afterEach, describe, expect, it, vi } from "vitest";
import { computeDataFreshness } from "../src/providers/freshness.js";
import { SportmonksCricketAdapter } from "../src/providers/sportmonksAdapter.js";
import { UnconfiguredCricketProvider } from "../src/providers/unconfiguredAdapter.js";

describe("Provider Adapters & Freshness", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Unconfigured provider strictly returns empty matches and never invents data", async () => {
    const provider = new UnconfiguredCricketProvider();
    expect(provider.capabilities.configured).toBe(false);
    expect(await provider.getLiveMatches()).toEqual([]);
    expect(await provider.getUpcomingMatches()).toEqual([]);
    expect(await provider.getRecentMatches()).toEqual([]);
    await expect(provider.getMatchDetails("123")).rejects.toThrow(/not configured/i);
  });

  it("normalizes Sportmonks v2 fixture response accurately (test mock only)", async () => {
    const mockFixture = {
      data: [
        {
          id: 99001,
          league: { name: "Test Fixture Series" },
          round: "1st T20I",
          localteam_id: 10,
          visitorteam_id: 20,
          localteam: { id: 10, name: "Side Alpha", code: "ALP", image_path: null },
          visitorteam: { id: 20, name: "Side Beta", code: "BET", image_path: null },
          starting_at: "2026-12-25T10:00:00Z",
          type: "T20",
          status: "1st Innings",
          note: "In progress",
          runs: [{ team_id: 10, inning: 1, score: 88, wickets: 2, overs: 10.3 }],
          venue: { name: "Fixture Ground", city: "Sample City" },
          updated_at: "2026-12-25T10:30:00Z",
        },
      ],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "x-ratelimit-remaining": "1999" }),
        json: async () => mockFixture,
      }),
    );

    const adapter = new SportmonksCricketAdapter("test-key");
    const matches = await adapter.getLiveMatches();
    expect(matches).toHaveLength(1);
    expect(matches[0].externalMatchId).toBe("99001");
    expect(matches[0].format).toBe("T20");
    expect(matches[0].status).toBe("LIVE");
    expect(matches[0].inningsScores[0].runs).toBe(88);
    expect(matches[0].inningsScores[0].overs).toBe("10.3");
  });

  it("rejects invalid provider response payloads via Zod validation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ invalid: true }),
      }),
    );

    const adapter = new SportmonksCricketAdapter("test-key");
    await expect(adapter.getLiveMatches()).rejects.toThrow();
  });

  it("computes FRESH, DELAYED, STALE, and UNAVAILABLE states accurately", () => {
    const now = new Date("2026-12-25T10:10:00Z");

    expect(
      computeDataFreshness({
        providerConfigured: true,
        sourceUpdatedAt: null,
        lastSuccessfulSyncAt: null,
        lastSyncError: null,
        isLiveMatch: true,
        now,
      }),
    ).toBe("UNAVAILABLE");

    expect(
      computeDataFreshness({
        providerConfigured: true,
        sourceUpdatedAt: new Date("2026-12-25T10:09:45Z"),
        lastSuccessfulSyncAt: new Date("2026-12-25T10:09:50Z"),
        lastSyncError: null,
        isLiveMatch: true,
        now,
      }),
    ).toBe("FRESH");

    expect(
      computeDataFreshness({
        providerConfigured: true,
        sourceUpdatedAt: new Date("2026-12-25T10:08:30Z"),
        lastSuccessfulSyncAt: new Date("2026-12-25T10:08:30Z"),
        lastSyncError: null,
        isLiveMatch: true,
        now,
      }),
    ).toBe("DELAYED");

    expect(
      computeDataFreshness({
        providerConfigured: true,
        sourceUpdatedAt: new Date("2026-12-25T10:00:00Z"),
        lastSuccessfulSyncAt: new Date("2026-12-25T10:00:00Z"),
        lastSyncError: "HTTP 503",
        isLiveMatch: true,
        now,
      }),
    ).toBe("STALE");
  });
});
