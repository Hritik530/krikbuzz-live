import crypto from "node:crypto";
import type {
  NewsArticleDTO,
  NewsCategory,
  NewsListResponseDTO,
  SummarizeNewsResponseDTO,
} from "@krikbuzz/shared-types";
import { env, isAiConfigured } from "../../config/env.js";
import { safeCacheGet, safeCacheSet } from "../../database/redis.js";
import { Errors } from "../../utils/errors.js";
import { generateWithConfiguredLlm } from "../../utils/llmClient.js";
import { logger } from "../../utils/logger.js";
import { categorizeNewsArticle, isCricketArticle } from "./newsCategorizer.js";

export const EMPTY_NEWS_MESSAGE = "No latest cricket news is available right now.";

interface CachedNewsPayload {
  articles: NewsArticleDTO[];
  fetchedAt: string;
  providerName: string;
}

const NEWS_CACHE_KEY = "krikbuzz:news:all:v1";

// In-memory cache fallback so news caching remains fast & reliable even when Redis is unavailable
let memoryCache: { payload: CachedNewsPayload; expiresAt: number } | null = null;
const aiSummaryCache = new Map<string, { aiSummary: string; model: string }>();

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code: string) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    });
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Parses a date string strictly; returns null if missing or invalid. NEVER invents a date.
 */
export function parsePublishedDateStrict(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = decodeHtmlEntities(raw).trim();
  if (!cleaned) return null;
  const date = new Date(cleaned);
  if (Number.isNaN(date.getTime())) return null;
  // Guard against absurd future/pre-2000 dates from malformed feeds
  const year = date.getUTCFullYear();
  if (year < 2000 || date.getTime() > Date.now() + 24 * 60 * 60 * 1000) return null;
  return date.toISOString();
}

function extractXmlTag(block: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
  const match = re.exec(block);
  return match?.[1] ?? null;
}

function extractImageFromItem(block: string): string | null {
  // 1. <media:thumbnail url="..."> or <media:content url="...">
  const mediaMatch = /<media:(?:thumbnail|content)\b[^>]*\burl=["']([^"']+)["'][^>]*>/i.exec(block);
  if (mediaMatch?.[1]) {
    const valid = sanitizeHttpUrl(mediaMatch[1]);
    if (valid) return valid;
  }
  // 2. <enclosure url="..." type="image/...">
  const encMatch = /<enclosure\b[^>]*>/i.exec(block);
  if (encMatch && /image\//i.test(encMatch[0])) {
    const urlMatch = /\burl=["']([^"']+)["']/i.exec(encMatch[0]);
    if (urlMatch?.[1]) {
      const valid = sanitizeHttpUrl(urlMatch[1]);
      if (valid) return valid;
    }
  }
  // 3. <coverImages> (used by some cricket feeds)
  const cover = extractXmlTag(block, "coverImages");
  if (cover) {
    const valid = sanitizeHttpUrl(stripHtmlTags(cover));
    if (valid) return valid;
  }
  // 4. First <img src="..."> inside description/content
  const imgMatch = /<img\b[^>]*\bsrc=["']([^"']+)["']/i.exec(decodeHtmlEntities(block));
  if (imgMatch?.[1]) {
    const valid = sanitizeHttpUrl(imgMatch[1]);
    if (valid) return valid;
  }
  return null;
}

