import type { IncomingMessage, Server } from "node:http";
import type { WsServerEvent } from "@krikbuzz/shared-types";
import { WebSocket, WebSocketServer } from "ws";
import { prisma } from "../database/prisma.js";
import { logger } from "../utils/logger.js";
import { matchEventBus } from "./eventBus.js";
import { getMatchBallsSince } from "../modules/matches/matchService.js";

function sendJson(ws: WebSocket, payload: WsServerEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachWebSocketServer(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const reqUrl = new URL(req.url ?? "/ws", "http://localhost");
    const matchId = reqUrl.searchParams.get("matchId")?.trim();
    const sinceParam = reqUrl.searchParams.get("since");
    const sinceSeq = sinceParam !== null ? Math.max(0, Number.parseInt(sinceParam, 10) || 0) : 0;

    if (!matchId) {
      sendJson(ws, { type: "error", code: "MISSING_MATCH_ID", message: "Query parameter matchId is required" });
      ws.close(1008, "matchId required");
      return;
    }

    let closed = false;
    let isBuffering = true;
    const buffer: WsServerEvent[] = [];
    const sentBallSeqs = new Set<number>();
    let unsubscribe: (() => void) | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    };

    ws.on("close", cleanup);
    ws.on("error", cleanup);

    void (async () => {
      try {
        const match = await prisma.match.findUnique({
          where: { id: matchId },
          select: { id: true, matchMode: true, dataFreshness: true },
        });
        if (!match) {
          sendJson(ws, { type: "error", code: "NOT_FOUND", message: "Match not found" });
          ws.close(1008, "Match not found");
          return;
        }

        // 1. Subscribe to live updates FIRST and buffer incoming events during catch-up
        unsubscribe = await matchEventBus.subscribe(matchId, (event: WsServerEvent) => {
          if (closed) return;
          if (isBuffering) {
            buffer.push(event);
            return;
          }
          if (event.type === "ball" && sentBallSeqs.has(event.seq)) {
            return;
          }
          if (event.type === "ball") {
            sentBallSeqs.add(event.seq);
          }
          sendJson(ws, event);
        });

        // 2. Fetch all persisted missed deliveries after sinceSeq
        const missed = await getMatchBallsSince(matchId, sinceSeq);
        const lastSeq = missed.lastSeq;

        sendJson(ws, {
          type: "connected",
          matchId,
          lastSeq,
          matchMode: match.matchMode,
          dataFreshness: match.dataFreshness,
        });

        // 3. Emit missed deliveries in ascending sequence order
        for (const delivery of missed.balls) {
          if (closed) return;
          if (sentBallSeqs.has(delivery.seq)) continue;
          sentBallSeqs.add(delivery.seq);
          sendJson(ws, {
            type: "ball",
            matchId,
            seq: delivery.seq,
            delivery,
          });
        }

        // 4. Flush buffered live events in ascending sequence order (deduped)
        const ballEvents = buffer
          .filter((e): e is Extract<WsServerEvent, { type: "ball" | "ball_correction" }> => e.type === "ball" || e.type === "ball_correction")
          .sort((a, b) => a.seq - b.seq);
        const otherEvents = buffer.filter((e) => e.type !== "ball" && e.type !== "ball_correction");

        isBuffering = false;
        for (const ev of ballEvents) {
          if (closed) return;
          if (ev.type === "ball" && (ev.seq <= sinceSeq || sentBallSeqs.has(ev.seq))) continue;
          if (ev.type === "ball") sentBallSeqs.add(ev.seq);
          sendJson(ws, ev);
        }
        for (const ev of otherEvents) {
          if (closed) return;
          sendJson(ws, ev);
        }
        buffer.length = 0;
      } catch (err) {
        logger.error({ err, matchId }, "WebSocket initialization failed");
        if (!closed) {
          sendJson(ws, { type: "error", code: "INTERNAL_ERROR", message: "Failed to initialize live stream" });
          ws.close(1011, "Internal error");
        }
      }
    })();

    // Ping/pong keepalive
    ws.on("message", (raw: Buffer) => {
      if (raw.toString().trim() === "ping" && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "pong" }));
      }
    });
  });

  logger.info("WebSocket server attached at /ws");
  return wss;
}
