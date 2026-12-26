import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { categorizeNewsArticle, isCricketArticle } from "../src/modules/news/newsCategorizer.js";
import {
  clearNewsCacheForTests,
  dedupeAndSortArticles,
  EMPTY_NEWS_MESSAGE,
  parsePublishedDateStrict,
  parseRssFeedXml,
} from "../src/modules/news/newsService.js";

describe("Cricket News Categorization & Filtering", () => {
  it("excludes unrelated general news articles", () => {
    expect(isCricketArticle("Stock market reaches record high", "Tech stocks rallied today", "World News")).toBe(false);
    expect(isCricketArticle("India announce Test squad for England series", "Fast bowlers return", "Sports Desk")).toBe(true);
    expect(isCricketArticle("Latest update from day 3", "Highlights from the ground", "ESPNcricinfo")).toBe(true);
  });

  it("categorizes articles across India, Women's, Formats, Leagues, Player, and Series", () => {
    const res1 = categorizeNewsArticle("Smriti Mandhana hits century in WPL match", "Women's league thriller");
    expect(res1.categories).toContain("LATEST");
    expect(res1.categories).toContain("WOMENS");
    expect(res1.categories).toContain("INDIA");
    expect(res1.categories).toContain("LEAGUES");
    expect(res1.categories).toContain("PLAYER");

    const res2 = categorizeNewsArticle("Australia ODI series schedule announced", "Five 50-over matches");
    expect(res2.categories).toContain("ODI");
    expect(res2.categories).toContain("SERIES");
    expect(res2.categories).toContain("INTERNATIONAL");
  });
});

describe("Cricket News RSS Parsing & Strict Data Accuracy", () => {
  beforeEach(() => {
    clearNewsCacheForTests();
  });

  it("never invents publication dates when missing or invalid", () => {
    expect(parsePublishedDateStrict(null)).toBeNull();
    expect(parsePublishedDateStrict("")).toBeNull();
    expect(parsePublishedDateStrict("not-a-real-date")).toBeNull();
    expect(parsePublishedDateStrict("1995-01-01T00:00:00Z")).toBeNull();

    const valid = parsePublishedDateStrict("2026-10-12T08:30:00Z");
    expect(valid).toBe("2026-10-12T08:30:00.000Z");
  });

  it("parses valid RSS XML items and extracts thumbnail, source, and real timestamp", () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
        <channel>
          <title>Cricket Feed</title>
          <item>
            <title><![CDATA[India beat Australia in thrilling T20I finale]]></title>
            <link>https://example.com/news/india-aus-t20</link>
            <description><![CDATA[<p>A late surge secured the series win.</p>]]></description>
            <pubDate>Mon, 12 Oct 2026 09:00:00 GMT</pubDate>
            <media:thumbnail url="https://example.com/images/t20.jpg" />
          </item>
          <item>
            <title>Undated cricket squad report</title>
            <link>https://example.com/news/squad-report</link>
            <description>Selectors named the Test squad.</description>
          </item>
          <item>
            <title>Recipe for pasta</title>
            <link>https://example.com/news/pasta</link>
            <description>Boil water and add sauce.</description>
          </item>
        </channel>
      </rss>`;

    const items = parseRssFeedXml(sampleRss, "Trusted Cricket Source");
    expect(items).toHaveLength(2);

    expect(items[0]!.title).toBe("India beat Australia in thrilling T20I finale");
    expect(items[0]!.url).toBe("https://example.com/news/india-aus-t20");
    expect(items[0]!.imageUrl).toBe("https://example.com/images/t20.jpg");
    expect(items[0]!.sourceName).toBe("Trusted Cricket Source");
    expect(items[0]!.publishedAt).toBe("2026-10-12T09:00:00.000Z");
    expect(items[0]!.categories).toContain("INDIA");
    expect(items[0]!.categories).toContain("T20");

    // Undated item keeps publishedAt null — never invented
    expect(items[1]!.publishedAt).toBeNull();
  });

  it("deduplicates and sorts newest articles first with undated last", () => {
    const articles = dedupeAndSortArticles([
      {
        id: "1",
        title: "Older story",
        summary: null,
        aiSummary: null,
        isAiSummary: false,
        url: "https://example.com/old",
        imageUrl: null,
        sourceName: "Source",
        publishedAt: "2026-10-01T10:00:00.000Z",
        category: "LATEST",
        categories: ["LATEST"],
      },
      {
        id: "2",
        title: "Undated story",
        summary: null,
        aiSummary: null,
        isAiSummary: false,
        url: "https://example.com/undated",
        imageUrl: null,
        sourceName: "Source",
        publishedAt: null,
        category: "LATEST",
        categories: ["LATEST"],
      },
      {
        id: "3",
        title: "Newest story",
        summary: null,
        aiSummary: null,
        isAiSummary: false,
        url: "https://example.com/new",
        imageUrl: null,
        sourceName: "Source",
        publishedAt: "2026-10-10T10:00:00.000Z",
        category: "LATEST",
        categories: ["LATEST"],
      },
      {
        id: "4",
        title: "Newest story",
        summary: null,
        aiSummary: null,
        isAiSummary: false,
        url: "https://example.com/new/",
        imageUrl: null,
        sourceName: "Source",
        publishedAt: "2026-10-10T10:00:00.000Z",
        category: "LATEST",
        categories: ["LATEST"],
      },
    ]);

    expect(articles.map((a) => a.id)).toEqual(["3", "1", "2"]);
  });

  it("exposes GET /api/news/categories and validates invalid category query", async () => {
    const app = createApp();
    const catRes = await request(app).get("/api/news/categories");
    expect(catRes.status).toBe(200);
    expect(catRes.body.categories.length).toBe(10);

    const badRes = await request(app).get("/api/news?category=NOT_A_CATEGORY");
    expect(badRes.status).toBe(400);
    expect(EMPTY_NEWS_MESSAGE).toBe("No latest cricket news is available right now.");
  });
});
