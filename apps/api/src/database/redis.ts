import { Redis } from "ioredis";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

let mainClient: Redis | null = null;
let pubClient: Redis | null = null;
let subClient: Redis | null = null;

function createRedisClient(role: string): Redis {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: true,
    retryStrategy: (times: number) => Math.min(times * 250, 5000),
  });

  client.on("error", (err: Error) => {
    logger.warn({ err: err.message, role }, "Redis connection error");
  });

  client.on("connect", () => {
    logger.info({ role }, "Redis connected");
  });

  return client;
}

export function getRedis(): Redis {
  if (!mainClient) {
    mainClient = createRedisClient("main");
  }
  return mainClient;
}

export function getRedisPublisher(): Redis {
  if (!pubClient) {
    pubClient = createRedisClient("pub");
  }
  return pubClient;
}

export function getRedisSubscriber(): Redis {
  if (!subClient) {
    subClient = createRedisClient("sub");
  }
  return subClient;
}

export async function closeRedisConnections(): Promise<void> {
  const clients = [mainClient, pubClient, subClient].filter(Boolean) as Redis[];
  await Promise.allSettled(clients.map((c) => c.quit()));
  mainClient = null;
  pubClient = null;
  subClient = null;
}

export async function safeCacheGet(key: string): Promise<string | null> {
  try {
    const client = getRedis();
    if (client.status !== "ready") {
      await client.connect().catch(() => undefined);
    }
    if (client.status !== "ready") return null;
    return await client.get(key);
  } catch {
    return null;
  }
}

export async function safeCacheSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  try {
    const client = getRedis();
    if (client.status !== "ready") {
      await client.connect().catch(() => undefined);
    }
    if (client.status !== "ready") return;
    await client.set(key, value, "EX", ttlSeconds);
  } catch {
    // Cache failures must never break verified DB reads
  }
}

export async function safeCacheDel(key: string): Promise<void> {
  try {
    const client = getRedis();
    if (client.status !== "ready") return;
    await client.del(key);
  } catch {
    // Ignore cache invalidation error
  }
}

export async function tryAcquireLock(key: string, ttlSeconds: number): Promise<boolean> {
  try {
    const client = getRedis();
    if (client.status !== "ready") {
      await client.connect().catch(() => undefined);
    }
    if (client.status !== "ready") return true; // Single-node fallback when Redis unavailable
    const result = await client.set(key, "1", "EX", ttlSeconds, "NX");
    return result === "OK";
  } catch {
    return true;
  }
}

export async function releaseLock(key: string): Promise<void> {
  try {
    const client = getRedis();
    if (client.status !== "ready") return;
    await client.del(key);
  } catch {
    // Ignore
  }
}
