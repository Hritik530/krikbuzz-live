import { EventEmitter } from "node:events";
import type { WsServerEvent } from "@krikbuzz/shared-types";
import { getRedisPublisher, getRedisSubscriber } from "../database/redis.js";
import { logger } from "../utils/logger.js";

const MATCH_CHANNEL_PREFIX = "krikbuzz:match:";

class MatchEventBus {
  private readonly localEmitter = new EventEmitter();
  private subscriberInitialized = false;
  private readonly subscribedChannels = new Set<string>();

  constructor() {
    this.localEmitter.setMaxListeners(1000);
  }

  private async ensureSubscriber(): Promise<void> {
    if (this.subscriberInitialized) return;
    this.subscriberInitialized = true;
    try {
      const sub = getRedisSubscriber();
      sub.on("message", (channel: string, message: string) => {
        if (!channel.startsWith(MATCH_CHANNEL_PREFIX)) return;
        const matchId = channel.slice(MATCH_CHANNEL_PREFIX.length);
        try {
          const event = JSON.parse(message) as WsServerEvent;
          this.localEmitter.emit(matchId, event);
        } catch (err) {
          logger.warn({ err, channel }, "Failed to parse Redis pub/sub event");
        }
      });
      await sub.connect().catch(() => undefined);
    } catch {
      this.subscriberInitialized = false;
    }
  }

  public async publish(matchId: string, event: WsServerEvent): Promise<void> {
    const channel = `${MATCH_CHANNEL_PREFIX}${matchId}`;
    const payload = JSON.stringify(event);
    try {
      const pub = getRedisPublisher();
      if (pub.status !== "ready") {
        await pub.connect().catch(() => undefined);
      }
      if (pub.status === "ready") {
        await pub.publish(channel, payload);
        return;
      }
    } catch (err) {
      logger.warn({ err: err instanceof Error ? err.message : "unknown" }, "Redis publish failed, falling back to local emitter");
    }
    // Single-instance fallback when Redis is unavailable
    this.localEmitter.emit(matchId, event);
  }

  public async subscribe(matchId: string, handler: (event: WsServerEvent) => void): Promise<() => void> {
    await this.ensureSubscriber();
    const channel = `${MATCH_CHANNEL_PREFIX}${matchId}`;
    this.localEmitter.on(matchId, handler);

    if (!this.subscribedChannels.has(channel)) {
      try {
        const sub = getRedisSubscriber();
        if (sub.status === "ready") {
          await sub.subscribe(channel);
          this.subscribedChannels.add(channel);
        }
      } catch {
        // Local listener still active
      }
    }

    return () => {
      this.localEmitter.off(matchId, handler);
    };
  }
}

export const matchEventBus = new MatchEventBus();
