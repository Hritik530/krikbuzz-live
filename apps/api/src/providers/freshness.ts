import type { DataFreshness } from "@krikbuzz/shared-types";
import { env } from "../config/env.js";

export function computeDataFreshness(params: {
  providerConfigured: boolean;
  sourceUpdatedAt: Date | null;
  lastSuccessfulSyncAt: Date | null;
  lastSyncError: string | null;
  isLiveMatch: boolean;
  now?: Date;
}): DataFreshness {
  const {
    providerConfigured,
    sourceUpdatedAt,
    lastSuccessfulSyncAt,
    lastSyncError,
    isLiveMatch,
    now = new Date(),
  } = params;

  if (!lastSuccessfulSyncAt && !sourceUpdatedAt) {
    return providerConfigured ? "UNAVAILABLE" : "UNAVAILABLE";
  }

  // Completed/upcoming matches synced successfully are FRESH unless sync failed recently
  const reference = lastSuccessfulSyncAt ?? sourceUpdatedAt;
  if (!reference) return "UNAVAILABLE";

  const ageSeconds = Math.max(0, Math.floor((now.getTime() - reference.getTime()) / 1000));

  if (!isLiveMatch) {
    if (lastSyncError && ageSeconds > env.DATA_STALE_THRESHOLD_SECONDS * 2) {
      return "STALE";
    }
    return "FRESH";
  }

  if (lastSyncError && ageSeconds > env.DATA_DELAYED_THRESHOLD_SECONDS) {
    return "STALE";
  }
  if (ageSeconds > env.DATA_STALE_THRESHOLD_SECONDS) {
    return "STALE";
  }
  if (ageSeconds > env.DATA_DELAYED_THRESHOLD_SECONDS) {
    return "DELAYED";
  }

  // Also check upstream provider timestamp lag if available
  if (sourceUpdatedAt) {
    const providerLagSeconds = Math.max(
      0,
      Math.floor((now.getTime() - sourceUpdatedAt.getTime()) / 1000),
    );
    if (providerLagSeconds > env.DATA_STALE_THRESHOLD_SECONDS * 2) {
      return "STALE";
    }
    if (providerLagSeconds > env.DATA_DELAYED_THRESHOLD_SECONDS * 2) {
      return "DELAYED";
    }
  }

  return "FRESH";
}
