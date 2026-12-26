"use client";

import { useState } from "react";
import type { NewsArticleDTO } from "@krikbuzz/shared-types";
import { ArrowRight, Newspaper, Sparkles } from "lucide-react";
import { api, ApiClientError } from "@/services/api";
import { cn, formatPublishedDateTime } from "@/lib/utils";

const CATEGORY_LABELS: Record<string, string> = {
  LATEST: "Latest",
  INTERNATIONAL: "International",
  INDIA: "India",
  WOMENS: "Women's",
  TEST: "Test",
  ODI: "ODI",
  T20: "T20",
  LEAGUES: "T20 Leagues",
  PLAYER: "Player News",
  SERIES: "Series",
};

function ArticleThumbnail({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center bg-gradient-to-br from-brand-light via-surface-subtle to-surface-hover text-brand-dark/70 select-none",
          className,
        )}
        aria-hidden="true"
      >
        <Newspaper className="h-8 w-8 mb-1 opacity-70" />
        <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
          Krikbuzz News
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn("object-cover bg-surface-subtle", className)}
    />
  );
}

export function NewsCard({
  article,
  variant = "grid",
  aiSummariesAvailable = false,
}: {
  article: NewsArticleDTO;
  variant?: "featured" | "grid" | "compact";
  aiSummariesAvailable?: boolean;
}) {
  const [aiText, setAiText] = useState<string | null>(article.aiSummary);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const publishedText = formatPublishedDateTime(article.publishedAt);
  const categoryLabel = CATEGORY_LABELS[article.category] || article.category;

  const handleSummarize = async () => {
    setAiError(null);
    setAiLoading(true);
    try {
      const res = await api.summarizeNewsArticle(article.id);
      setAiText(res.aiSummary);
    } catch (err) {
      setAiError(
        err instanceof ApiClientError
          ? err.message
          : "AI summary unavailable. Please read the original article.",
      );
    } finally {
      setAiLoading(false);
    }
  };

  if (variant === "compact") {
    return (
      <article className="py-3 border-b border-line last:border-b-0 flex gap-3">
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded overflow-hidden border border-line"
        >
          <ArticleThumbnail
            src={article.imageUrl}
            alt={article.title}
            className="h-16 w-24"
          />
        </a>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-brand-dark mb-0.5">
            <span>{categoryLabel}</span>
            <span className="text-ink-muted">·</span>
            <span className="text-ink-secondary font-normal normal-case truncate">
              {article.sourceName}
            </span>
          </div>
          <a
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] font-semibold text-ink-primary hover:text-brand-dark leading-snug line-clamp-2 transition"
          >
            {article.title}
          </a>
          {publishedText && (
            <div className="mt-1 text-[10px] text-ink-muted">{publishedText}</div>
          )}
        </div>
      </article>
    );
  }

  if (variant === "featured") {
    return (
      <article className="rounded-lg border border-line bg-white overflow-hidden shadow-card hover:shadow-card-hover transition">
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block overflow-hidden"
        >
          <ArticleThumbnail
            src={article.imageUrl}
            alt={article.title}
            className="h-52 sm:h-64 md:h-72 w-full"
          />
        </a>
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] mb-2">
            <span className="rounded bg-brand-light px-2 py-0.5 font-bold uppercase tracking-wide text-brand-darker text-[10px]">
              {categoryLabel}
            </span>
            <span className="font-medium text-ink-secondary">
              Source: {article.sourceName}
            </span>
            {publishedText && (
              <>
                <span className="text-line-strong">•</span>
                <span className="text-ink-muted">Published: {publishedText}</span>
              </>
            )}
          </div>

          <h3 className="text-lg sm:text-xl font-bold text-ink-primary leading-snug">
            <a
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-brand-dark transition"
            >
              {article.title}
            </a>
          </h3>

          {article.summary && (
            <p className="mt-2 text-sm text-ink-secondary leading-relaxed">
              {article.summary}
            </p>
          )}

          {aiText && (
            <div className="mt-3 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <div className="flex items-center gap-1 font-bold uppercase tracking-wide text-[10px] text-sky-700 mb-0.5">
                <Sparkles className="h-3 w-3" />
                AI Summary (Source-Grounded)
              </div>
              <p className="leading-relaxed">{aiText}</p>
            </div>
          )}

          {aiError && (
            <p className="mt-2 text-[11px] text-red-600">{aiError}</p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line">
            <a
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[13px] font-bold text-brand hover:text-brand-dark transition"
            >
              Read Full Article
              <ArrowRight className="h-3.5 w-3.5" />
            </a>

            {aiSummariesAvailable && !aiText && (
              <button
                type="button"
                onClick={() => void handleSummarize()}
                disabled={aiLoading}
                className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:border-brand-border hover:text-brand-dark disabled:opacity-50 transition"
              >
                <Sparkles className="h-3 w-3" />
                {aiLoading ? "Summarizing..." : "AI Summary"}
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="flex h-full flex-col rounded-lg border border-line bg-white overflow-hidden shadow-card hover:shadow-card-hover transition">
      <a
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block overflow-hidden"
      >
        <ArticleThumbnail
          src={article.imageUrl}
          alt={article.title}
          className="h-40 w-full"
        />
      </a>
      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] mb-1.5">
          <span className="rounded bg-brand-light px-1.5 py-0.5 font-bold uppercase tracking-wide text-brand-darker">
            {categoryLabel}
          </span>
          <span className="text-ink-secondary truncate font-medium">
            {article.sourceName}
          </span>
        </div>

        <h3 className="text-[14px] font-bold text-ink-primary leading-snug line-clamp-2">
          <a
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-brand-dark transition"
          >
            {article.title}
          </a>
        </h3>

        {article.summary && (
          <p className="mt-1.5 text-[12px] text-ink-secondary leading-relaxed line-clamp-3">
            {article.summary}
          </p>
        )}

        {aiText && (
          <div className="mt-2 rounded border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
            <span className="font-bold uppercase text-[9px] text-sky-700 mr-1">AI Summary:</span>
            {aiText}
          </div>
        )}

        {aiError && <p className="mt-1.5 text-[11px] text-red-600">{aiError}</p>}

        <div className="mt-auto pt-3 flex flex-col gap-2">
          {publishedText && (
            <div className="text-[10px] text-ink-muted">Published: {publishedText}</div>
          )}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
            <a
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-bold text-brand hover:text-brand-dark transition"
            >
              Read More
              <ArrowRight className="h-3 w-3" />
            </a>
            {aiSummariesAvailable && !aiText && (
              <button
                type="button"
                onClick={() => void handleSummarize()}
                disabled={aiLoading}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-ink-secondary hover:text-brand-dark disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                {aiLoading ? "..." : "AI"}
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
