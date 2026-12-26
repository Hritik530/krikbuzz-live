"use client";

import Link from "next/link";
import type { MatchListItemDTO } from "@krikbuzz/shared-types";
import { AlertTriangle, Clock } from "lucide-react";
import { FreshnessBadge } from "./FreshnessBadge";
import { cn, formatMatchStart, formatMatchStatusLabel, formatRelativeTimestamp } from "@/lib/utils";

function TeamScoreRow({
  name,
  shortName,
  logoUrl,
  scoreText,
  oversText,
  isLeading,
}: {
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  scoreText?: string;
  oversText?: string;
  isLeading?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <div className="flex items-center gap-2 min-w-0">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={name}
            loading="lazy"
            className="h-5 w-5 rounded-full object-cover border border-line bg-surface-subtle shrink-0"
          />
        ) : (
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-line bg-surface-subtle text-[9px] font-bold text-ink-secondary shrink-0">
            {(shortName || name).slice(0, 2).toUpperCase()}
          </span>
        )}
        <span
          className={cn(
            "truncate text-[13px]",
            isLeading ? "font-bold text-ink-primary" : "font-medium text-ink-primary",
          )}
        >
          {name}
        </span>
      </div>
      <div className="text-right shrink-0 tabular-nums">
        {scoreText ? (
          <span className="text-[13px] font-bold text-ink-primary">
            {scoreText}{" "}
            {oversText && (
              <span className="text-[11px] font-normal text-ink-secondary">({oversText})</span>
            )}
          </span>
        ) : (
          <span className="text-[11px] text-ink-muted">—</span>
        )}
      </div>
    </div>
  );
}

function getStatusTextClass(match: MatchListItemDTO): string {
  if (match.matchMode === "REPLAY") return "text-purple-700";
  switch (match.status) {
    case "LIVE":
      return "text-red-600";
    case "INNINGS_BREAK":
    case "DELAYED":
      return "text-amber-700";
    case "UPCOMING":
      return "text-amber-700";
    case "COMPLETED":
      return "text-blue-700";
    default:
      return "text-ink-secondary";
  }
}

export function MatchCard({ match, className }: { match: MatchListItemDTO; className?: string }) {
  const innA = match.innings.filter((i) => i.battingTeamId === match.teamA.id).at(-1);
  const innB = match.innings.filter((i) => i.battingTeamId === match.teamB.id).at(-1);

  const statusLine =
    match.resultText ||
    match.statusNote ||
    (match.status === "UPCOMING"
      ? `Starts ${formatMatchStart(match.startTime)}`
      : formatMatchStatusLabel(match.status));

  const primaryActionLabel = match.status === "UPCOMING" ? "SCHEDULE" : "SCORECARD";
  const secondaryActionLabel = match.status === "LIVE" ? "LIVE" : "DETAILS";

  return (
    <article
      className={cn(
        "group flex h-full min-h-[178px] flex-col justify-between rounded-lg border border-line bg-white shadow-card hover:shadow-card-hover hover:border-line-strong transition overflow-hidden",
        className,
      )}
    >
      {/* Top metadata */}
      <Link href={`/matches/${match.id}`} className="flex-1 flex flex-col justify-between p-3.5 pb-2.5">
        <div>
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-ink-secondary truncate">
                {match.format} · {match.seriesName || "Verified Fixture"}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide">
                <span className={getStatusTextClass(match)}>
                  {match.status === "LIVE" && match.matchMode === "LIVE" && (
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 mr-1 align-middle animate-pulse" />
                  )}
                  {match.matchMode === "REPLAY"
                    ? "REPLAY"
                    : formatMatchStatusLabel(match.status)}
                </span>
                {match.venue && (
                  <span className="text-ink-muted font-normal normal-case truncate">
                    · {match.venue}
                  </span>
                )}
              </div>
            </div>
            <FreshnessBadge freshness={match.dataFreshness} mode={match.matchMode} />
          </div>

          {/* Middle teams & scores */}
          <div className="mt-1 space-y-0.5">
            <TeamScoreRow
              name={match.teamA.name}
              shortName={match.teamA.shortName}
              logoUrl={match.teamA.logoUrl}
              scoreText={innA ? `${innA.runs}/${innA.wickets}` : undefined}
              oversText={innA?.overs}
              isLeading={Boolean(innA && innB && innA.runs > innB.runs)}
            />
            <TeamScoreRow
              name={match.teamB.name}
              shortName={match.teamB.shortName}
              logoUrl={match.teamB.logoUrl}
              scoreText={innB ? `${innB.runs}/${innB.wickets}` : undefined}
              oversText={innB?.overs}
              isLeading={Boolean(innA && innB && innB.runs > innA.runs)}
            />
          </div>
        </div>

        {/* Reconciliation warning if flagged */}
        <div className="mt-2.5 space-y-1">
          {!match.scoreReconciled && (
            <div className="flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span className="truncate">Score check flagged</span>
            </div>
          )}
          <div className={cn("text-[12px] font-medium truncate", getStatusTextClass(match))}>
            {statusLine}
          </div>
        </div>
      </Link>

      {/* Bottom bar with actions */}
      <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-subtle/70 px-3.5 py-2 text-[11px]">
        <span className="inline-flex items-center gap-1 text-[10px] text-ink-muted truncate">
          <Clock className="h-3 w-3 shrink-0" />
          {formatRelativeTimestamp(match.sourceUpdatedAt ?? match.lastSuccessfulSyncAt)}
        </span>
        <div className="flex items-center gap-3 shrink-0 font-bold uppercase tracking-wide text-[10px]">
          <Link
            href={`/matches/${match.id}`}
            className="text-ink-secondary hover:text-brand-dark transition"
          >
            {primaryActionLabel}
          </Link>
          <Link
            href={`/matches/${match.id}`}
            className="text-brand hover:text-brand-dark transition"
          >
            {secondaryActionLabel}
          </Link>
        </div>
      </div>
    </article>
  );
}