function makeArticleId(url: string, title: string): string {
  return crypto
    .createHash("sha256")
    .update(`${url.toLowerCase()}|${title.toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
}

function truncateSummary(text: string | null, maxLen = 240): string | null {
  if (!text) return null;
  const clean = text.trim();
  if (!clean) return null;
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 120 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

/**
 * Parses an RSS 2.0 or Atom XML feed into verified NewsArticleDTO records.
 */
export function parseRssFeedXml(xml: string, fallbackSourceName: string): NewsArticleDTO[] {
  const articles: NewsArticleDTO[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const entryMatches = itemMatches.length === 0 ? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [] : [];
  const blocks = itemMatches.length > 0 ? itemMatches : entryMatches;

  for (const block of blocks) {
    const rawTitle = extractXmlTag(block, "title");
    const title = rawTitle ? stripHtmlTags(rawTitle) : "";
    if (!title) continue;

    // Extract link (<link>url</link> or Atom <link href="url" />)
    let rawLink = extractXmlTag(block, "link");
    if (!rawLink) {
      const atomLink = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(block);
      rawLink = atomLink?.[1] ?? null;
    }
    const url = sanitizeHttpUrl(rawLink ? stripHtmlTags(rawLink) : null);
    if (!url) continue;

    const rawDesc =
      extractXmlTag(block, "description") ??
      extractXmlTag(block, "summary") ??
      extractXmlTag(block, "content:encoded") ??
      extractXmlTag(block, "content");
    const summaryText = rawDesc ? truncateSummary(stripHtmlTags(rawDesc)) : null;

    const rawSource = extractXmlTag(block, "source");
    const sourceName = (rawSource ? stripHtmlTags(rawSource) : "") || fallbackSourceName;

    if (!isCricketArticle(title, summaryText, sourceName)) {
      continue;
    }

    const rawDate =
      extractXmlTag(block, "pubDate") ??
      extractXmlTag(block, "published") ??
      extractXmlTag(block, "updated") ??
      extractXmlTag(block, "dc:date");
    const publishedAt = parsePublishedDateStrict(rawDate);

    const imageUrl = extractImageFromItem(block);
    const { primary, categories } = categorizeNewsArticle(title, summaryText);

    articles.push({
      id: makeArticleId(url, title),
      title,
      summary: summaryText,
      aiSummary: null,
      isAiSummary: false,
      url,
      imageUrl,
      sourceName,
      publishedAt,
      category: primary,
      categories,
    });
  }

  return articles;
}

function parseConfiguredRssFeeds(): Array<{ name: string; url: string }> {
  return env.NEWS_RSS_FEEDS.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const pipeIdx = entry.indexOf("|");
      if (pipeIdx > 0) {
        const name = entry.slice(0, pipeIdx).trim();
        const url = sanitizeHttpUrl(entry.slice(pipeIdx + 1).trim());
        return url ? { name: name || "Cricket News", url } : null;
      }
      const url = sanitizeHttpUrl(entry);
      if (!url) return null;
      try {
        return { name: new URL(url).hostname.replace(/^www\./, ""), url };
      } catch {
        return { name: "Cricket News", url };
      }
    })
    .filter((f): f is { name: string; url: string } => f !== null);
}

async function fetchWithTimeout(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.NEWS_TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "KrikbuzzLive/1.0 (+cricket-news-aggregator)",
        Accept: "application/rss+xml, application/xml, application/json, text/xml;q=0.9, */*;q=0.8",
        ...headers,
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFromRss(): Promise<{ articles: NewsArticleDTO[]; providerName: string }> {
  const feeds = parseConfiguredRssFeeds();
  if (feeds.length === 0) {
    return { articles: [], providerName: "rss" };
  }

  const results = await Promise.allSettled(
    feeds.map(async (feed) => {
      const res = await fetchWithTimeout(feed.url);
      if (!res.ok) {
        throw new Error(`RSS feed ${feed.name} returned HTTP ${res.status}`);
      }
      const xml = await res.text();
      return parseRssFeedXml(xml, feed.name);
    }),
  );

  const collected: NewsArticleDTO[] = [];
  for (const r of results) {
    if (r.status === "fulfilled") {
      collected.push(...r.value);
    } else {
      logger.warn({ err: r.reason instanceof Error ? r.reason.message : "unknown" }, "Cricket RSS feed fetch failed");
    }
  }

  return { articles: collected, providerName: "Authorized Cricket RSS Feeds" };
}

async function fetchFromNewsApi(): Promise<{ articles: NewsArticleDTO[]; providerName: string }> {
  if (!env.NEWS_API_KEY.trim()) {
    return { articles: [], providerName: "NewsAPI" };
  }
  const params = new URLSearchParams({
    q: "cricket OR IPL OR T20 OR ODI OR Test match",
    language: "en",
    sortBy: "publishedAt",
    pageSize: "50",
  });
  const res = await fetchWithTimeout(`https://newsapi.org/v2/everything?${params.toString()}`, {
    "X-Api-Key": env.NEWS_API_KEY.trim(),
  });
  if (!res.ok) {
    throw new Error(`NewsAPI returned HTTP ${res.status}`);
  }
  const body = (await res.json()) as {
    articles?: Array<{
      title?: string | null;
      description?: string | null;
      url?: string | null;
      urlToImage?: string | null;
      publishedAt?: string | null;
      source?: { name?: string | null };
    }>;
  };

  const articles: NewsArticleDTO[] = [];
  for (const item of body.articles ?? []) {
    const title = item.title?.trim();
    const url = sanitizeHttpUrl(item.url);
    if (!title || title === "[Removed]" || !url) continue;

    const sourceName = item.source?.name?.trim() || "Unknown Source";
    const summary = truncateSummary(item.description ? stripHtmlTags(item.description) : null);
    if (!isCricketArticle(title, summary, sourceName)) continue;

    const { primary, categories } = categorizeNewsArticle(title, summary);
    articles.push({
      id: makeArticleId(url, title),
      title,
      summary,
      aiSummary: null,
      isAiSummary: false,
      url,
      imageUrl: sanitizeHttpUrl(item.urlToImage),
      sourceName,
      publishedAt: parsePublishedDateStrict(item.publishedAt),
      category: primary,
      categories,
    });
  }

  return { articles, providerName: "NewsAPI" };
}

