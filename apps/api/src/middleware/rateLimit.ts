import type { NextFunction, Request, Response } from "express";
import { getRedis } from "../database/redis.js";
import { Errors } from "../utils/errors.js";

interface WindowBucket {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, WindowBucket>();

function checkMemoryRateLimit(key: string, maxRequests: number, windowSeconds: number): boolean {
  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

export async function consumeRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const redis = getRedis();
    if (redis.status === "ready") {
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }
      return count <= maxRequests;
    }
  } catch {
    // Fallback to in-memory window limiter
  }
  return checkMemoryRateLimit(key, maxRequests, windowSeconds);
}

export function createRateLimiter(options: {
  name: string;
  maxRequests: number;
  windowSeconds: number;
  keyFn?: (req: Request) => string;
  message?: string;
}) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const subject = options.keyFn ? options.keyFn(req) : req.ip || "unknown";
    const key = `ratelimit:${options.name}:${subject}`;
    const allowed = await consumeRateLimit(key, options.maxRequests, options.windowSeconds);
    if (!allowed) {
      next(Errors.tooManyRequests(options.message));
      return;
    }
    next();
  };
}

export function resetMemoryRateLimits(): void {
  memoryBuckets.clear();
}
