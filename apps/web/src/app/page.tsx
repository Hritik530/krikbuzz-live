"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { MatchFormat, MatchMode, MatchStatus } from "@krikbuzz/shared-types";
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Newspaper,
  Radio,
  RefreshCw,
  ShieldCheck,
  Tv,
} from "lucide-react";
import { api } from "@/services/api";
import { MatchCard } from "@/components/MatchCard";
import { QuickAccess } from "@/components/QuickAccess";
import { NewsCard } from "@/components/NewsCard";
import { MatchCardSkeleton, NewsCardSkeleton } from "@/components/Skeletons";
import { cn, formatMatchStart } from "@/lib/utils";

const STATUS_TABS: Array<{ label: string; value?: MatchStatus }> = [
  { label: "All", value: undefined },
  { label: "Live", value: "LIVE" },
  { label: "Upcoming", value: "UPCOMING" },
  { label: "Completed", value: "COMPLETED" },
];

const FORMATS: Array<MatchFormat | "ALL"> = ["ALL", "T20", "ODI", "TEST", "T10"];

function HomePageContent() {
  const searchParams = useSearchParams();
  const initialMode: MatchMode =
    searchParams.get("mode")?.toUpperCase() === "REPLAY" ? "REPLAY" : "LIVE";

  const [mode, setMode] = useState<MatchMode>(initialMode);
  const [status, setStatus] = useState<MatchStatus | undefined>(undefined);
  const [format, setFormat] = useState<MatchFormat | "ALL">("ALL");
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const paramMode = searchParams.get("mode")?.toUpperCase();
    if (paramMode === "REPLAY") {
      setMode("REPLAY");
    } else if (paramMode === "LIVE") {
      setMode("LIVE");
    }
  }, [searchParams]);

  // Independent real-time match query
  const matchesQuery = useQuery({
    queryKey: ["matches", { mode, status, format }],
    queryFn: () =>
      api.listMatches({
        mode,
        status: mode === "REPLAY" ? undefined : status,
        format: format === "ALL" ? undefined : format,
      }),
    refetchInterval: 20_000,
  });

  // Independent sidebar query for upcoming & recent matches
  const sidebarMatchesQuery = useQuery({
    queryKey: ["matches", "sidebar"],
    queryFn: () => api.listMatches({ mode: "LIVE" }),
    refetchInterval: 45_000,
    staleTime: 20_000,
  });

  // Independent cricket news query — failures NEVER affect live cricket scores
  const newsQuery = useQuery({
    queryKey: ["news", "home"],
    queryFn: () => api.listNews({ category: "LATEST", page: 1, pageSize: 7 }),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const matches = matchesQuery.data?.matches ?? [];
  const newsArticles = newsQuery.data?.articles ?? [];
  const featuredArticle = newsArticles[0] ?? null;
  const gridArticles = newsArticles.slice(1, 7);

  const sidebarMatches = sidebarMatchesQuery.data?.matches ?? [];
  const upcomingMatches = sidebarMatches.filter((m) => m.status === "UPCOMING").slice(0, 4);
  const recentResults = sidebarMatches.filter((m) => m.status === "COMPLETED").slice(0, 4);

  const scrollCarousel = (delta: number) => {
    carouselRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Provider Config Warning (when unconfigured in LIVE mode) */}
      {matchesQuery.data && !matchesQuery.data.providerConfigured && mode === "LIVE" && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Live Cricket Data Provider Not Configured.</span>{" "}
            Set <code className="rounded bg-amber-100 px-1 py-0.5">CRICKET_PROVIDER</code> (e.g.{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">sportmonks</code> or{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">cricketdata</code>) and{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">CRICKET_PROVIDER_API_KEY</code> in{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">.env</code> to load verified real matches. No fictional matches are ever displayed.
          </div>
        </div>
      )}

      {/* 3. HORIZONTAL MATCH SUMMARY CARDS */}
      <section aria-label="Featured Matches" className="space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {/* LIVE / REPLAY mode switcher */}
            <div className="inline-flex rounded-md border border-line bg-white p-0.5 shadow-card">
              <button
                type="button"
                onClick={() => {
                  setMode("LIVE");
                  setStatus(undefined);
                }}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold transition",
                  mode === "LIVE"
                    ? "bg-brand text-white"
                    : "text-ink-secondary hover:text-ink-primary",
                )}
              >
                <Radio className="h-3 w-3" />
                LIVE
              </button>
              <button
                type="button"
                onClick={() => setMode("REPLAY")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold transition",
                  mode === "REPLAY"
                    ? "bg-purple-600 text-white"
                    : "text-ink-secondary hover:text-ink-primary",
                )}
              >
                <Tv className="h-3 w-3" />
                REPLAY
              </button>
            </div>

            {mode === "LIVE" ? (
              <div
                className="flex items-center gap-1 overflow-x-auto no-scrollbar"
                role="tablist"
                aria-label="Match status filter"
              >
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    role="tab"
                    aria-selected={status === tab.value}
                    onClick={() => setStatus(tab.value)}
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-semibold border transition whitespace-nowrap",
                      status === tab.value
                        ? "border-brand bg-brand-light text-brand-darker"
                        : "border-line bg-white text-ink-secondary hover:text-ink-primary",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-[11px] font-medium text-purple-700">
                Verified historical replays only (never live matches)
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 justify-between sm:justify-end">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {FORMATS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={cn(
                    "rounded px-2 py-1 text-[10px] font-bold border transition shrink-0",
                    format === f
                      ? "border-charcoal bg-charcoal text-white"
                      : "border-line bg-white text-ink-secondary hover:text-ink-primary",
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void matchesQuery.refetch()}
              aria-label="Refresh matches"
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-line bg-white text-ink-secondary hover:text-brand-dark hover:border-brand-border transition shrink-0"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", matchesQuery.isFetching && "animate-spin")}
              />
            </button>
          </div>
        </div>

        {/* Horizontal Match Cards Row */}
        {matchesQuery.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <MatchCardSkeleton key={i} />
            ))}
          </div>
        ) : matchesQuery.isError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-center">
            <p className="text-sm font-semibold text-red-700">
              Unable to reach the cricket match API
            </p>
            <p className="mt-1 text-xs text-red-600">
              {matchesQuery.error instanceof Error
                ? matchesQuery.error.message
                : "Backend server may be unavailable."}
            </p>
            <button
              type="button"
              onClick={() => void matchesQuery.refetch()}
              className="mt-3 rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Retry
            </button>
          </div>
        ) : matches.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line-strong bg-white px-6 py-8 text-center shadow-card">
            <p className="text-sm font-semibold text-ink-primary">
              {mode === "LIVE" && status === "LIVE"
                ? "No live matches currently available."
                : mode === "REPLAY"
                  ? "No verified historical replay matches loaded yet."
                  : "No matches available for the selected filter."}
            </p>
            <p className="mt-1 text-xs text-ink-secondary max-w-lg mx-auto">
              {matchesQuery.data?.message ||
                (mode === "REPLAY"
                  ? "Import a verified Cricsheet JSON match file with importReplayMatch.ts to test replay mode."
                  : "Real fixtures and live scores appear automatically once synchronized from the configured cricket data provider.")}
            </p>
          </div>
        ) : (
          <div className="relative group/carousel">
            {matches.length > 3 && (
              <>
                <button
                  type="button"
                  onClick={() => scrollCarousel(-320)}
                  aria-label="Previous matches"
                  className="hidden md:flex absolute -left-3 top-1/2 -translate-y-1/2 z-10 h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink-primary shadow-md hover:bg-brand hover:text-white hover:border-brand transition"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollCarousel(320)}
                  aria-label="Next matches"
                  className="hidden md:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink-primary shadow-md hover:bg-brand hover:text-white hover:border-brand transition"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}

            <div
              ref={carouselRef}
              className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x snap-mandatory"
            >
              {matches.map((match) => (
                <div
                  key={match.id}
                  className="w-[86vw] max-w-[300px] sm:w-[290px] lg:w-[285px] shrink-0 snap-start"
                >
                  <MatchCard match={match} />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. QUICK ACCESS SECTION */}
      <QuickAccess />

      {/* 5, 6, 7, 8. TWO-COLUMN NEWS + SIDEBAR SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Main column: Latest Cricket News */}
        <section aria-label="Latest Cricket News" className="lg:col-span-8 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-brand" />
              <h2 className="text-base sm:text-lg font-bold text-ink-primary">
                Latest Cricket News
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void newsQuery.refetch()}
                aria-label="Refresh cricket news"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-line bg-white text-ink-secondary hover:text-brand-dark transition"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", newsQuery.isFetching && "animate-spin")}
                />
              </button>
              <Link
                href="/news"
                className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:text-brand-dark whitespace-nowrap transition"
              >
                All News
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {newsQuery.isLoading ? (
            <div className="space-y-4">
              <NewsCardSkeleton featured />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {[1, 2, 3, 4].map((i) => (
                  <NewsCardSkeleton key={i} />
                ))}
              </div>
            </div>
          ) : newsQuery.isError || newsArticles.length === 0 ? (
            <div className="rounded-lg border border-line bg-white p-8 text-center shadow-card">
              <Newspaper className="h-8 w-8 mx-auto text-ink-muted mb-2" />
              <p className="text-sm font-semibold text-ink-primary">
                No latest cricket news is available right now.
              </p>
              <p className="mt-1 text-xs text-ink-secondary max-w-md mx-auto">
                {newsQuery.isError
                  ? "The news feed could not be reached. Live cricket scores are unaffected."
                  : newsQuery.data?.message ||
                    "Check back shortly for updated stories from authorized cricket news sources."}
              </p>
              <button
                type="button"
                onClick={() => void newsQuery.refetch()}
                className="mt-3 rounded-md border border-brand bg-brand-light px-3.5 py-1.5 text-xs font-semibold text-brand-darker hover:bg-brand hover:text-white transition"
              >
                Retry News Feed
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Featured Story */}
              {featuredArticle && (
                <NewsCard
                  article={featuredArticle}
                  variant="featured"
                  aiSummariesAvailable={newsQuery.data?.aiSummariesAvailable}
                />
              )}

              {/* Responsive News Grid */}
              {gridArticles.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {gridArticles.map((article) => (
                    <NewsCard
                      key={article.id}
                      article={article}
                      variant="grid"
                      aiSummariesAvailable={newsQuery.data?.aiSummariesAvailable}
                    />
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-1 text-[11px] text-ink-muted">
                <span>
                  Source: {newsQuery.data?.providerName}
                  {newsQuery.data?.cached ? " (cached)" : ""}
                </span>
                <Link
                  href="/news"
                  className="font-bold text-brand hover:text-brand-dark inline-flex items-center gap-1"
                >
                  Browse All Categories
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Side column: Upcoming, Recent Results & Verified Data panel */}
        <aside className="lg:col-span-4 space-y-4 min-w-0">
          {/* Upcoming Matches */}
          <div className="rounded-lg border border-line bg-white shadow-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-4 py-2.5">
              <h3 className="text-[13px] font-bold uppercase tracking-wide text-brand-dark">
                Upcoming Matches
              </h3>
              <Link
                href="/schedule"
                className="text-[11px] font-semibold text-ink-secondary hover:text-brand-dark"
              >
                Schedule →
              </Link>
            </div>
            <div className="p-3.5">
              {upcomingMatches.length === 0 ? (
                <p className="text-xs text-ink-secondary py-2">
                  No upcoming fixtures available from the configured provider right now.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {upcomingMatches.map((m) => (
                    <li key={m.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        href={`/matches/${m.id}`}
                        className="block group"
                      >
                        <div className="text-[10px] font-semibold uppercase text-ink-muted">
                          {m.format} · {m.seriesName || "Fixture"}
                        </div>
                        <div className="mt-0.5 text-[13px] font-semibold text-ink-primary group-hover:text-brand-dark transition">
                          {m.teamA.name} vs {m.teamB.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-amber-700 font-medium">
                          {formatMatchStart(m.startTime)}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Recent Results */}
          <div className="rounded-lg border border-line bg-white shadow-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-4 py-2.5">
              <h3 className="text-[13px] font-bold uppercase tracking-wide text-brand-dark">
                Recent Results
              </h3>
              <Link
                href="/archives"
                className="text-[11px] font-semibold text-ink-secondary hover:text-brand-dark"
              >
                Archives →
              </Link>
            </div>
            <div className="p-3.5">
              {recentResults.length === 0 ? (
                <p className="text-xs text-ink-secondary py-2">
                  No completed match results available right now.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {recentResults.map((m) => (
                    <li key={m.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        href={`/matches/${m.id}`}
                        className="block group"
                      >
                        <div className="text-[10px] font-semibold uppercase text-ink-muted">
                          {m.format} · {m.seriesName || "Result"}
                        </div>
                        <div className="mt-0.5 text-[13px] font-semibold text-ink-primary group-hover:text-brand-dark transition">
                          {m.teamA.shortName || m.teamA.name} vs {m.teamB.shortName || m.teamB.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-blue-700 font-medium truncate">
                          {m.resultText || "Completed"}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* News Categories Quick Jump */}
          <div className="rounded-lg border border-line bg-white shadow-card overflow-hidden">
            <div className="border-b border-line bg-surface-subtle px-4 py-2.5">
              <h3 className="text-[13px] font-bold uppercase tracking-wide text-brand-dark">
                News Topics
              </h3>
            </div>
            <div className="p-3.5 flex flex-wrap gap-1.5">
              {[
                { label: "India Cricket", cat: "INDIA" },
                { label: "International", cat: "INTERNATIONAL" },
                { label: "Women's Cricket", cat: "WOMENS" },
                { label: "Test Cricket", cat: "TEST" },
                { label: "ODI Cricket", cat: "ODI" },
                { label: "T20 Cricket", cat: "T20" },
                { label: "IPL & Leagues", cat: "LEAGUES" },
                { label: "Player News", cat: "PLAYER" },
                { label: "Series Updates", cat: "SERIES" },
              ].map((t) => (
                <Link
                  key={t.cat}
                  href={`/news?category=${t.cat}`}
                  className="rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-ink-primary hover:bg-brand-light hover:border-brand-border hover:text-brand-darker transition"
                >
                  {t.label}
                </Link>
              ))}
            </div>
          </div>

          {/* Data Integrity Notice */}
          <div className="rounded-lg border border-brand-border bg-brand-light/60 p-4 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-brand-darker mb-1">
              <ShieldCheck className="h-4 w-4 text-brand" />
              Verified Data Only
            </div>
            <p className="text-ink-secondary leading-relaxed">
              Every live score comes strictly from the configured cricket provider, and every news headline links directly to its original publisher. Missing data is shown honestly as unavailable.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function MatchCentrePage() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <MatchCardSkeleton key={i} />
          ))}
        </div>
      }
    >
      <HomePageContent />
    </Suspense>
  );
}
