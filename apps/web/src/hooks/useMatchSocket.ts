"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ChatMessageDTO,
  DeliveryDTO,
  MatchDetailDTO,
  WsServerEvent,
} from "@krikbuzz/shared-types";
import { WS_BASE_URL } from "@/services/api";

export type WsConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";

export function useMatchSocket(
  matchId: string | undefined,
  callbacks: {
    onBall?: (delivery: DeliveryDTO, isCorrection: boolean) => void;
    onScoreUpdate?: (match: MatchDetailDTO) => void;
    onCommentary?: (deliverySeq: number, text: string, aiModel: string | null) => void;
    onChat?: (message: ChatMessageDTO) => void;
    onPredictionSettled?: () => void;
  },
) {
  const [connectionState, setConnectionState] = useState<WsConnectionState>("disconnected");
  const lastSeqRef = useRef<number>(0);
  const processedBallSeqsRef = useRef<Set<number>>(new Set());
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (!matchId) return;

    let unmounted = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    lastSeqRef.current = 0;
    processedBallSeqsRef.current.clear();

    const connect = () => {
      if (unmounted) return;
      setConnectionState(attempt === 0 ? "connecting" : "reconnecting");

      const url = `${WS_BASE_URL}?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (unmounted) return;
        attempt = 0;
        setConnectionState("connected");
        pingTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as WsServerEvent | { type: "pong" };
          if (data.type === "pong") return;

          if (data.type === "connected") {
            if (data.lastSeq > lastSeqRef.current) {
              // Server will immediately stream missed events > since
            }
          } else if (data.type === "ball") {
            if (processedBallSeqsRef.current.has(data.seq)) return;
            processedBallSeqsRef.current.add(data.seq);
            if (data.seq > lastSeqRef.current) lastSeqRef.current = data.seq;
            callbacksRef.current.onBall?.(data.delivery, false);
          } else if (data.type === "ball_correction") {
            callbacksRef.current.onBall?.(data.delivery, true);
          } else if (data.type === "score_update") {
            callbacksRef.current.onScoreUpdate?.(data.match);
          } else if (data.type === "commentary") {
            callbacksRef.current.onCommentary?.(data.deliverySeq, data.text, data.aiModel);
          } else if (data.type === "chat") {
            callbacksRef.current.onChat?.(data.message);
          } else if (data.type === "prediction_settled") {
            callbacksRef.current.onPredictionSettled?.();
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (pingTimer) clearInterval(pingTimer);
        if (!unmounted) {
          setConnectionState("reconnecting");
          scheduleReconnect();
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const scheduleReconnect = () => {
      if (unmounted) return;
      attempt += 1;
      const delay = Math.min(1000 * Math.pow(1.5, attempt), 10000);
      reconnectTimer = setTimeout(connect, delay);
    };

    connect();

    return () => {
      unmounted = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
      setConnectionState("disconnected");
    };
  }, [matchId]);

  return { connectionState };
}
