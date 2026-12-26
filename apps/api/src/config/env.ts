import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";

// Load root .env if present
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  DATABASE_URL: z.string().min(1).default("postgresql://krikbuzz:krikbuzz_dev_password@localhost:5432/krikbuzz_live?schema=public"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),

  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters").default("dev-only-change-this-secret-in-production"),
  JWT_EXPIRES_IN: z.string().default("7d"),

  CRICKET_PROVIDER: z.enum(["sportmonks", "cricketdata", "none"]).default("sportmonks"),
  CRICKET_PROVIDER_API_KEY: z.string().default(""),
  CRICKET_PROVIDER_BASE_URL: z.string().default(""),

  AI_PROVIDER: z.enum(["gemini", "openai", "groq", "none"]).default("none"),
  AI_API_KEY: z.string().default(""),
  AI_MODEL: z.string().default(""),
  AI_BASE_URL: z.string().default(""),

  WEB_APP_URL: z.string().default("http://localhost:3000"),
  API_BASE_URL: z.string().default("http://localhost:4000"),

  MATCH_SYNC_INTERVAL_SECONDS: z.coerce.number().int().min(5).max(3600).default(20),
  DATA_DELAYED_THRESHOLD_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
  DATA_STALE_THRESHOLD_SECONDS: z.coerce.number().int().min(30).max(7200).default(180),
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  PROVIDER_MAX_RETRIES: z.coerce.number().int().min(0).max(6).default(3),
  REPLAY_DELIVERY_INTERVAL_MS: z.coerce.number().int().min(500).max(15000).default(3000),

  // Real Cricket News Provider
  NEWS_PROVIDER: z.enum(["newsapi", "gnews", "rss", "none"]).default("rss"),
  NEWS_API_KEY: z.string().default(""),
  NEWS_RSS_FEEDS: z
    .string()
    .default(
      "BBC Sport Cricket|https://feeds.bbci.co.uk/sport/cricket/rss.xml,ESPNcricinfo|https://www.espncricinfo.com/rss/content/story/feeds/0.xml",
    ),
  NEWS_CACHE_TTL_SECONDS: z.coerce.number().int().min(60).max(7200).default(600),
  NEWS_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(8000),
});

export type AppEnv = z.infer<typeof EnvSchema>;

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env: AppEnv = parsed.data;

if (env.NODE_ENV === "production") {
  if (env.JWT_SECRET.startsWith("dev-only-")) {
    throw new Error("JWT_SECRET must be set to a secure random string in production.");
  }

  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL must be set to a reachable PostgreSQL database in production.");
  }

  let databaseHostname: string;
  try {
    databaseHostname = new URL(env.DATABASE_URL).hostname.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL in production.");
  }

  if (["localhost", "127.0.0.1", "::1", "[::1]"].includes(databaseHostname)) {
    throw new Error("DATABASE_URL cannot point to localhost in production; use the Render database URL.");
  }
}

export function isProviderConfigured(): boolean {
  return env.CRICKET_PROVIDER !== "none" && env.CRICKET_PROVIDER_API_KEY.trim().length > 0;
}

export function isAiConfigured(): boolean {
  return env.AI_PROVIDER !== "none" && env.AI_API_KEY.trim().length > 0;
}
