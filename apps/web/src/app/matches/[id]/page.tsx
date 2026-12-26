"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AskMatchResponseDTO,
  ChatMessageDTO,
  DeliveryDTO,
  MatchDetailDTO,
  PredictionBucketApi,
} from "@krikbuzz/shared-types";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Clock,
  Info,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  StepForward,
  Target,
  Trophy,
  Wifi,
  WifiOff,
} from "lucide-react";
import { api, ApiClientError } from "@/services/api";
import { useMatchSocket } from "@/hooks/useMatchSocket";
import { useAuthStore } from "@/store/authStore";
import { FreshnessBadge } from "@/components/FreshnessBadge";
import { cn, formatMatchStart, formatMatchStatusLabel, formatRelativeTimestamp } from "@/lib/utils";

type TabId = "timeline" | "scorecard" | "info" | "predictions" | "leaderboard" | "chat" | "ask";

const SUGGESTED_QUESTIONS = [
  "What's the current score?",
  "Who is batting?",
  "What happened in the last over?",
  "Who took the last wicket?",
  "What is the current run rate?",
];

export default function MatchDetailsPage() {
  const params = useParams();
  const matchId = String(params.id);
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const [tab, setTab] = useState<TabId>("timeline");
  const [liveBalls, setLiveBalls] = useState<DeliveryDTO[]>([]);
  const [liveChat, setLiveChat] = useState<ChatMessageDTO[]>([]);

  // Prediction state
  const [predInnings, setPredInnings] = useState(1);
  const [predOver, setPredOver] = useState(1);
  const [predBucket, setPredBucket] = useState<PredictionBucketApi>("6-10");
  const [predFeedback, setPredFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [predSubmitting, setPredSubmitting] = useState(false);

  // Chat state
  const [chatInput, setChatInput] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);

  // Ask the Match state
  const [askInput, setAskInput] = useState("");
  const [askHistory, setAskHistory] = useState<
    Array<{ question: string; response: AskMatchResponseDTO }>
  >([]);
  const [askLoading, setAskLoading] = useState(false);

  // Replay control feedback
  const [replayMsg, setReplayMsg] = useState<string | null>(null);

  const matchQuery = useQuery({
    queryKey: ["match", matchId],
    queryFn: () => api.getMatch(matchId),
    refetchInterval: 30_000,
  });

  const scorecardQuery = useQuery({
    queryKey: ["scorecard", matchId],
    queryFn: () => api.getScorecard(matchId),
    enabled: tab === "scorecard",
  });

  const ballsQuery = useQuery({
    queryKey: ["balls", matchId],
    queryFn: () => api.getBalls(matchId, 0),
  });

  const leaderboardQuery = useQuery({
    queryKey: ["leaderboard", matchId],
    queryFn: () => api.getLeaderboard(matchId),
    enabled: tab === "leaderboard",
  });

  const myPredsQuery = useQuery({
    queryKey: ["my-predictions", matchId],
    queryFn: () => api.getMyPredictions(matchId),
    enabled: Boolean(user) && tab === "predictions",
  });

  const chatQuery = useQuery({
    queryKey: ["chat", matchId],
    queryFn: () => api.getChatHistory(matchId),
    enabled: tab === "chat",
  });

  useEffect(() => {
    if (ballsQuery.data?.balls) {
      setLiveBalls(ballsQuery.data.balls);
    }
  }, [ballsQuery.data]);

  useEffect(() => {
    if (chatQuery.data?.messages) {
      setLiveChat(chatQuery.data.messages);
    }
  }, [chatQuery.data]);

  useEffect(() => {
    if (matchQuery.data) {
      const currentInn = matchQuery.data.innings.find(
        (i) => i.inningsNumber === matchQuery.data.currentInnings,
      );
      const nextOver = Math.floor((currentInn?.legalBalls ?? 0) / 6) + 2;
      setPredInnings(matchQuery.data.currentInnings);
      setPredOver(Math.max(1, nextOver));
    }
  }, [matchQuery.data?.currentInnings]);

  const handleBall = useCallback((delivery: DeliveryDTO, isCorrection: boolean) => {
    setLiveBalls((prev) => {
      if (isCorrection) {
        return prev.map((b) => (b.seq === delivery.seq ? delivery : b));
      }
      if (prev.some((b) => b.seq === delivery.seq)) return prev;
      return [...prev, delivery].sort((a, b) => a.seq - b.seq);
    });
  }, []);

  const handleScoreUpdate = useCallback(
    (updated: MatchDetailDTO) => {
      queryClient.setQueryData(["match", matchId], updated);
      void queryClient.invalidateQueries({ queryKey: ["scorecard", matchId] });
    },
    [matchId, queryClient],
  );

  const handleCommentary = useCallback((deliverySeq: number, text: string, aiModel: string | null) => {
    setLiveBalls((prev) =>
      prev.map((b) =>
        b.seq === deliverySeq ? { ...b, commentary: { text, aiGenerated: true, aiModel } } : b,
      ),
    );
  }, []);

  const handleChat = useCallback((msg: ChatMessageDTO) => {
    setLiveChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
  }, []);

  const handlePredictionSettled = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["my-predictions", matchId] });
    void queryClient.invalidateQueries({ queryKey: ["leaderboard", matchId] });
  }, [matchId, queryClient]);

  const { connectionState } = useMatchSocket(matchId, {
    onBall: handleBall,
    onScoreUpdate: handleScoreUpdate,
    onCommentary: handleCommentary,
    onChat: handleChat,
    onPredictionSettled: handlePredictionSettled,
  });

  const submitPrediction = async (e: FormEvent) => {
    e.preventDefault();
    setPredFeedback(null);
    setPredSubmitting(true);
    try {
      await api.submitPrediction(matchId, {
        innings: predInnings,
        over: predOver,
        bucket: predBucket,
      });
      setPredFeedback({
        type: "ok",
        text: `Prediction locked in: ${predBucket} runs in innings ${predInnings}, over ${predOver}.`,
      });
      void myPredsQuery.refetch();
    } catch (err) {
      setPredFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to submit prediction.",
      });
    } finally {
      setPredSubmitting(false);
    }
  };

  const submitChat = async (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    setChatError(null);
    setChatSending(true);
    try {
      const msg = await api.sendChatMessage(matchId, chatInput.trim());
      setLiveChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setChatInput("");
    } catch (err) {
      setChatError(
        err instanceof ApiClientError ? err.message : "Unable to send message right now.",
      );
    } finally {
      setChatSending(false);
    }
  };

  const submitAsk = async (question: string) => {
    const q = question.trim();
    if (!q) return;
    setAskLoading(true);
    setAskInput("");
    try {
      const response = await api.askMatch(matchId, q);
      setAskHistory((prev) => [{ question: q, response }, ...prev]);
    } catch (err) {
      setAskHistory((prev) => [
        {
          question: q,
          response: {
            answer:
              err instanceof ApiClientError
                ? err.message
                : "I cannot verify this information from the available match data.",
            verified: false,
            dataFreshness: matchQuery.data?.dataFreshness ?? "UNAVAILABLE",
            sourceUpdatedAt: matchQuery.data?.sourceUpdatedAt ?? null,
            factsUsed: [],
          },
        },
        ...prev,
      ]);
    } finally {
      setAskLoading(false);
    }
  };

  const runReplayAction = async (action: "start" | "pause" | "reset" | "step") => {
    try {
      const res = await api.controlReplay(matchId, { action });
      setReplayMsg(res.message);
      if (action === "reset") setLiveBalls([]);
      void matchQuery.refetch();
      void ballsQuery.refetch();
    } catch (err) {
      setReplayMsg(err instanceof ApiClientError ? err.message : "Replay action failed.");
    }
  };

  if (matchQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-lg border border-line bg-white shadow-card" />
        <div className="h-96 animate-pulse rounded-lg border border-line bg-white shadow-card" />
      </div>
    );
  }

  if (matchQuery.isError || !matchQuery.data) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-8 text-center">
        <p className="font-semibold text-red-700">Match unavailable or not found</p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Live Scores
        </Link>
      </div>
    );
  }

  const match = matchQuery.data;
  const currentInn =
    match.innings.find((i) => i.inningsNumber === match.currentInnings) ??
    match.innings[match.innings.length - 1];

  return (
    <div className="space-y-4">
      {/* Breadcrumb + WebSocket stream status */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 font-medium text-ink-secondary hover:text-brand-dark transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Matches
        </Link>

        <div
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
            connectionState === "connected"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : connectionState === "reconnecting"
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-line bg-white text-ink-secondary",
          )}
        >
          {connectionState === "connected" ? (
            <Wifi className="h-3 w-3" />
          ) : (
            <WifiOff className="h-3 w-3" />
          )}
          {connectionState === "connected"
            ? "Stream Live"
            : connectionState === "reconnecting"
              ? "Reconnecting..."
              : "Connecting..."}
        </div>
      </div>

      {/* Main Match Header & Live Score Panel */}
      <section className="rounded-lg border border-line bg-white shadow-card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 sm:px-5 py-3.5 bg-surface-subtle">
          <div>
            <div className="text-[11px] font-semibold text-brand-dark">
              {match.seriesName || "Verified Match"} · {match.format} ·{" "}
              <span className="uppercase">{formatMatchStatusLabel(match.status)}</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-ink-primary mt-0.5">
              {match.title}
            </h1>
            {match.venue && (
              <p className="text-xs text-ink-secondary mt-0.5">{match.venue}</p>
            )}
          </div>
          <FreshnessBadge freshness={match.dataFreshness} mode={match.matchMode} />
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Scores */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {match.innings.length === 0 ? (
              <div className="col-span-2 text-sm text-ink-secondary py-2">
                Score data is not yet available from the provider.
              </div>
            ) : (
              match.innings.map((inn) => (
                <div
                  key={inn.inningsNumber}
                  className={cn(
                    "rounded-md border p-3.5",
                    inn.inningsNumber === match.currentInnings
                      ? "border-brand-border bg-brand-light/40"
                      : "border-line bg-surface-subtle/60",
                  )}
                >
                  <div className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wide">
                    Innings {inn.inningsNumber} · {inn.battingTeamName}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                    <span className="text-2xl sm:text-3xl font-extrabold text-ink-primary">
                      {inn.runs}/{inn.wickets}
                    </span>
                    <span className="text-sm font-medium text-ink-secondary">
                      ({inn.overs} ov)
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-ink-secondary">
                    CRR:{" "}
                    <span className="text-ink-primary font-bold">
                      {inn.runRate ?? "N/A"}
                    </span>
                    {" · "}Extras:{" "}
                    <span className="text-ink-primary font-semibold">{inn.extrasTotal}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Chase / Result / Timestamp */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-line">
            <div className="space-y-0.5">
              {match.targetRuns !== null && match.remainingRuns !== null && (
                <div className="text-ink-primary font-medium tabular-nums">
                  Target <span className="font-bold">{match.targetRuns}</span> · Need{" "}
                  <span className="font-bold text-brand-dark">{match.remainingRuns}</span> runs
                  {match.remainingLegalBalls !== null && ` in ${match.remainingLegalBalls} balls`}
                  {match.requiredRunRate !== null && ` (RRR ${match.requiredRunRate})`}
                </div>
              )}
              <div className="font-semibold text-red-600">
                {match.resultText || match.statusNote || match.tossText || formatMatchStatusLabel(match.status)}
              </div>
            </div>

            <div className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
              <Clock className="h-3.5 w-3.5" />
              <span>
                Updated: {formatRelativeTimestamp(match.sourceUpdatedAt ?? match.lastSuccessfulSyncAt)}
              </span>
            </div>
          </div>

          {!match.scoreReconciled && match.discrepancyNote && (
            <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{match.discrepancyNote}</span>
            </div>
          )}

          {/* Active Batters / Bowler */}
          {(match.activeBatters.length > 0 || match.activeBowler) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {match.activeBatters.length > 0 && (
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                    Batting
                  </div>
                  <div className="space-y-1">
                    {match.activeBatters.map((b) => (
                      <div key={b.playerId} className="flex items-center justify-between">
                        <span className="font-semibold text-ink-primary">{b.name}</span>
                        <span className="tabular-nums text-ink-secondary">
                          <span className="font-bold text-ink-primary">{b.runs}</span> ({b.balls}) · SR{" "}
                          {b.strikeRate ?? "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {match.activeBowler && (
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                    Bowling
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink-primary">{match.activeBowler.name}</span>
                    <span className="tabular-nums text-ink-secondary">
                      <span className="font-bold text-ink-primary">
                        {match.activeBowler.wickets}/{match.activeBowler.runs}
                      </span>{" "}
                      ({match.activeBowler.overs}) · Econ {match.activeBowler.economy ?? "—"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Admin-only Replay Controls */}
          {user?.role === "ADMIN" && match.matchMode === "REPLAY" && (
            <div className="rounded-md border border-purple-200 bg-purple-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-purple-900">
                  Admin Replay Controls (Historical Verified Data Only)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void runReplayAction("start")}
                    className="inline-flex items-center gap-1 rounded bg-purple-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-purple-700"
                  >
                    <Play className="h-3 w-3" /> Start
                  </button>
                  <button
                    type="button"
                    onClick={() => void runReplayAction("step")}
                    className="inline-flex items-center gap-1 rounded border border-purple-300 bg-white px-2.5 py-1 text-xs font-semibold text-purple-800 hover:bg-purple-100"
                  >
                    <StepForward className="h-3 w-3" /> Step Ball
                  </button>
                  <button
                    type="button"
                    onClick={() => void runReplayAction("pause")}
                    className="inline-flex items-center gap-1 rounded border border-purple-300 bg-white px-2.5 py-1 text-xs font-semibold text-purple-800 hover:bg-purple-100"
                  >
                    <Pause className="h-3 w-3" /> Pause
                  </button>
                  <button
                    type="button"
                    onClick={() => void runReplayAction("reset")}
                    className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                </div>
              </div>
              {replayMsg && <p className="mt-1.5 text-[11px] text-purple-800">{replayMsg}</p>}
            </div>
          )}
        </div>

        {/* Navigation Tabs Bar */}
        <div
          className="flex gap-0.5 overflow-x-auto no-scrollbar border-t border-line bg-white px-2 sm:px-4"
          role="tablist"
          aria-label="Match sections"
        >
          {[
            { id: "timeline" as TabId, label: "Commentary", icon: Clock },
            { id: "scorecard" as TabId, label: "Scorecard", icon: Target },
            { id: "info" as TabId, label: "Match Info", icon: Info },
            { id: "predictions" as TabId, label: "Predictions", icon: Sparkles },
            { id: "leaderboard" as TabId, label: "Leaderboard", icon: Trophy },
            { id: "chat" as TabId, label: "Fan Chat", icon: MessageSquare },
            { id: "ask" as TabId, label: "Ask the Match", icon: Bot },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 text-[13px] font-semibold transition border-b-2",
                tab === id
                  ? "border-brand text-brand-dark"
                  : "border-transparent text-ink-secondary hover:text-ink-primary",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Tab Content Panel */}
      <section className="rounded-lg border border-line bg-white p-4 sm:p-5 shadow-card">
        {tab === "timeline" && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-ink-primary border-b border-line pb-2">
              Ball-by-Ball Timeline
            </h2>
            {liveBalls.length === 0 ? (
              <p className="text-sm text-ink-secondary py-10 text-center">
                No validated ball-by-ball deliveries available for this match yet.
              </p>
            ) : (
              <div className="divide-y divide-line">
                {[...liveBalls].reverse().map((ball) => (
                  <div key={ball.seq} className="flex gap-3 py-3 first:pt-1 last:pb-1">
                    <div className="flex flex-col items-center shrink-0 w-10">
                      <div
                        className={cn(
                          "flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold tabular-nums",
                          ball.wicket
                            ? "bg-red-600 text-white"
                            : ball.runs === 6
                              ? "bg-purple-600 text-white"
                              : ball.runs === 4
                                ? "bg-brand text-white"
                                : "bg-surface-hover text-ink-primary border border-line",
                        )}
                      >
                        {ball.wicket ? "W" : ball.totalRuns}
                      </div>
                      <span className="mt-1 text-[10px] font-semibold text-ink-muted tabular-nums">
                        {ball.overNumber}.{ball.ballNumber}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-ink-primary">
                          {ball.bowlerName ?? "Bowler"} to {ball.batterName ?? "Batter"}
                        </span>
                        {ball.extraType && (
                          <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            {ball.extraType}
                          </span>
                        )}
                        {ball.isCorrected && (
                          <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                            Corrected (r{ball.revision})
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-ink-secondary">
                        {ball.wicket
                          ? `WICKET — ${ball.dismissalType ?? "Out"}${ball.dismissedBatterName ? ` (${ball.dismissedBatterName})` : ""}`
                          : `${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}${!ball.isLegalDelivery ? " (illegal delivery)" : ""}`}
                      </div>
                      {ball.commentary && (
                        <div className="mt-1.5 rounded border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900">
                          <span className="mr-1.5 rounded bg-sky-200/70 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-800">
                            AI Commentary
                          </span>
                          {ball.commentary.text}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "scorecard" && (
          <div className="space-y-6">
            {scorecardQuery.isLoading ? (
              <div className="h-40 animate-pulse rounded bg-surface-hover" />
            ) : !scorecardQuery.data || scorecardQuery.data.innings.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink-secondary">
                Scorecard data is not yet available from the provider.
              </p>
            ) : (
              scorecardQuery.data.innings.map((inn) => (
                <div key={inn.inningsNumber} className="space-y-3">
                  <div className="flex items-center justify-between rounded-md bg-charcoal px-3.5 py-2 text-white">
                    <h3 className="text-xs sm:text-sm font-bold">
                      {inn.battingTeam.name} Innings
                    </h3>
                    <span className="text-xs sm:text-sm font-bold tabular-nums">
                      {inn.runs}-{inn.wickets} ({inn.overs} ov)
                    </span>
                  </div>

                  {/* Batting Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-subtle text-[11px] font-semibold uppercase text-ink-secondary border-b border-line">
                        <tr>
                          <th className="py-2 px-3">Batter</th>
                          <th className="py-2 px-2 text-right">R</th>
                          <th className="py-2 px-2 text-right">B</th>
                          <th className="py-2 px-2 text-right">4s</th>
                          <th className="py-2 px-2 text-right">6s</th>
                          <th className="py-2 px-3 text-right">SR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {inn.batting.map((b) => (
                          <tr key={b.playerId} className="hover:bg-surface-subtle/60">
                            <td className="py-2 px-3">
                              <div className="font-semibold text-blue-700">{b.name}</div>
                              <div className="text-[11px] text-ink-secondary">
                                {b.isOut ? b.dismissalText || "out" : "not out"}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right font-bold tabular-nums text-ink-primary">
                              {b.runs}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-ink-secondary">
                              {b.balls}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-ink-secondary">
                              {b.fours}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-ink-secondary">
                              {b.sixes}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-ink-secondary">
                              {b.strikeRate ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded text-ink-secondary">
                    Extras: <span className="font-bold text-ink-primary">{inn.extras.total}</span>{" "}
                    (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb{" "}
                    {inn.extras.legByes}, pen {inn.extras.penalties})
                  </div>

                  {/* Bowling Table */}
                  {inn.bowling.length > 0 && (
                    <div className="overflow-x-auto pt-1">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface-subtle text-[11px] font-semibold uppercase text-ink-secondary border-b border-line">
                          <tr>
                            <th className="py-2 px-3">Bowler</th>
                            <th className="py-2 px-2 text-right">O</th>
                            <th className="py-2 px-2 text-right">M</th>
                            <th className="py-2 px-2 text-right">R</th>
                            <th className="py-2 px-2 text-right">W</th>
                            <th className="py-2 px-3 text-right">Econ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {inn.bowling.map((bw) => (
                            <tr key={bw.playerId} className="hover:bg-surface-subtle/60">
                              <td className="py-2 px-3 font-semibold text-blue-700">{bw.name}</td>
                              <td className="py-2 px-2 text-right tabular-nums text-ink-secondary">
                                {bw.overs}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums text-ink-secondary">
                                {bw.maidens}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums text-ink-secondary">
                                {bw.runs}
                              </td>
                              <td className="py-2 px-2 text-right font-bold tabular-nums text-brand-dark">
                                {bw.wickets}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-ink-secondary">
                                {bw.economy ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "info" && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-ink-primary border-b border-line pb-2">
              Match Information
            </h2>
            <dl className="divide-y divide-line text-xs">
              {[
                { label: "Match", value: match.title },
                { label: "Series", value: match.seriesName || "Unavailable" },
                { label: "Format", value: match.format },
                { label: "Status", value: formatMatchStatusLabel(match.status) },
                { label: "Venue", value: match.venue || "Unavailable" },
                { label: "Toss", value: match.tossText || "Unavailable" },
                {
                  label: "Start Time",
                  value: match.startTime ? formatMatchStart(match.startTime) : "Unavailable",
                },
                { label: "Result", value: match.resultText || "Pending / In Progress" },
                { label: "Data Provider", value: match.sourceProvider },
                { label: "Data Mode", value: match.matchMode },
                { label: "Data Freshness", value: match.dataFreshness },
                {
                  label: "Last Provider Sync",
                  value: match.lastSuccessfulSyncAt
                    ? new Date(match.lastSuccessfulSyncAt).toLocaleString()
                    : "Unavailable",
                },
              ].map((row) => (
                <div key={row.label} className="grid grid-cols-3 gap-3 py-2.5">
                  <dt className="font-semibold text-ink-secondary">{row.label}</dt>
                  <dd className="col-span-2 text-ink-primary">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {tab === "predictions" && (
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-bold text-ink-primary">
                Over Runs Prediction (Points Only)
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                No real money or wagering. Exact bucket = 10 pts · Adjacent bucket = 3 pts. Locks before the over starts.
              </p>
            </div>

            {!user ? (
              <div className="rounded-lg border border-line bg-surface-subtle p-6 text-center">
                <p className="text-sm text-ink-primary mb-3">
                  Login to submit over predictions and compete on the leaderboard.
                </p>
                <Link
                  href="/auth"
                  className="inline-block rounded-md bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
                >
                  Login
                </Link>
              </div>
            ) : (
              <form
                onSubmit={submitPrediction}
                className="rounded-lg border border-line bg-surface-subtle p-4 space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pred-inn"
                      className="block text-[11px] font-semibold text-ink-secondary mb-1"
                    >
                      Innings
                    </label>
                    <input
                      id="pred-inn"
                      type="number"
                      min={1}
                      max={4}
                      value={predInnings}
                      onChange={(e) => setPredInnings(Number(e.target.value))}
                      className="w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink-primary focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pred-over"
                      className="block text-[11px] font-semibold text-ink-secondary mb-1"
                    >
                      Over Number (1-indexed)
                    </label>
                    <input
                      id="pred-over"
                      type="number"
                      min={1}
                      max={match.maxOversPerInnings ?? 200}
                      value={predOver}
                      onChange={(e) => setPredOver(Number(e.target.value))}
                      className="w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink-primary focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-ink-secondary mb-2">
                    Select runs bucket for Over {predOver} (currently at {currentInn?.overs ?? "0.0"} ov)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(["0-5", "6-10", "11+"] as PredictionBucketApi[]).map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setPredBucket(b)}
                        className={cn(
                          "rounded-md border py-3 text-sm font-bold transition",
                          predBucket === b
                            ? "border-brand bg-brand-light text-brand-darker"
                            : "border-line bg-white text-ink-primary hover:border-line-strong",
                        )}
                      >
                        {b} runs
                      </button>
                    ))}
                  </div>
                </div>

                {predFeedback && (
                  <div
                    className={cn(
                      "rounded-md p-3 text-xs border",
                      predFeedback.type === "ok"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-red-50 border-red-200 text-red-700",
                    )}
                  >
                    {predFeedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={predSubmitting}
                  className="w-full rounded-md bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {predSubmitting ? "Submitting..." : "Lock In Prediction"}
                </button>
              </form>
            )}

            {user && (myPredsQuery.data?.predictions.length ?? 0) > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                  Your Predictions
                </h3>
                {myPredsQuery.data?.predictions.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-md border border-line bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-ink-primary">
                        Inn {p.innings}, Over {p.over}
                      </span>{" "}
                      — Predicted <span className="font-bold text-brand-dark">{p.bucket}</span>
                      {p.actualRuns !== null && (
                        <span className="text-ink-secondary">
                          {" "}
                          (Actual: {p.actualRuns} runs / {p.actualBucket})
                        </span>
                      )}
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-bold text-[11px]",
                        p.points === 10
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : p.points === 3
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : p.points === 0
                              ? "bg-surface-hover text-ink-secondary"
                              : "bg-surface-subtle text-ink-secondary border border-line",
                      )}
                    >
                      {p.points !== null ? `${p.points} pts` : "Pending"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "leaderboard" && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-ink-primary border-b border-line pb-2">
              Match Prediction Leaderboard
            </h2>
            {leaderboardQuery.isLoading ? (
              <div className="h-32 animate-pulse rounded bg-surface-hover" />
            ) : (leaderboardQuery.data?.leaderboard.length ?? 0) === 0 ? (
              <p className="py-10 text-center text-sm text-ink-secondary">
                No predictions submitted for this match yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-subtle text-[11px] font-semibold uppercase text-ink-secondary border-b border-line">
                    <tr>
                      <th className="py-2 px-3">Rank</th>
                      <th className="py-2 px-2">Fan</th>
                      <th className="py-2 px-2 text-right">Points</th>
                      <th className="py-2 px-2 text-right">Exact</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {leaderboardQuery.data?.leaderboard.map((row) => (
                      <tr key={row.userId} className="hover:bg-surface-subtle/60">
                        <td className="py-2.5 px-3 font-bold text-ink-secondary">#{row.rank}</td>
                        <td className="py-2.5 px-2 font-semibold text-ink-primary">{row.name}</td>
                        <td className="py-2.5 px-2 text-right font-bold text-brand-dark">
                          {row.totalPoints}
                        </td>
                        <td className="py-2.5 px-2 text-right text-ink-secondary">
                          {row.exactPredictions}
                        </td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">
                          {row.totalPredictions}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "chat" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-sm font-bold text-ink-primary">Live Fan Chat</h2>
              <span className="text-[11px] text-ink-muted">
                Rate limit: 5 msgs / 10s · Moderated
              </span>
            </div>

            <div className="h-80 overflow-y-auto rounded-md border border-line bg-surface-subtle p-3 space-y-2">
              {liveChat.length === 0 ? (
                <p className="py-16 text-center text-xs text-ink-muted">
                  No messages yet. Start the conversation!
                </p>
              ) : (
                liveChat.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-md border border-line bg-white px-3 py-2 text-xs shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="font-bold text-brand-dark">{m.userName}</span>
                      <span className="text-[10px] text-ink-muted">
                        {formatRelativeTimestamp(m.createdAt)}
                      </span>
                    </div>
                    <p className="text-ink-primary break-words">{m.text}</p>
                  </div>
                ))
              )}
            </div>

            {chatError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {chatError}
              </div>
            )}

            {user ? (
              <form onSubmit={submitChat} className="flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={500}
                  placeholder="Share your thoughts on the match..."
                  aria-label="Chat message"
                  className="flex-1 rounded-md border border-line bg-white px-3.5 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={chatSending || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              </form>
            ) : (
              <div className="text-center text-xs text-ink-secondary">
                <Link href="/auth" className="text-brand font-bold hover:underline">
                  Login
                </Link>{" "}
                to join the live fan chat.
              </div>
            )}
          </div>
        )}

        {tab === "ask" && (
          <div className="space-y-4">
            <div className="border-b border-line pb-2">
              <h2 className="text-sm font-bold text-ink-primary flex items-center gap-2">
                <Bot className="h-4 w-4 text-brand" />
                Ask the Match (Strictly Verified Data)
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Answers are computed strictly from stored, validated match data. If a fact cannot be verified, Krikbuzz Live explicitly tells you.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={askLoading}
                  onClick={() => void submitAsk(q)}
                  className="rounded-full border border-line bg-surface-subtle px-3 py-1 text-[11px] font-medium text-ink-primary hover:border-brand-border hover:bg-brand-light hover:text-brand-darker transition"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitAsk(askInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder="Ask about score, batters, overs, last wicket..."
                aria-label="Ask the Match question"
                className="flex-1 rounded-md border border-line bg-white px-3.5 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
              <button
                type="submit"
                disabled={askLoading || !askInput.trim()}
                className="rounded-md bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {askLoading ? "Checking..." : "Ask"}
              </button>
            </form>

            <div className="space-y-3">
              {askHistory.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-md border border-line bg-surface-subtle p-4 space-y-2"
                >
                  <div className="text-xs font-semibold text-ink-secondary">
                    Q: {item.question}
                  </div>
                  <div className="text-sm text-ink-primary font-medium">
                    {item.response.answer}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-ink-muted">
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-bold uppercase border",
                        item.response.verified
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                          : "bg-amber-50 border-amber-200 text-amber-800",
                      )}
                    >
                      {item.response.verified ? "Verified Data" : "Unverified / Unavailable"}
                    </span>
                    <span>Freshness: {item.response.dataFreshness}</span>
                    {item.response.sourceUpdatedAt && (
                      <span>Source: {new Date(item.response.sourceUpdatedAt).toLocaleString()}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
