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
import { cn, formatRelativeTimestamp } from "@/lib/utils";

type TabId = "timeline" | "scorecard" | "predictions" | "leaderboard" | "chat" | "ask";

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
        <div className="h-44 animate-pulse rounded-3xl border border-pitch-800 bg-pitch-900" />
        <div className="h-96 animate-pulse rounded-3xl border border-pitch-800 bg-pitch-900" />
      </div>
    );
  }

  if (matchQuery.isError || !matchQuery.data) {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-8 text-center">
        <p className="font-semibold text-rose-300">Match unavailable or not found</p>
        <Link href="/" className="mt-4 inline-flex items-center gap-1.5 text-sm text-turf-400 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Match Centre
        </Link>
      </div>
    );
  }

  const match = matchQuery.data;
  const currentInn =
    match.innings.find((i) => i.inningsNumber === match.currentInnings) ??
    match.innings[match.innings.length - 1];

  return (
    <div className="space-y-5">
      {/* Top breadcrumb + WebSocket indicator */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Matches
        </Link>

        <div
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
            connectionState === "connected"
              ? "border-turf-500/40 bg-turf-500/10 text-turf-300"
              : connectionState === "reconnecting"
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-slate-700 bg-pitch-900 text-slate-400",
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

      {/* Main Scoreboard Header */}
      <section className="rounded-3xl border border-pitch-800 bg-pitch-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <div className="text-xs font-medium text-turf-400">
              {match.seriesName || "Verified Match"} · {match.format}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-white">{match.title}</h1>
            {match.venue && <p className="text-xs text-slate-400 mt-0.5">{match.venue}</p>}
          </div>
          <FreshnessBadge freshness={match.dataFreshness} mode={match.matchMode} />
        </div>

        {/* Scores */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-3 border-y border-pitch-800">
          {match.innings.length === 0 ? (
            <div className="col-span-2 text-sm text-slate-400">
              Score data is not yet available from the provider.
            </div>
          ) : (
            match.innings.map((inn) => (
              <div
                key={inn.inningsNumber}
                className={cn(
                  "rounded-2xl border p-3.5",
                  inn.inningsNumber === match.currentInnings
                    ? "border-turf-500/40 bg-turf-500/5"
                    : "border-pitch-800 bg-pitch-950/60",
                )}
              >
                <div className="text-xs text-slate-400">
                  Innings {inn.inningsNumber} · {inn.battingTeamName}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-2xl sm:text-3xl font-bold text-white">
                    {inn.runs}/{inn.wickets}
                  </span>
                  <span className="font-mono text-sm text-slate-400">({inn.overs} ov)</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  CRR: <span className="text-slate-200 font-semibold">{inn.runRate ?? "N/A"}</span>
                  {" · "}Extras: <span className="text-slate-200">{inn.extrasTotal}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Chase / Status / Timestamp */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            {match.targetRuns !== null && match.remainingRuns !== null && (
              <div className="text-slate-200 font-medium">
                Target <span className="font-mono font-bold text-white">{match.targetRuns}</span> · Need{" "}
                <span className="font-mono font-bold text-turf-300">{match.remainingRuns}</span> runs
                {match.remainingLegalBalls !== null && ` in ${match.remainingLegalBalls} balls`}
                {match.requiredRunRate !== null && ` (RRR ${match.requiredRunRate})`}
              </div>
            )}
            <div className="text-slate-300">
              {match.resultText || match.statusNote || match.tossText || match.status}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            <span>
              Last updated: {formatRelativeTimestamp(match.sourceUpdatedAt ?? match.lastSuccessfulSyncAt)}
            </span>
          </div>
        </div>

        {!match.scoreReconciled && match.discrepancyNote && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{match.discrepancyNote}</span>
          </div>
        )}

        {/* Active Batters / Bowler */}
        {(match.activeBatters.length > 0 || match.activeBowler) && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {match.activeBatters.length > 0 && (
              <div className="rounded-xl border border-pitch-800 bg-pitch-950/60 p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                  Batting
                </div>
                {match.activeBatters.map((b) => (
                  <div key={b.playerId} className="flex items-center justify-between py-0.5">
                    <span className="font-medium text-white">{b.name}</span>
                    <span className="font-mono text-slate-300">
                      <span className="font-bold text-white">{b.runs}</span> ({b.balls}) · SR{" "}
                      {b.strikeRate ?? "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {match.activeBowler && (
              <div className="rounded-xl border border-pitch-800 bg-pitch-950/60 p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                  Bowling
                </div>
                <div className="flex items-center justify-between py-0.5">
                  <span className="font-medium text-white">{match.activeBowler.name}</span>
                  <span className="font-mono text-slate-300">
                    {match.activeBowler.wickets}/{match.activeBowler.runs} ({match.activeBowler.overs}) · Econ{" "}
                    {match.activeBowler.economy ?? "—"}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Admin-only Replay Controls (strictly shown only on REPLAY matches for ADMIN users) */}
        {user?.role === "ADMIN" && match.matchMode === "REPLAY" && (
          <div className="mt-4 rounded-2xl border border-purple-500/40 bg-purple-500/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-purple-200">
                Admin Replay Controls (Historical Verified Data Only)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => void runReplayAction("start")}
                  className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-purple-500"
                >
                  <Play className="h-3 w-3" /> Start
                </button>
                <button
                  type="button"
                  onClick={() => void runReplayAction("step")}
                  className="inline-flex items-center gap-1 rounded-lg bg-pitch-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-pitch-700"
                >
                  <StepForward className="h-3 w-3" /> Step Ball
                </button>
                <button
                  type="button"
                  onClick={() => void runReplayAction("pause")}
                  className="inline-flex items-center gap-1 rounded-lg bg-pitch-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-pitch-700"
                >
                  <Pause className="h-3 w-3" /> Pause
                </button>
                <button
                  type="button"
                  onClick={() => void runReplayAction("reset")}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-900/60 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-800/70"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
            </div>
            {replayMsg && <p className="mt-1.5 text-[11px] text-purple-200/80">{replayMsg}</p>}
          </div>
        )}
      </section>

      {/* Navigation Tabs */}
      <div
        className="flex gap-1.5 overflow-x-auto pb-1 border-b border-pitch-800"
        role="tablist"
        aria-label="Match sections"
      >
        {[
          { id: "timeline" as TabId, label: "Ball-by-Ball", icon: Clock },
          { id: "scorecard" as TabId, label: "Scorecard", icon: Target },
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
              "inline-flex items-center gap-1.5 whitespace-nowrap rounded-t-xl px-4 py-2.5 text-xs font-semibold transition border-b-2",
              tab === id
                ? "border-turf-400 bg-pitch-900 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <section className="rounded-3xl border border-pitch-800 bg-pitch-900 p-5">
        {tab === "timeline" && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-white">Ball-by-Ball Timeline</h2>
            {liveBalls.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">
                No validated ball-by-ball deliveries available for this match yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {[...liveBalls].reverse().map((ball) => (
                  <div
                    key={ball.seq}
                    className="flex gap-3 rounded-2xl border border-pitch-800 bg-pitch-950/70 p-3.5"
                  >
                    <div
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold",
                        ball.wicket
                          ? "bg-rose-500/20 border border-rose-500/40 text-rose-300"
                          : ball.runs === 6
                            ? "bg-purple-500/20 border border-purple-500/40 text-purple-300"
                            : ball.runs === 4
                              ? "bg-turf-500/20 border border-turf-500/40 text-turf-300"
                              : "bg-pitch-800 border border-pitch-700 text-slate-200",
                      )}
                    >
                      {ball.wicket ? "W" : ball.totalRuns}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-white">
                          {ball.overNumber}.{ball.ballNumber}
                        </span>
                        <span className="text-slate-300">
                          {ball.bowlerName ?? "Bowler"} to {ball.batterName ?? "Batter"}
                        </span>
                        {ball.extraType && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            {ball.extraType}
                          </span>
                        )}
                        {ball.isCorrected && (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                            Corrected (r{ball.revision})
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">
                        {ball.wicket
                          ? `WICKET — ${ball.dismissalType ?? "Out"}${ball.dismissedBatterName ? ` (${ball.dismissedBatterName})` : ""}`
                          : `${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}${!ball.isLegalDelivery ? " (illegal delivery)" : ""}`}
                      </div>
                      {ball.commentary && (
                        <div className="mt-2 rounded-lg border border-pitch-800 bg-pitch-900/90 px-2.5 py-1.5 text-xs text-slate-300">
                          <span className="mr-1.5 rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-sky-300">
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
              <div className="h-40 animate-pulse rounded-xl bg-pitch-800/50" />
            ) : !scorecardQuery.data || scorecardQuery.data.innings.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Scorecard data is not yet available from the provider.
              </p>
            ) : (
              scorecardQuery.data.innings.map((inn) => (
                <div key={inn.inningsNumber} className="space-y-4">
                  <div className="flex items-baseline justify-between border-b border-pitch-800 pb-2">
                    <h3 className="text-sm font-bold text-white">
                      Innings {inn.inningsNumber}: {inn.battingTeam.name}
                    </h3>
                    <span className="font-mono text-sm font-bold text-turf-400">
                      {inn.runs}/{inn.wickets} ({inn.overs} ov)
                    </span>
                  </div>

                  {/* Batting Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[11px] uppercase text-slate-400 border-b border-pitch-800">
                        <tr>
                          <th className="py-2 pr-3">Batter</th>
                          <th className="py-2 px-2 text-right">R</th>
                          <th className="py-2 px-2 text-right">B</th>
                          <th className="py-2 px-2 text-right">4s</th>
                          <th className="py-2 px-2 text-right">6s</th>
                          <th className="py-2 pl-2 text-right">SR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-pitch-800/60">
                        {inn.batting.map((b) => (
                          <tr key={b.playerId}>
                            <td className="py-2 pr-3">
                              <div className="font-medium text-white">{b.name}</div>
                              <div className="text-[11px] text-slate-400">
                                {b.isOut ? b.dismissalText || "out" : "not out"}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-bold text-white">{b.runs}</td>
                            <td className="py-2 px-2 text-right font-mono text-slate-300">{b.balls}</td>
                            <td className="py-2 px-2 text-right font-mono text-slate-300">{b.fours}</td>
                            <td className="py-2 px-2 text-right font-mono text-slate-300">{b.sixes}</td>
                            <td className="py-2 pl-2 text-right font-mono text-slate-300">
                              {b.strikeRate ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="text-[11px] text-slate-400">
                    Extras: <span className="text-slate-200 font-semibold">{inn.extras.total}</span> (wd{" "}
                    {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb{" "}
                    {inn.extras.legByes}, pen {inn.extras.penalties})
                  </div>

                  {/* Bowling Table */}
                  {inn.bowling.length > 0 && (
                    <div className="overflow-x-auto pt-2">
                      <table className="w-full text-left text-xs">
                        <thead className="text-[11px] uppercase text-slate-400 border-b border-pitch-800">
                          <tr>
                            <th className="py-2 pr-3">Bowler</th>
                            <th className="py-2 px-2 text-right">O</th>
                            <th className="py-2 px-2 text-right">M</th>
                            <th className="py-2 px-2 text-right">R</th>
                            <th className="py-2 px-2 text-right">W</th>
                            <th className="py-2 pl-2 text-right">Econ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-pitch-800/60">
                          {inn.bowling.map((bw) => (
                            <tr key={bw.playerId}>
                              <td className="py-2 pr-3 font-medium text-white">{bw.name}</td>
                              <td className="py-2 px-2 text-right font-mono text-slate-300">{bw.overs}</td>
                              <td className="py-2 px-2 text-right font-mono text-slate-300">{bw.maidens}</td>
                              <td className="py-2 px-2 text-right font-mono text-slate-300">{bw.runs}</td>
                              <td className="py-2 px-2 text-right font-mono font-bold text-turf-400">
                                {bw.wickets}
                              </td>
                              <td className="py-2 pl-2 text-right font-mono text-slate-300">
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

        {tab === "predictions" && (
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-bold text-white">Over Runs Prediction (Points Only)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                No real money or wagering. Exact bucket = 10 pts · Adjacent bucket = 3 pts. Locks before the over starts.
              </p>
            </div>

            {!user ? (
              <div className="rounded-2xl border border-pitch-800 bg-pitch-950/60 p-6 text-center">
                <p className="text-sm text-slate-300 mb-3">Sign in to submit over predictions.</p>
                <Link
                  href="/auth"
                  className="rounded-lg bg-turf-600 px-4 py-2 text-xs font-semibold text-white hover:bg-turf-500"
                >
                  Sign In
                </Link>
              </div>
            ) : (
              <form onSubmit={submitPrediction} className="rounded-2xl border border-pitch-800 bg-pitch-950/60 p-4 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pred-inn" className="block text-[11px] font-medium text-slate-400 mb-1">
                      Innings
                    </label>
                    <input
                      id="pred-inn"
                      type="number"
                      min={1}
                      max={4}
                      value={predInnings}
                      onChange={(e) => setPredInnings(Number(e.target.value))}
                      className="w-full rounded-xl border border-pitch-700 bg-pitch-900 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="pred-over" className="block text-[11px] font-medium text-slate-400 mb-1">
                      Over Number (1-indexed)
                    </label>
                    <input
                      id="pred-over"
                      type="number"
                      min={1}
                      max={match.maxOversPerInnings ?? 200}
                      value={predOver}
                      onChange={(e) => setPredOver(Number(e.target.value))}
                      className="w-full rounded-xl border border-pitch-700 bg-pitch-900 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-slate-400 mb-2">
                    Select runs bucket for Over {predOver} (currently at {currentInn?.overs ?? "0.0"} ov)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(["0-5", "6-10", "11+"] as PredictionBucketApi[]).map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setPredBucket(b)}
                        className={cn(
                          "rounded-xl border py-3 text-sm font-bold transition",
                          predBucket === b
                            ? "border-turf-400 bg-turf-500/20 text-turf-300"
                            : "border-pitch-700 bg-pitch-900 text-slate-300 hover:border-slate-500",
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
                      "rounded-xl p-3 text-xs",
                      predFeedback.type === "ok"
                        ? "bg-turf-500/15 border border-turf-500/40 text-turf-300"
                        : "bg-rose-500/15 border border-rose-500/40 text-rose-300",
                    )}
                  >
                    {predFeedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={predSubmitting}
                  className="w-full rounded-xl bg-turf-600 py-2.5 text-sm font-semibold text-white hover:bg-turf-500 disabled:opacity-50"
                >
                  {predSubmitting ? "Submitting..." : "Lock In Prediction"}
                </button>
              </form>
            )}

            {user && (myPredsQuery.data?.predictions.length ?? 0) > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Your Predictions
                </h3>
                {myPredsQuery.data?.predictions.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-pitch-800 bg-pitch-950/60 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-white">
                        Inn {p.innings}, Over {p.over}
                      </span>{" "}
                      — Predicted <span className="font-mono text-turf-300">{p.bucket}</span>
                      {p.actualRuns !== null && (
                        <span className="text-slate-400"> (Actual: {p.actualRuns} runs / {p.actualBucket})</span>
                      )}
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-mono font-bold",
                        p.points === 10
                          ? "bg-turf-500/20 text-turf-300"
                          : p.points === 3
                            ? "bg-amber-500/20 text-amber-300"
                            : p.points === 0
                              ? "bg-slate-800 text-slate-400"
                              : "bg-pitch-800 text-slate-300",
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
            <h2 className="text-sm font-bold text-white">Match Prediction Leaderboard</h2>
            {leaderboardQuery.isLoading ? (
              <div className="h-32 animate-pulse rounded-xl bg-pitch-800/50" />
            ) : (leaderboardQuery.data?.leaderboard.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                No predictions submitted for this match yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[11px] uppercase text-slate-400 border-b border-pitch-800">
                    <tr>
                      <th className="py-2 pr-3">Rank</th>
                      <th className="py-2 px-2">Fan</th>
                      <th className="py-2 px-2 text-right">Points</th>
                      <th className="py-2 px-2 text-right">Exact</th>
                      <th className="py-2 pl-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pitch-800/60">
                    {leaderboardQuery.data?.leaderboard.map((row) => (
                      <tr key={row.userId}>
                        <td className="py-2.5 pr-3 font-mono font-bold text-slate-300">#{row.rank}</td>
                        <td className="py-2.5 px-2 font-medium text-white">{row.name}</td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-turf-400">
                          {row.totalPoints}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                          {row.exactPredictions}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-slate-400">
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
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Live Fan Chat</h2>
              <span className="text-[11px] text-slate-400">Rate limit: 5 msgs / 10s · Moderated</span>
            </div>

            <div className="h-80 overflow-y-auto rounded-2xl border border-pitch-800 bg-pitch-950/70 p-3 space-y-2">
              {liveChat.length === 0 ? (
                <p className="py-16 text-center text-xs text-slate-500">
                  No messages yet. Start the conversation!
                </p>
              ) : (
                liveChat.map((m) => (
                  <div key={m.id} className="rounded-xl bg-pitch-900/90 px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="font-semibold text-turf-300">{m.userName}</span>
                      <span className="text-[10px] text-slate-500">
                        {formatRelativeTimestamp(m.createdAt)}
                      </span>
                    </div>
                    <p className="text-slate-200 break-words">{m.text}</p>
                  </div>
                ))
              )}
            </div>

            {chatError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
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
                  className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-turf-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={chatSending || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-turf-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-turf-500 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              </form>
            ) : (
              <div className="text-center text-xs text-slate-400">
                <Link href="/auth" className="text-turf-400 font-semibold hover:underline">
                  Sign in
                </Link>{" "}
                to join the live fan chat.
              </div>
            )}
          </div>
        )}

        {tab === "ask" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Bot className="h-4 w-4 text-turf-400" />
                Ask the Match (Strictly Verified Data)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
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
                  className="rounded-full border border-pitch-700 bg-pitch-950 px-3 py-1 text-[11px] font-medium text-slate-300 hover:border-turf-500/60 hover:text-white transition"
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
                className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-turf-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={askLoading || !askInput.trim()}
                className="rounded-xl bg-turf-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-turf-500 disabled:opacity-50"
              >
                {askLoading ? "Checking..." : "Ask"}
              </button>
            </form>

            <div className="space-y-3">
              {askHistory.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-pitch-800 bg-pitch-950/70 p-4 space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-300">Q: {item.question}</div>
                  <div className="text-sm text-white">{item.response.answer}</div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-semibold uppercase",
                        item.response.verified
                          ? "bg-turf-500/15 text-turf-300"
                          : "bg-amber-500/15 text-amber-300",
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
