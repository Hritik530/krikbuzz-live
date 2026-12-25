import { env, isAiConfigured } from "../config/env.js";
import { logger } from "../utils/logger.js";

export interface LlmGenerationOptions {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
}

export interface LlmGenerationResult {
  text: string;
  provider: string;
  model: string;
}

export async function generateWithConfiguredLlm(
  options: LlmGenerationOptions,
): Promise<LlmGenerationResult | null> {
  if (!isAiConfigured()) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  const temperature = options.temperature ?? 0.1;
  const maxTokens = options.maxTokens ?? 250;

  try {
    if (env.AI_PROVIDER === "gemini") {
      const model = env.AI_MODEL || "gemini-2.0-flash";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.AI_API_KEY)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: options.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: options.userPrompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
      });
      if (!res.ok) {
        logger.warn({ status: res.status, provider: "gemini" }, "LLM request failed");
        return null;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) return null;
      return { text, provider: "gemini", model };
    }

    // OpenAI / Groq / OpenAI-compatible chat completions
    const defaultBaseUrl =
      env.AI_PROVIDER === "groq"
        ? "https://api.groq.com/openai/v1"
        : "https://api.openai.com/v1";
    const baseUrl = (env.AI_BASE_URL || defaultBaseUrl).replace(/\/+$/, "");
    const model =
      env.AI_MODEL || (env.AI_PROVIDER === "groq" ? "llama-3.1-8b-instant" : "gpt-4o-mini");

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: options.systemPrompt },
          { role: "user", content: options.userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, provider: env.AI_PROVIDER }, "LLM request failed");
      return null;
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return null;
    return { text, provider: env.AI_PROVIDER, model };
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : "unknown" }, "LLM invocation failed");
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
