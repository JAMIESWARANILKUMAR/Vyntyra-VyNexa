/**
 * Unified Multi-Provider AI Integration Layer
 * 
 * Architecture:
 * - Primary Provider: Google AI Studio (Gemini API) using GEMINI_API_KEY / GOOGLE_AI_API_KEY.
 * - Secondary / Fallback Provider: OpenRouter (OpenAI-compatible) using OPENROUTER_API_KEY.
 * - Failover: Automatic on rate-limits (429 / RESOURCE_EXHAUSTED), quota exhaustion, or 5xx server errors.
 * - Explicit Overrides: Allows tasks/models to explicitly route directly to OpenRouter or custom models.
 */

import { GoogleGenAI } from "@google/genai";
import { getEnv } from "@/lib/env";

export type AiProvider = "auto" | "gemini" | "openrouter" | "openai";

export interface AiRequestOptions {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  openRouterModel?: string;
  provider?: AiProvider;
  responseMimeType?: "text/plain" | "application/json" | string;
  temperature?: number;
  maxTokens?: number;
  headers?: Record<string, string>;
}

export interface AiResponse {
  text: string;
  provider: "gemini" | "openrouter" | "openai";
  model: string;
  didFailover: boolean;
  failoverReason?: string;
}

export interface AiJsonResponse<T = any> extends AiResponse {
  data: T;
}

// Default Model Mappings from Gemini canonical IDs to OpenRouter model slugs
const GEMINI_TO_OPENROUTER_MODEL_MAP: Record<string, string> = {
  "gemini-1.5-flash": "google/gemini-2.5-flash",
  "gemini-1.5-pro": "google/gemini-2.5-pro",
  "gemini-2.0-flash": "google/gemini-2.0-flash-001",
  "gemini-2.5-flash": "google/gemini-2.5-flash",
  "gemini-2.5-pro": "google/gemini-2.5-pro",
  "gemini-3-flash-preview": "google/gemini-2.5-flash",
  "gemini-3.6-flash": "google/gemini-2.5-flash",
};

const DEFAULT_PRIMARY_MODEL = "gemini-2.5-flash";
const DEFAULT_SECONDARY_MODEL = "google/gemini-2.5-flash";
const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

/**
 * Resolves current configured keys and gateway status
 */
export function getAiGatewayConfig() {
  const geminiKey = 
    getEnv("GEMINI_API_KEY") || 
    getEnv("GOOGLE_AI_API_KEY") || 
    getEnv("GOOGLE_API_KEY") || 
    "";

  const openRouterKey = 
    getEnv("OPENROUTER_API_KEY") || 
    getEnv("OPENROUTER_KEY") || 
    "";

  const openAiKey =
    getEnv("OPENAI_API_KEY") ||
    getEnv("OPENAI_KEY") ||
    "";

  return {
    geminiKey: geminiKey.trim(),
    openRouterKey: openRouterKey.trim(),
    openAiKey: openAiKey.trim(),
    hasPrimary: Boolean(geminiKey.trim()),
    hasSecondary: Boolean(openRouterKey.trim()),
    hasOpenAi: Boolean(openAiKey.trim()),
  };
}

/**
 * Determines whether an error is eligible for fallback to secondary provider
 */
function isFailoverEligibleError(error: any): boolean {
  if (!error) return false;
  // Any error from the primary provider (401 auth error, 403, 404, 429 rate limit, 500 server error, network timeout)
  // should gracefully trigger failover to OpenRouter if configured.
  return true;
}

/**
 * Executes a call against Google AI Studio (Gemini)
 */
