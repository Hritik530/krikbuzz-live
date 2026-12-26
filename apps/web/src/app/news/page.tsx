"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  NEWS_CATEGORIES,
  type NewsArticleDTO,
  type NewsCategory,
} from "@krikbuzz/shared-types";
import { Newspaper, RefreshCw, Search } from "lucide-react";
import { api } from "@/services/api";
import { NewsCard } from "@/components/NewsCard";
import { NewsCardSkeleton } from "@/components/Skeletons";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 9;

function CricketNewsContent() {
  const searchParams = useSearchParams();
  const initialCatRaw = searchParams.get("category")?.toUpperCase() ?? "LATEST";
  const validInitialCat = NEWS_CATEGORIES.some((c) => c.id === initialCatRaw)
    ? (initialCatRaw as NewsCategory)
    : "LATEST";

  const [category, setCategory] = useState<NewsCategory>(validInitialCat);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [accumulated, setAccumulated] = useState<NewsArticleDTO[]>([]);

  useEffect(() => {
    const paramCat = searchParams.get("category")?.toUpperCase();
    if (paramCat && NEWS_CATEGORIES.some((c) => c.id === paramCat)) {
      setCategory(paramCat as NewsCategory);
      setPage(1);
      setAccumulated([]);
    }
  }, [searchParams]);

  const newsQuery = useQuery({
    queryKey: ["news", { category, page, q: searchQuery }],
    queryFn: () =>
      api.listNews({
        category,
        page,
        pageSize: PAGE_SIZE,
        q: searchQuery || undefined,
      }),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  useEffect(() => {
    if (!newsQuery.data?.articles) return;
    if (page === 1) {
      setAccumulated(newsQuery.data.articles);
    } else {
      setAccumulated((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        const next = [...prev];
        for (const item of newsQuery.data.articles) {
          if (!seen.has(item.id)) next.push(item);
        }
        return next;
      });
    }
  }, [newsQuery.data, page]);

  const selectCategory = (cat: NewsCategory) => {
    setCategory(cat);
    setPage(1);
    setAccumulated([]);
  };

  const featured = page === 1 || accumulated.length > 0 ? accumulated[0] : null;
  const rest = accumulated.slice(1);
  const activeMeta = NEWS_CATEGORIES.find((c) => c.id === category);

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="rounded-lg border border-line bg-white p-4 sm:p-5 shadow-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-ink-primary flex items-center gap-2">
              <Newspaper className="h-5 w-5 text-brand" />
              Cricket News
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-ink-secondary">
              Real, recent cricket journalism across international and domestic cricket, sorted newest first. Every story links directly to its original publisher.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearchQuery(searchInput.trim());
                setPage(1);
                setAccumulated([]);
              }}
              className="flex items-center rounded-md border border-line bg-surface-subtle overflow-hidden"
            >
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search news..."
                aria-label="Search cricket news"
                className="w-40 sm:w-52 bg-transparent px-3 py-1.5 text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Submit search"
                className="px-2.5 py-1.5 text-ink-secondary hover:text-brand-dark transition"
              >
                <Search className="h-3.5 w-3.5" />
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                setAccumulated([]);
                void newsQuery.refetch();
              }}
              aria-label="Refresh cricket news"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-white text-ink-secondary hover:text-brand-dark transition shrink-0"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", newsQuery.isFetching && "animate-spin")}
              />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          className="mt-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 border-t border-line pt-3"
          role="tablist"
          aria-label="Cricket news categories"
        >
          {NEWS_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              onClick={() => selectCategory(cat.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-semibold whitespace-nowrap transition shrink-0",
                category === cat.id
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-surface-subtle text-ink-secondary hover:border-brand-border hover:text-brand-darker",
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </section>

      {/* Active filter summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary px-0.5">
        <div>
          Showing <span className="font-semibold text-ink-primary">{activeMeta?.label}</span>
          {searchQuery && (
            <>
              {" "}matching &ldquo;<span className="font-semibold text-ink-primary">{searchQuery}</span>&rdquo;{" "}
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearchQuery("");
                  setPage(1);
                  setAccumulated([]);
                }}
                className="text-brand font-semibold hover:underline ml-1"
              >
                Clear
              </button>
            </>
          )}
        </div>
        {newsQuery.data && (
          <div className="text-[11px] text-ink-muted">
            {newsQuery.data.total} article{newsQuery.data.total === 1 ? "" : "s"} ·{" "}
            Source: {newsQuery.data.providerName}
            {newsQuery.data.cached ? " (cached)" : ""}
          </div>
        )}
      </div>

      {/* Content */}
      {newsQuery.isLoading && accumulated.length === 0 ? (
        <div className="space-y-4">
          <NewsCardSkeleton featured />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <NewsCardSkeleton key={i} />
            ))}
          </div>
        </div>
      ) : newsQuery.isError && accumulated.length === 0 ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-8 text-center">
          <p className="text-sm font-semibold text-red-700">
            No latest cricket news is available right now.
          </p>
          <p className="mt-1 text-xs text-red-600">
            Unable to reach the configured news source. Please try again shortly.
          </p>
          <button
            type="button"
            onClick={() => void newsQuery.refetch()}
            className="mt-3 rounded-md bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      ) : accumulated.length === 0 ? (
        <div className="rounded-lg border border-line bg-white p-10 text-center shadow-card">
          <Newspaper className="h-9 w-9 mx-auto text-ink-muted mb-2" />
          <p className="text-sm font-semibold text-ink-primary">
            No latest cricket news is available right now.
          </p>
          <p className="mt-1 text-xs text-ink-secondary max-w-md mx-auto">
            {newsQuery.data?.message ||
              "Try selecting another category or clearing your search filter."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {featured && (
            <NewsCard
              article={featured}
              variant="featured"
              aiSummariesAvailable={newsQuery.data?.aiSummariesAvailable}
            />
          )}

          {rest.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rest.map((article) => (
                <NewsCard
                  key={article.id}
                  article={article}
                  variant="grid"
                  aiSummariesAvailable={newsQuery.data?.aiSummariesAvailable}
                />
              ))}
            </div>
          )}

          {/* Load More Pagination */}
          {newsQuery.data?.hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={newsQuery.isFetching}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-brand bg-white px-6 py-2 text-xs font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50 transition shadow-card"
              >
                {newsQuery.isFetching ? "Loading more articles..." : "Load More Cricket News"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CricketNewsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <NewsCardSkeleton featured />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <NewsCardSkeleton key={i} />
            ))}
          </div>
        </div>
      }
    >
      <CricketNewsContent />
    </Suspense>
  );
}
