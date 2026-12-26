import http from "node:http";
import { createApp } from "./app.js";
import { env, isProviderConfigured } from "./config/env.js";
import { prisma } from "./database/prisma.js";
import { closeRedisConnections } from "./database/redis.js";
import { getCricketProvider } from "./providers/index.js";
import { logger } from "./utils/logger.js";
import { attachWebSocketServer } from "./websocket/wsServer.js";
import { runLiveSyncCycle } from "./modules/matches/ingestionService.js";

async function start(): Promise<void> {
  const app = createApp();
  const server = http.createServer(app);
  attachWebSocketServer(server);

  const provider = getCricketProvider();
  server.listen(env.PORT, "0.0.0.0", () => {
    logger.info(
      {
        port: env.PORT,
        provider: provider.name,
        providerConfigured: isProviderConfigured(),
        env: env.NODE_ENV,
      },
      "Krikbuzz Live API server listening",
    );
  });

  // Start lightweight centralized ingestion polling inside API when running standalone in dev
  let syncTimer: NodeJS.Timeout | null = null;
  if (isProviderConfigured() && process.env.DISABLE_EMBEDDED_INGESTION !== "true") {
    const run = () => {
      runLiveSyncCycle().catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : "unknown" }, "Embedded sync cycle failed");
      });
    };
    run();
    syncTimer = setInterval(run, env.MATCH_SYNC_INTERVAL_SECONDS * 1000);
  }

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down gracefully...");
    if (syncTimer) clearInterval(syncTimer);
    server.close();
    await closeRedisConnections();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

start().catch((err) => {
  logger.fatal({ err }, "Failed to start Krikbuzz Live API");
  process.exit(1);
});