async function fetchFromGNews(): Promise<{ articles: NewsArticleDTO[]; providerName: string }> {
  if (!env.NEWS_API_KEY.trim()) {
    return { articles: [], providerName: "GNews" };
  }
  const params = new URLSearchParams({
    q: "cricket",
    lang: "en",
    max: "50",
    apikey: env.NEWS_API_KEY.trim(),
  });
  const res = await fetchWithTimeout(`https://gnews.io/api/v4/search?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`GNews returned HTTP ${res.status}`);
  }
  const body = (await res.json()) as {
    articles?: Array<{
      title?: string | null;
      description?: string | null;
      url?: string | null;
      image?: string | null;
      publishedAt?: string | null;
      source?: { name?: string | null };
    }>;
  };

  const articles: NewsArticleDTO[] = [];
  for (const item of body.articles ?? []) {
    const title = item.title?.trim();
    const url = sanitizeHttpUrl(item.url);
    if (!title || !url) continue;

    const sourceName = item.source?.name?.trim() || "Unknown Source";
    const summary = truncateSummary(item.description ? stripHtmlTags(item.description) : null);
    if (!isCricketArticle(title, summary, sourceName)) continue;

    const { primary, categories } = categorizeNewsArticle(title, summary);
    articles.push({
      id: makeArticleId(url, title),
      title,
      summary,
      aiSummary: null,
      isAiSummary: false,
      url,
      imageUrl: sanitizeHttpUrl(item.image),
      sourceName,
      publishedAt: parsePublishedDateStrict(item.publishedAt),
      category: primary,
      categories,
    });
  }

  return { articles, providerName: "GNews" };
}

export function isNewsProviderConfigured(): boolean {
  if (env.NEWS_PROVIDER === "none") return false;
  if (env.NEWS_PROVIDER === "rss") return parseConfiguredRssFeeds().length > 0;
  return env.NEWS_API_KEY.trim().length > 0;
}

export function dedupeAndSortArticles(articles: NewsArticleDTO[]): NewsArticleDTO[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const unique: NewsArticleDTO[] = [];

  for (const article of articles) {
    const normUrl = article.url.replace(/\/+$/, "").toLowerCase();
    const normTitle = article.title.replace(/\s+/g, " ").trim().toLowerCase();
    if (seenUrls.has(normUrl) || seenTitles.has(normTitle)) continue;
    seenUrls.add(normUrl);
    seenTitles.add(normTitle);
    unique.push(article);
  }

  // Newest valid publication date first; articles without publishedAt go last (never invent a date)
  return unique.sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : Number.NEGATIVE_INFINITY;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : Number.NEGATIVE_INFINITY;
    if (ta !== tb) return tb - ta;
    return a.title.localeCompare(b.title);
  });
}

async function loadAllNewsArticles(forceRefresh = false): Promise<{
  payload: CachedNewsPayload;
  cached: boolean;
  error: string | null;
}> {
  const configured = isNewsProviderConfigured();
  if (!configured) {
    return {
      payload: {
        articles: [],
        fetchedAt: new Date().toISOString(),
        providerName: env.NEWS_PROVIDER,
      },
      cached: false,
      error: null,
    };
  }

  if (!forceRefresh) {
    if (memoryCache && memoryCache.expiresAt > Date.now()) {
      return { payload: memoryCache.payload, cached: true, error: null };
    }
    const cachedRaw = await safeCacheGet(NEWS_CACHE_KEY);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as CachedNewsPayload;
        if (Array.isArray(parsed.articles)) {
          memoryCache = {
            payload: parsed,
            expiresAt: Date.now() + env.NEWS_CACHE_TTL_SECONDS * 1000,
          };
          return { payload: parsed, cached: true, error: null };
        }
      } catch {
        // Ignore corrupted cache entry
      }
    }
  }

  try {
    const result =
      env.NEWS_PROVIDER === "newsapi"
        ? await fetchFromNewsApi()
        : env.NEWS_PROVIDER === "gnews"
          ? await fetchFromGNews()
          : await fetchFromRss();

    const deduped = dedupeAndSortArticles(result.articles);
    const payload: CachedNewsPayload = {
      articles: deduped,
      fetchedAt: new Date().toISOString(),
      providerName: result.providerName,
    };

    // Only cache non-empty results for full TTL; empty results get short TTL so transient blips recover fast
    const ttl = deduped.length > 0 ? env.NEWS_CACHE_TTL_SECONDS : 60;
    memoryCache = { payload, expiresAt: Date.now() + ttl * 1000 };
    await safeCacheSet(NEWS_CACHE_KEY, JSON.stringify(payload), ttl);

    return { payload, cached: false, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch cricket news.";
    logger.warn({ err: message, provider: env.NEWS_PROVIDER }, "Cricket news fetch failed");

    // Fall back to stale in-memory cache if available rather than dropping everything
    if (memoryCache) {
      return { payload: memoryCache.payload, cached: true, error: null };
    }

    return {
      payload: {
        articles: [],
        fetchedAt: null as unknown as string,
        providerName: env.NEWS_PROVIDER,
      },
      cached: false,
      error: message,
    };
  }
}

export async function listCricketNews(options: {
  category?: NewsCategory;
  page?: number;
  pageSize?: number;
  q?: string;
  refresh?: boolean;
}): Promise<NewsListResponseDTO> {
  const category = options.category ?? "LATEST";
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(30, Math.max(1, options.pageSize ?? 12));
  const query = options.q?.trim().toLowerCase() ?? "";

  const configured = isNewsProviderConfigured();
  const { payload, cached, error } = await loadAllNewsArticles(Boolean(options.refresh));

  let filtered = payload.articles;
  if (category !== "LATEST") {
    filtered = filtered.filter((a) => a.categories.includes(category));
  }
  if (query) {
    filtered = filtered.filter(
      (a) =>
        a.title.toLowerCase().includes(query) ||
        (a.summary?.toLowerCase().includes(query) ?? false) ||
        a.sourceName.toLowerCase().includes(query),
    );
  }

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize).map((a) => {
    const cachedAi = aiSummaryCache.get(a.id);
    if (cachedAi) {
      return { ...a, aiSummary: cachedAi.aiSummary, isAiSummary: true };
    }
    return a;
  });

  let message: string | null = null;
  if (!configured) {
    message =
      "No cricket news provider is configured. Set NEWS_PROVIDER=rss (default) or configure NEWS_API_KEY for NewsAPI/GNews.";
  } else if (error && slice.length === 0) {
    message = EMPTY_NEWS_MESSAGE;
  } else if (slice.length === 0) {
    message = EMPTY_NEWS_MESSAGE;
  }

  return {
    articles: slice,
    total,
    page,
    pageSize,
    hasMore: start + slice.length < total,
    providerConfigured: configured,
    providerName: payload.providerName,
    cached,
    fetchedAt: payload.fetchedAt ?? null,
    aiSummariesAvailable: isAiConfigured(),
    message,
  };
}

export async function summarizeNewsArticle(articleId: string): Promise<SummarizeNewsResponseDTO> {
  if (!isAiConfigured()) {
    throw Errors.unprocessable(
      "AI summaries are not configured on this server. View the original published article instead.",
      "AI_NOT_CONFIGURED",
    );
  }

  const { payload } = await loadAllNewsArticles(false);
  const article = payload.articles.find((a) => a.id === articleId);
  if (!article) {
    throw Errors.notFound("News article not found in the current verified feed.");
  }

  const existing = aiSummaryCache.get(article.id);
  if (existing) {
    return {
      articleId: article.id,
      aiSummary: existing.aiSummary,
      isAiSummary: true,
      sourceUrl: article.url,
      sourceName: article.sourceName,
      model: existing.model,
      disclaimer: "AI-generated summary based strictly on the retrieved article metadata. Always refer to the original article for full reporting.",
    };
  }

  const sourceText = [
    `Headline: ${article.title}`,
    `Publisher: ${article.sourceName}`,
    article.publishedAt ? `Published: ${article.publishedAt}` : null,
    article.summary ? `Excerpt: ${article.summary}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const llmResult = await generateWithConfiguredLlm({
    systemPrompt: `You summarize real published cricket news strictly from the provided headline and excerpt.
RULES:
1. State ONLY facts explicitly present in the provided text.
2. Do NOT add outside facts, player quotes, scores, or speculation.
3. Keep the summary concise (1-2 factual sentences).
4. Write in neutral journalistic tone without sensationalism.`,
    userPrompt: sourceText,
    temperature: 0,
    maxTokens: 120,
  });

  if (!llmResult?.text) {
    throw Errors.serviceUnavailable(
      "Unable to generate an AI summary right now. Please read the original article.",
      "AI_SUMMARY_UNAVAILABLE",
    );
  }

  aiSummaryCache.set(article.id, { aiSummary: llmResult.text, model: llmResult.model });

  return {
    articleId: article.id,
    aiSummary: llmResult.text,
    isAiSummary: true,
    sourceUrl: article.url,
    sourceName: article.sourceName,
    model: llmResult.model,
    disclaimer: "AI-generated summary based strictly on the retrieved article metadata. Always refer to the original article for full reporting.",
  };
}

export function clearNewsCacheForTests(): void {
  memoryCache = null;
  aiSummaryCache.clear();
}
