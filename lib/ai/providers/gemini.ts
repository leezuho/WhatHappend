import { z } from "zod";
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { AiConfig } from "../config";
import type { JsonAdapter } from "../provider";

// Google Gemini API (AI Studio keys). Structured output via responseJsonSchema,
// generated from the same zod schema we validate against.

// Five minutes is also where Node's fetch gives up on a response that has not started, whatever is set here
// (UND_ERR_HEADERS_TIMEOUT after 301 s, measured 2026-12-01), so the eight minutes set on 30 November never applied.
const REQUEST_TIMEOUT_MS = 5 * 60_000;

const clients = new Map<string, GoogleGenAI>();

function client(apiKey: string): GoogleGenAI {
  let c = clients.get(apiKey);
  if (!c) {
    // No retries inside the client: generateJson moves an overloaded or silent request on to the next model and
    // counts every request against the daily budget, which the client's own retries escaped. The longest good run
    // so far took five minutes (the weekly notes); without a timeout a request caught by the laptop's sleep held
    // its source for hours.
    c = new GoogleGenAI({ apiKey, httpOptions: { timeout: REQUEST_TIMEOUT_MS, retryOptions: { attempts: 1 } } });
    clients.set(apiKey, c);
  }
  return c;
}

/** JSON Schema for responseJsonSchema; Gemini rejects the `$schema` meta key. */
function jsonSchema(schema: z.ZodType): unknown {
  const out = z.toJSONSchema(schema) as Record<string, unknown>;
  delete out.$schema;
  return out;
}

export const geminiJson: JsonAdapter = async (config: AiConfig, req, model) => {
  const request = {
    model,
    contents: req.user,
    config: {
      systemInstruction: req.system,
      responseMimeType: "application/json",
      responseJsonSchema: jsonSchema(req.schema),
      // Thinking tokens count against this limit on Gemini, so leave headroom.
      maxOutputTokens: req.maxTokens ?? 32768,
      thinkingConfig: { thinkingLevel: req.tier === "brief" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW },
    },
  };

  let res;
  try {
    res = await client(config.apiKey).models.generateContent(request);
  } catch (err) {
    // Older models (2.x) take a thinking budget, not a level: retry with the model's default.
    if (err instanceof ApiError && err.status === 400 && /thinking/i.test(err.message)) {
      res = await client(config.apiKey).models.generateContent({ ...request, config: { ...request.config, thinkingConfig: undefined } });
    } else throw err;
  }

  const finish = res.candidates?.[0]?.finishReason ?? null;
  const usage = res.usageMetadata
    ? { input: res.usageMetadata.promptTokenCount ?? 0, output: (res.usageMetadata.candidatesTokenCount ?? 0) + (res.usageMetadata.thoughtsTokenCount ?? 0) }
    : null;
  let data = null;
  if (res.text) {
    try {
      const parsed = req.schema.safeParse(JSON.parse(res.text));
      if (parsed.success) data = parsed.data;
    } catch {
      // Truncated or malformed JSON: report as no data.
    }
  }
  return { data, model: res.modelVersion ?? model, stopReason: finish, usage };
};
