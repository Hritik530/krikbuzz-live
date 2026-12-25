import { env, isProviderConfigured } from "../config/env.js";
import { prisma } from "../database/prisma.js";
import { closeRedisConnections } from "../database/redis.js";
import { runLiveSyncCycle } from "../modules/matches/ingestionService.js";
import { logger } from "../utils/logger.js";

async function runIngestionWorker(): Promise<void> {
  if (!isProviderConfigured()) {
    logger.warn(
      "CRICKET_PROVIDER_API_KEY is not set. Ingestion worker is standing by — NO fictional matches will be created.",
    );
  } else {
    logger.info(
      { provider: env.CRICKET_PROVIDER, intervalSeconds: env.MATCH_SYNC_INTERVAL_SECONDS },
      "Starting dedicated cricket ingestion worker",
    );
  }

  const tick = async () => {
    const result = await runLiveSyncCycle();
    logger.info(result, "Ingestion cycle finished");
  };

  await tick();
  const interval = setInterval(() => {
    tick().catch((err) => logger.error({ err }, "Ingestion tick failed"));
  }, env.MATCH_SYNC_INTERVAL_SECONDS * 1000);

  const shutdown = async () => {
    clearInterval(interval);
    await closeRedisConnections();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

runIngestionWorker().catch((err) => {
  logger.fatal({ err }, "Ingestion worker fatal error");
  process.exit(1);
});
