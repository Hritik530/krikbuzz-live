import pino from "pino";
import { env } from "../config/env.js";

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "krikbuzz-api" },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "req.headers.authorization",
      "password",
      "passwordHash",
      "apiKey",
      "api_token",
      "CRICKET_PROVIDER_API_KEY",
      "AI_API_KEY",
    ],
    censor: "[REDACTED]",
  },
});
