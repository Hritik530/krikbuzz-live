import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { apiRouter } from "./routes/index.js";
import { Errors } from "./utils/errors.js";
import { logger } from "./utils/logger.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_APP_URL ? [env.WEB_APP_URL, "http://localhost:3000"] : true,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  if (env.NODE_ENV !== "test") {
    app.use(pinoHttp({ logger }));
  }

  app.use("/api", apiRouter);

  app.use((_req, _res, next) => {
    next(Errors.notFound("API endpoint not found"));
  });

  app.use(errorHandler);
  return app;
}
