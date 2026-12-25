import type { DeliveryDTO } from "@krikbuzz/shared-types";
import { prisma } from "../../database/prisma.js";
import { generateWithConfiguredLlm } from "../../utils/llmClient.js";

/**
 * Generates one concise, factual AI commentary line strictly grounded in the stored delivery.
 * Returns null if the AI provider is unconfigured or fails — never blocks live score updates.
 */
export async function generateGroundedDeliveryCommentary(delivery: {
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
  batterName: string | null;
  bowlerName: string | null;
  runs: number;
  extras: number;
  extraType: string | null;
  totalRuns: number;
  wicket: boolean;
  dismissalType: string | null;
  dismissedBatterName: string | null;
  scoreSummary?: string | null;
}): Promise<{ text: string; aiProvider: string; aiModel: string } | null> {
  const facts = {
    overBall: `${delivery.overNumber}.${delivery.ballNumber}`,
    innings: delivery.innings,
    batter: delivery.batterName ?? "Unknown batter",
    bowler: delivery.bowlerName ?? "Unknown bowler",
    batRuns: delivery.runs,
    extras: delivery.extras,
    extraType: delivery.extraType,
    totalRuns: delivery.totalRuns,
    wicket: delivery.wicket,
    dismissalType: delivery.dismissalType,
    dismissedBatter: delivery.dismissedBatterName,
    scoreAfterBall: delivery.scoreSummary ?? "unavailable",
  };

  const result = await generateWithConfiguredLlm({
    systemPrompt:
      "You are a concise cricket commentary writer. Write exactly ONE short factual sentence describing the delivery using ONLY the JSON facts provided. Never invent shot types, fielding locations, ball speeds, crowd reactions, or facts not present in the JSON.",
    userPrompt: `Delivery facts: ${JSON.stringify(facts)}`,
    temperature: 0.2,
    maxTokens: 70,
  });

  if (!result) return null;

  // Verify no unexpected invented numbers beyond those in the delivery facts
  const allowedNumbers = new Set<string>(
    JSON.stringify(facts).match(/\d+/g) ?? [],
  );
  const generatedNumbers = result.text.match(/\d+/g) ?? [];
  for (const num of generatedNumbers) {
    if (!allowedNumbers.has(num)) {
      return null; // Reject commentary containing unverified numbers
    }
  }

  await prisma.commentary.upsert({
    where: { deliveryId: delivery.id },
    create: {
      matchId: delivery.matchId,
      deliveryId: delivery.id,
      text: result.text,
      aiGenerated: true,
      aiProvider: result.provider,
      aiModel: result.model,
    },
    update: {
      text: result.text,
      aiProvider: result.provider,
      aiModel: result.model,
    },
  });

  return {
    text: result.text,
    aiProvider: result.provider,
    aiModel: result.model,
  };
}

export function buildDeterministicEventLabel(delivery: DeliveryDTO): string {
  const overLabel = `${delivery.overNumber}.${delivery.ballNumber}`;
  if (delivery.wicket) {
    return `${overLabel} — WICKET${delivery.dismissalType ? ` (${delivery.dismissalType})` : ""}`;
  }
  if (delivery.extraType) {
    return `${overLabel} — ${delivery.extraType.replace("_", " ")} (${delivery.totalRuns} run${delivery.totalRuns === 1 ? "" : "s"})`;
  }
  return `${overLabel} — ${delivery.totalRuns} run${delivery.totalRuns === 1 ? "" : "s"}`;
}