async function callGeminiPrimary(
  options: AiRequestOptions, 
  geminiKey: string
): Promise<{ text: string; model: string }> {
  const requestedModel = options.model || DEFAULT_PRIMARY_MODEL;

  // Support Google AI Studio Auth Keys (AQ.*) directly via v1beta generateContent with x-goog-api-key
  if (geminiKey.startsWith("AQ.")) {
    const candidateModels = Array.from(
      new Set([
        "gemini-3.5-flash-lite",
        requestedModel === "gemini-4-hydrogen" ||
        requestedModel === "gemini-2.5-flash" ||
        requestedModel === "gemini-2.0-flash"
          ? "gemini-3.5-flash-lite"
          : requestedModel,
        "gemini-3-flash-preview",
        "gemini-3.8-flash",
        "gemini-flash-latest",
      ])
    );

    const baseGenerationConfig: any = {
      ...(typeof options.temperature === "number" ? { temperature: options.temperature } : {}),
      maxOutputTokens: Math.max(8192, Number(options.maxTokens) || 8192),
      ...(options.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
    };

    let lastErr = "";
    let saw429 = false;
    for (let idx = 0; idx < candidateModels.length; idx++) {
      const m = candidateModels[idx];
      const isLast = idx === candidateModels.length - 1;
      const payload: any = {
        contents: [{ parts: [{ text: options.prompt }] }],
        generationConfig: {
          ...baseGenerationConfig,
          ...(m.includes("gemini-3") ? { thinkingConfig: { thinkingBudget: 512 } } : {}),
        },
      };
      if (options.systemInstruction) {
        payload.systemInstruction = { parts: [{ text: options.systemInstruction }] };
      }

      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": geminiKey,
            },
            body: JSON.stringify(payload),
          }
        );
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          lastErr = `(${res.status}) ${errText.slice(0, 220)}`;
          if (res.status === 429) {
            saw429 = true;
            if (isLast && attempt === 0) {
              await new Promise((r) => setTimeout(r, 2000));
              continue;
            }
          }
          break;
        }
        const data = await res.json();
        const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
        const nonThoughtText = parts
          .filter((p: any) => !p?.thought)
          .map((p: any) => p?.text || "")
          .join("");
        const text =
          nonThoughtText || parts.map((p: any) => p?.text || "").join("") || "";
        if (text) {
          return { text, model: m };
        }
        break;
      }
    }
    if (saw429) {
      throw new Error(
        `Gemini API rate/quota limit (429) reached across [${candidateModels.join(", ")}]. Wait ~60s and retry, lower Total Questions, or use the offline "Download CSV Template" & "Upload Filled Questions CSV" option below (no API key needed).`
      );
    }
    throw new Error(`Gemini API failed for models [${candidateModels.join(", ")}]: ${lastErr}`);
  }
  
  // Use official @google/genai client for standard AIza... keys
  const model = requestedModel;
  const ai = new GoogleGenAI({ apiKey: geminiKey });
  
  const config: any = {};
  if (options.systemInstruction) {
    config.systemInstruction = options.systemInstruction;
  }
  if (options.responseMimeType) {
    config.responseMimeType = options.responseMimeType;
  }
  if (typeof options.temperature === "number") {
    config.temperature = options.temperature;
  }
  if (typeof options.maxTokens === "number") {
    config.maxOutputTokens = options.maxTokens;
  }

  const response = await ai.models.generateContent({
    model,
    contents: options.prompt,
    config: Object.keys(config).length > 0 ? config : undefined,
  });

  const text = response.text || "";
  if (!text) {
    throw new Error(`Empty response returned by Gemini model ${model}`);
  }

  return { text, model };
}

/**
 * Executes a call against OpenRouter (OpenAI-compatible endpoint)
 */
