import { generateWithConfiguredLlm } from "../../utils/llmClient.js";

export interface ModerationResult {
  approved: boolean;
  status: "APPROVED" | "REJECTED";
  reason: string | null;
}

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(fuck|shit|bitch|asshole|bastard|dick|cunt|motherfucker|slut|whore|retard)\b/i,
  /\b(kill yourself|kys|i will kill you|die you|go die)\b/i,
  /\b(nigger|faggot|chink|paki|kike)\b/i,
];

const SPAM_PATTERNS: RegExp[] = [
  /(.)\1{10,}/i, // excessive repeated character
  /(https?:\/\/\S+\s*){3,}/i, // multiple link spam
];

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { approved: false, status: "REJECTED", reason: "Empty message" };
  }

  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        approved: false,
        status: "REJECTED",
        reason: "Message contains abusive or hateful language.",
      };
    }
  }

  for (const pattern of SPAM_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        approved: false,
        status: "REJECTED",
        reason: "Message was flagged as spam.",
      };
    }
  }

  // Optional AI moderation pass when an AI provider is configured
  const llmRes = await generateWithConfiguredLlm({
    systemPrompt:
      'You are a strict sports fan chat moderator. Reply ONLY with a JSON object: {"approved": true} or {"approved": false, "reason": "short reason"}. Reject hate speech, harassment, slurs, threats, sexually explicit content, or gambling/betting spam. Friendly sports banter is allowed.',
    userPrompt: `Moderate this chat message: ${JSON.stringify(trimmed)}`,
    temperature: 0,
    maxTokens: 60,
  });

  if (llmRes?.text) {
    try {
      const jsonMatch = llmRes.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as { approved?: boolean; reason?: string };
        if (parsed.approved === false) {
          return {
            approved: false,
            status: "REJECTED",
            reason: parsed.reason || "Message rejected by automated content moderation.",
          };
        }
      }
    } catch {
      // If AI moderation returns unparseable text, rely on deterministic checks above
    }
  }

  return { approved: true, status: "APPROVED", reason: null };
}
