import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

export interface HttpFetchOptions {
  timeoutMs?: number;
  maxRetries?: number;
  headers?: Record<string, string>;
}

export class ProviderHttpError extends Error {
  public readonly statusCode?: number;
  public readonly retryable: boolean;

  constructor(message: string, statusCode?: number, retryable = true) {
    super(message);
    this.statusCode = statusCode;
    this.retryable = retryable;
    this.name = "ProviderHttpError";
  }
}

interface CircuitState {
  consecutiveFailures: number;
  openedAt: number | null;
}

const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_RESET_MS = 30_000;

export class ResilientProviderClient {
  private readonly circuits = new Map<string, CircuitState>();
  private rateLimitRemaining: number | null = null;
  private rateLimitResetAt: number | null = null;

  constructor(private readonly providerName: string) {}

  public getRateLimitStatus() {
    return {
      remaining: this.rateLimitRemaining,
      resetAt: this.rateLimitResetAt,
    };
  }

  public isCircuitOpen(key = "default"): boolean {
    const state = this.circuits.get(key);
    if (!state || state.openedAt === null) return false;
    if (Date.now() - state.openedAt >= CIRCUIT_RESET_MS) {
      // Half-open: allow next probe request
      return false;
    }
    return true;
  }

  public recordSuccess(key = "default"): void {
    this.circuits.set(key, { consecutiveFailures: 0, openedAt: null });
  }

  public recordFailure(key = "default"): void {
    const current = this.circuits.get(key) ?? { consecutiveFailures: 0, openedAt: null };
    const consecutiveFailures = current.consecutiveFailures + 1;
    const openedAt =
      consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD ? Date.now() : current.openedAt;
    if (openedAt !== null && current.openedAt === null) {
      logger.warn(
        { provider: this.providerName, circuitKey: key, consecutiveFailures },
        "Provider circuit breaker OPENED",
      );
    }
    this.circuits.set(key, { consecutiveFailures, openedAt });
  }

  public async getJson<T>(url: string, options: HttpFetchOptions = {}): Promise<{
    data: T;
    statusCode: number;
    latencyMs: number;
  }> {
    const timeoutMs = options.timeoutMs ?? env.PROVIDER_TIMEOUT_MS;
    const maxRetries = options.maxRetries ?? env.PROVIDER_MAX_RETRIES;

    if (this.isCircuitOpen()) {
      throw new ProviderHttpError(
        `Circuit breaker open for provider "${this.providerName}". Skipping upstream request.`,
        503,
        false,
      );
    }

    if (
      this.rateLimitRemaining !== null &&
      this.rateLimitRemaining <= 0 &&
      this.rateLimitResetAt !== null &&
      Date.now() < this.rateLimitResetAt
    ) {
      throw new ProviderHttpError(
        `Rate limit exhausted for provider "${this.providerName}" until ${new Date(this.rateLimitResetAt).toISOString()}`,
        429,
        false,
      );
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();
      try {
        const res = await fetch(url, {
          method: "GET",
          headers: {
            Accept: "application/json",
            ...options.headers,
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        const latencyMs = Date.now() - startedAt;
        const remainingHeader = res.headers.get("x-ratelimit-remaining");
        if (remainingHeader !== null) {
          const parsed = Number.parseInt(remainingHeader, 10);
          if (Number.isFinite(parsed)) {
            this.rateLimitRemaining = parsed;
            if (parsed === 0) {
              this.rateLimitResetAt = Date.now() + 60_000;
            }
          }
        }

        if (!res.ok) {
          const retryable = res.status >= 500 || res.status === 429;
          throw new ProviderHttpError(
            `Provider HTTP ${res.status} (${res.statusText})`,
            res.status,
            retryable,
          );
        }

        const data = (await res.json()) as T;
        this.recordSuccess();
        return { data, statusCode: res.status, latencyMs };
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        const isAbort = err instanceof Error && err.name === "AbortError";
        const isRetryable =
          isAbort ||
          !(err instanceof ProviderHttpError) ||
          err.retryable;

        if (!isRetryable || attempt === maxRetries) {
          this.recordFailure();
          if (err instanceof ProviderHttpError) throw err;
          throw new ProviderHttpError(
            isAbort
              ? `Provider request timed out after ${timeoutMs}ms`
              : err instanceof Error
                ? err.message
                : "Provider request failed",
            isAbort ? 504 : undefined,
            isRetryable,
          );
        }

        const backoffMs = Math.min(500 * Math.pow(2, attempt) + Math.floor(Math.random() * 200), 8000);
        logger.debug(
          { provider: this.providerName, attempt: attempt + 1, backoffMs },
          "Retrying provider request",
        );
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    throw lastError instanceof Error ? lastError : new ProviderHttpError("Provider request failed");
  }
}