async function callOpenRouterSecondary(
  options: AiRequestOptions, 
  openRouterKey: string
): Promise<{ text: string; model: string }> {
  // Determine appropriate OpenRouter model
  let model = options.openRouterModel;
  if (!model) {
    if (options.model && options.model.includes("/")) {
      // Model passed is already namespaced (e.g., anthropic/claude-3.5-sonnet, google/gemini-2.5-flash)
      model = options.model;
    } else if (options.model && GEMINI_TO_OPENROUTER_MODEL_MAP[options.model]) {
      model = GEMINI_TO_OPENROUTER_MODEL_MAP[options.model];
    } else {
      model = DEFAULT_SECONDARY_MODEL;
    }
  }

  const messages: Array<{ role: "system" | "user"; content: string }> = [];
  if (options.systemInstruction) {
    messages.push({ role: "system", content: options.systemInstruction });
  }
  messages.push({ role: "user", content: options.prompt });

  const bodyPayload: any = {
    model,
    models: Array.from(new Set([model, "google/gemini-2.5-flash", "openai/gpt-4o-mini", "meta-llama/llama-3.3-70b-instruct", "deepseek/deepseek-chat"])),
    messages,
  };

  if (typeof options.temperature === "number") {
    bodyPayload.temperature = options.temperature;
  }
  // Cap max_tokens at 3500 so OpenRouter credit-reservation never fails
  bodyPayload.max_tokens = Math.min(3500, typeof options.maxTokens === "number" ? options.maxTokens : 3000);
  if (options.responseMimeType === "application/json") {
    bodyPayload.response_format = { type: "json_object" };
  }

  const headers: Record<string, string> = {
    "Authorization": `Bearer ${openRouterKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "https://vyntyraconsultancyservices.in",
    "X-Title": "VyNexa Connect",
    ...(options.headers || {})
  };

  let response = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(bodyPayload),
  });

  // If OpenRouter model rejects response_format: json_object, retry without response_format
  if (!response.ok && bodyPayload.response_format) {
    const retryPayload = { ...bodyPayload };
    delete retryPayload.response_format;
    const retryRes = await fetch(OPENROUTER_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(retryPayload),
    });
    if (retryRes.ok) {
      response = retryRes;
    }
  }

  if (!response.ok) {
    const errorText = await response.text();
    let parsedError = errorText;
    try {
      const jsonErr = JSON.parse(errorText);
      parsedError = jsonErr?.error?.message || errorText;
    } catch {}

    // If error is ZDR (Zero Data Retention) policy exclusion or endpoint restricted, retry with ZDR-compliant open model
    if (parsedError.toLowerCase().includes("zdr") || parsedError.toLowerCase().includes("guardrail") || parsedError.toLowerCase().includes("data policy")) {
      console.warn("[OpenRouter] ZDR policy triggered. Retrying with meta-llama/llama-3.3-70b-instruct...");
      const zdrPayload = {
        ...bodyPayload,
        model: "meta-llama/llama-3.3-70b-instruct",
        models: ["meta-llama/llama-3.3-70b-instruct", "deepseek/deepseek-chat"]
      };
      const retryRes = await fetch(OPENROUTER_API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(zdrPayload)
      });
      if (retryRes.ok) {
        const zdrJson = await retryRes.json();
        const zdrText = zdrJson?.choices?.[0]?.message?.content || "";
        if (zdrText) {
          return { text: zdrText, model: "meta-llama/llama-3.3-70b-instruct" };
        }
      }
    }

    throw new Error(`OpenRouter API error (${response.status}): ${parsedError}`);
  }

  const resJson = await response.json();
  const text = resJson?.choices?.[0]?.message?.content || "";
  if (!text) {
    throw new Error(`OpenRouter returned empty choices for model ${model}`);
  }

  return { text, model };
}

/**
 * Main AI Text Generation Dispatcher
 * Automatically routes through Primary (Gemini) with seamless failover to Secondary (OpenRouter).
 */
export async function generateAiText(options: AiRequestOptions): Promise<AiResponse> {
  const { geminiKey, openRouterKey, openAiKey, hasPrimary, hasSecondary, hasOpenAi } = getAiGatewayConfig();
  const requestedProvider = options.provider || "auto";

  const callOpenAiDirect = async (): Promise<{ text: string; model: string }> => {
    const model = options.model?.startsWith("gpt-") ? options.model : "gpt-4o-mini";
    const messages: Array<{ role: "system" | "user"; content: string }> = [];
    if (options.systemInstruction) {
      messages.push({ role: "system", content: options.systemInstruction });
    }
    messages.push({ role: "user", content: options.prompt });

    const bodyPayload: any = {
      model,
      messages,
      temperature: typeof options.temperature === "number" ? options.temperature : 0.2,
      max_tokens: typeof options.maxTokens === "number" ? options.maxTokens : 4096,
    };
    if (options.responseMimeType === "application/json") {
      bodyPayload.response_format = { type: "json_object" };
    }

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(bodyPayload),
    });
    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${errTxt.slice(0, 300)}`);
    }
    const json = await res.json();
    const text = json?.choices?.[0]?.message?.content || "";
    if (!text) throw new Error("Empty response from OpenAI API.");
    return { text, model };
  };

  if (requestedProvider === "openai") {
    if (hasOpenAi) {
      const r = await callOpenAiDirect();
      return { text: r.text, provider: "openai", model: r.model, didFailover: false };
    }
    if (hasSecondary) {
      const r = await callOpenRouterSecondary({ ...options, openRouterModel: "openai/gpt-4o-mini" }, openRouterKey);
      return { text: r.text, provider: "openrouter", model: r.model, didFailover: true, failoverReason: "Using OpenAI via OpenRouter" };
    }
  }

  // Check if caller explicitly requested OpenRouter or provided an OpenRouter slug (e.g. "anthropic/...")
  const forceOpenRouter = 
    requestedProvider === "openrouter" || 
    (options.model && options.model.includes("/") && requestedProvider !== "gemini");

  if (forceOpenRouter) {
    if (hasSecondary) {
      try {
        const result = await callOpenRouterSecondary(options, openRouterKey);
        return {
          text: result.text,
          provider: "openrouter",
          model: result.model,
          didFailover: false,
        };
      } catch (openRouterErr: any) {
        console.warn("[AI Gateway] OpenRouter failed, attempting Gemini fallback:", openRouterErr.message);
        if (hasPrimary) {
          const geminiResult = await callGeminiPrimary(options, geminiKey);
          return {
            text: geminiResult.text,
            provider: "gemini",
            model: geminiResult.model,
            didFailover: true,
            failoverReason: `OpenRouter error: ${openRouterErr.message}`
          };
        }
        throw openRouterErr;
      }
    } else if (hasPrimary) {
      const geminiResult = await callGeminiPrimary(options, geminiKey);
      return {
        text: geminiResult.text,
        provider: "gemini",
        model: geminiResult.model,
        didFailover: true,
      };
    } else {
      throw new Error(
        "OpenRouter provider explicitly requested, but OPENROUTER_API_KEY is not configured in environment."
      );
    }
  }

  // If caller explicitly requested Gemini
  if (requestedProvider === "gemini") {
    if (!hasPrimary) {
      throw new Error(
        "Gemini provider explicitly requested, but GEMINI_API_KEY is not configured in environment."
      );
    }
    const result = await callGeminiPrimary(options, geminiKey);
    return {
      text: result.text,
      provider: "gemini",
      model: result.model,
      didFailover: false,
    };
  }

  // AUTO Mode: Try Primary (Gemini) first if key is present
  if (hasPrimary) {
    try {
      const result = await callGeminiPrimary(options, geminiKey);
      return {
        text: result.text,
        provider: "gemini",
        model: result.model,
        didFailover: false,
      };
    } catch (primaryError: any) {
      console.warn(
        `[AI Gateway] Primary Gemini provider encountered error: ${primaryError.message || primaryError}`
      );

      // Check if secondary is available and error qualifies for failover
      if (hasSecondary && (isFailoverEligibleError(primaryError) || true)) {
        console.info(
          `[AI Gateway] Failing over to Secondary provider (OpenRouter)...`
        );
        try {
          const fallbackResult = await callOpenRouterSecondary(options, openRouterKey);
          return {
            text: fallbackResult.text,
            provider: "openrouter",
            model: fallbackResult.model,
            didFailover: true,
            failoverReason: primaryError.message || "Primary provider error",
          };
        } catch (secondaryError: any) {
          if (hasOpenAi) {
            const oa = await callOpenAiDirect();
            return { text: oa.text, provider: "openai", model: oa.model, didFailover: true, failoverReason: secondaryError.message };
          }
          console.error(
            `[AI Gateway] Both Primary and Secondary providers failed. Primary: ${primaryError.message}, Secondary: ${secondaryError.message}`
          );
          throw new Error(
            `AI Providers failed. Primary (Gemini): ${primaryError.message}. Secondary (OpenRouter): ${secondaryError.message}`
          );
        }
      }

      if (hasOpenAi) {
        const oa = await callOpenAiDirect();
        return { text: oa.text, provider: "openai", model: oa.model, didFailover: true, failoverReason: primaryError.message };
      }

      // If secondary is not configured, rethrow primary error
      throw primaryError;
    }
  }

  // If Primary is not configured, but Secondary is available
  if (hasSecondary) {
    console.info(
      "[AI Gateway] GEMINI_API_KEY not configured; routing directly to OpenRouter secondary provider."
    );
    const fallbackResult = await callOpenRouterSecondary(options, openRouterKey);
    return {
      text: fallbackResult.text,
      provider: "openrouter",
      model: fallbackResult.model,
      didFailover: false,
    };
  }

  if (hasOpenAi) {
    const oa = await callOpenAiDirect();
    return { text: oa.text, provider: "openai", model: oa.model, didFailover: false };
  }

  throw new Error(
    "No AI API Keys configured. Please set GEMINI_API_KEY (primary) and/or OPENROUTER_API_KEY (secondary) in your environment variables."
  );
}

