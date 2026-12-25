import { env, isProviderConfigured } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { CricketDataOrgAdapter } from "./cricketDataAdapter.js";
import { SportmonksCricketAdapter } from "./sportmonksAdapter.js";
import type { CricketDataProvider } from "./types.js";
import { UnconfiguredCricketProvider } from "./unconfiguredAdapter.js";

let providerInstance: CricketDataProvider | null = null;

export function getCricketProvider(): CricketDataProvider {
  if (providerInstance) return providerInstance;

  if (!isProviderConfigured()) {
    logger.warn(
      { configuredProvider: env.CRICKET_PROVIDER },
      "Cricket data provider credentials are missing. LIVE cricket data cannot be loaded. No fictional data will be generated.",
    );
    providerInstance = new UnconfiguredCricketProvider();
    return providerInstance;
  }

  switch (env.CRICKET_PROVIDER) {
    case "sportmonks":
      providerInstance = new SportmonksCricketAdapter(
        env.CRICKET_PROVIDER_API_KEY,
        env.CRICKET_PROVIDER_BASE_URL || undefined,
      );
      break;
    case "cricketdata":
      providerInstance = new CricketDataOrgAdapter(
        env.CRICKET_PROVIDER_API_KEY,
        env.CRICKET_PROVIDER_BASE_URL || undefined,
      );
      break;
    default:
      providerInstance = new UnconfiguredCricketProvider();
  }

  logger.info(
    { provider: providerInstance.name, capabilities: providerInstance.capabilities },
    "Cricket data provider initialized",
  );
  return providerInstance;
}

export function setCricketProviderForTest(provider: CricketDataProvider | null): void {
  providerInstance = provider;
}

export * from "./types.js";
export * from "./freshness.js";
