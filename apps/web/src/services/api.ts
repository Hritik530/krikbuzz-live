import type {
  ApiErrorResponse,
  AskMatchResponseDTO,
  AuthResponse,
  BallsResponseDTO,
  ChatHistoryResponseDTO,
  ChatMessageDTO,
  LeaderboardResponseDTO,
  LoginRequest,
  MatchDetailDTO,
  MatchesListResponse,
  MatchFormat,
  MatchMode,
  MatchStatus,
  NewsCategory,
  NewsListResponseDTO,
  PredictionBucketApi,
  PredictionDTO,
  ReplayControlRequest,
  ReplayControlResponseDTO,
  ScorecardResponseDTO,
  SignupRequest,
  SummarizeNewsResponseDTO,
} from "@krikbuzz/shared-types";
import { useAuthStore } from "@/store/authStore";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") || "http://localhost:4000/api";

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/+$/, "") || "ws://localhost:4000/ws";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = "ApiClientError";
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = useAuthStore.getState().token;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    let code = "REQUEST_FAILED";
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as ApiErrorResponse;
      if (errBody?.error) {
        code = errBody.error.code;
        message = errBody.error.message;
      }
    } catch {
      // keep fallback
    }
    throw new ApiClientError(res.status, code, message);
  }

  return (await res.json()) as T;
}

export const api = {
  signup: (body: SignupRequest) =>
    apiFetch<AuthResponse>("/auth/signup", { method: "POST", body: JSON.stringify(body) }),
  login: (body: LoginRequest) =>
    apiFetch<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(body) }),

  listMatches: (filters: { status?: MatchStatus; mode?: MatchMode; format?: MatchFormat }) => {
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.mode) params.set("mode", filters.mode);
    if (filters.format) params.set("format", filters.format);
    const qs = params.toString();
    return apiFetch<MatchesListResponse>(`/matches${qs ? `?${qs}` : ""}`);
  },

  getMatch: (id: string) => apiFetch<MatchDetailDTO>(`/matches/${encodeURIComponent(id)}`),

  getScorecard: (id: string) =>
    apiFetch<ScorecardResponseDTO>(`/matches/${encodeURIComponent(id)}/scorecard`),

  getBalls: (id: string, since = 0) =>
    apiFetch<BallsResponseDTO>(`/matches/${encodeURIComponent(id)}/balls?since=${since}`),

  getMyPredictions: (id: string) =>
    apiFetch<{ predictions: PredictionDTO[] }>(`/matches/${encodeURIComponent(id)}/predictions/me`),

  submitPrediction: (id: string, body: { innings: number; over: number; bucket: PredictionBucketApi }) =>
    apiFetch<PredictionDTO>(`/matches/${encodeURIComponent(id)}/predictions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getLeaderboard: (id: string) =>
    apiFetch<LeaderboardResponseDTO>(`/matches/${encodeURIComponent(id)}/leaderboard`),

  getChatHistory: (id: string, cursor?: string) =>
    apiFetch<ChatHistoryResponseDTO>(
      `/matches/${encodeURIComponent(id)}/chat${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),

  sendChatMessage: (id: string, text: string) =>
    apiFetch<ChatMessageDTO>(`/matches/${encodeURIComponent(id)}/chat`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  askMatch: (id: string, question: string) =>
    apiFetch<AskMatchResponseDTO>(`/matches/${encodeURIComponent(id)}/ask`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),

  controlReplay: (id: string, body: ReplayControlRequest) =>
    apiFetch<ReplayControlResponseDTO>(`/matches/${encodeURIComponent(id)}/simulate`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  listNews: (filters: {
    category?: NewsCategory;
    page?: number;
    pageSize?: number;
    q?: string;
    refresh?: boolean;
  }) => {
    const params = new URLSearchParams();
    if (filters.category) params.set("category", filters.category);
    if (filters.page) params.set("page", String(filters.page));
    if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
    if (filters.q) params.set("q", filters.q);
    if (filters.refresh) params.set("refresh", "true");
    const qs = params.toString();
    return apiFetch<NewsListResponseDTO>(`/news${qs ? `?${qs}` : ""}`);
  },

  summarizeNewsArticle: (articleId: string) =>
    apiFetch<SummarizeNewsResponseDTO>("/news/summarize", {
      method: "POST",
      body: JSON.stringify({ articleId }),
    }),
};