/**
 * JSON Helper: Generates text with responseMimeType="application/json" and parses the result.
 */
export async function generateAiJson<T = any>(
  options: Omit<AiRequestOptions, "responseMimeType">
): Promise<AiJsonResponse<T>> {
  const res = await generateAiText({
    ...options,
    responseMimeType: "application/json",
  });

  let raw = res.text.trim();
  // Strip Markdown code fences if returned (e.g. ```json ... ```)
  if (raw.startsWith("```")) {
    raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }

  try {
    const data = JSON.parse(raw) as T;
    return {
      ...res,
      data,
    };
  } catch (initialErr: any) {
    // Resilient fallback: search for valid JSON substring { ... }
    const startObj = raw.indexOf("{");
    const endObj = raw.lastIndexOf("}");
    if (startObj !== -1 && endObj !== -1 && endObj > startObj) {
      try {
        const extracted = raw.slice(startObj, endObj + 1);
        const data = JSON.parse(extracted) as T;
        return {
          ...res,
          data,
        };
      } catch (_) {}
    }
    // Partial-array recovery if a questions JSON response was truncated mid-item
    const qMatch = raw.match(/"questions"\s*:\s*\[([\s\S]*)/);
    if (qMatch) {
      const arrText = qMatch[1];
      const recovered: any[] = [];
      let depth = 0;
      let inStr = false;
      let esc = false;
      let objStart = -1;
      for (let i = 0; i < arrText.length; i++) {
        const ch = arrText[i];
        if (esc) { esc = false; continue; }
        if (ch === "\\") { esc = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === "{") {
          if (depth === 0) objStart = i;
          depth++;
        } else if (ch === "}") {
          depth--;
          if (depth === 0 && objStart !== -1) {
            try {
              recovered.push(JSON.parse(arrText.slice(objStart, i + 1)));
            } catch {}
            objStart = -1;
          }
        }
      }
      if (recovered.length > 0) {
        return { ...res, data: { questions: recovered } as unknown as T };
      }
    }
    throw new Error(
      `Failed to parse AI JSON response (${res.provider} / ${res.model}): ${initialErr.message}. Output was: ${raw.slice(0, 300)}`
    );
  }
}
