import type { DatabaseSync } from "node:sqlite";
import type { z } from "zod";
import { callsLeft, isDailyQuotaError, markExhausted, recordCall, refundCall } from "./budget";
import { aiStatus, type AiConfig } from "./config";
import { anthropicJson } from "./providers/anthropic";
import { geminiJson } from "./providers/gemini";

// One entry point for structured (JSON) generation, whatever the provider.
// Every adapter validates the model output against the same zod schema.

export interface JsonRequest<S extends z.ZodType> {
  /** "brief" = judgment-heavy writing; "fast" = cheap bulk work. Picks the model and effort. */
  tier: "brief" | "fast";
  system: string;
  user: string;
  schema: S;
  maxTokens?: number;
  /** Count the call against the model's daily budget (lib/ai/budget.ts) and refuse it once the budget is spent. */
  db?: DatabaseSync;
}

export interface JsonResult<T> {
  /** null when the model refused, was cut off, or returned something off-schema. */
  data: T | null;
  model: string;
  stopReason: string | null;
  usage: { input: number; output: number } | null;
}

export type JsonAdapter = <S extends z.ZodType>(config: AiConfig, req: JsonRequest<S>) => Promise<JsonResult<z.infer<S>>>;

/** Requests per call: the first, and one more when the provider says it is overloaded. */
const MAX_ATTEMPTS = 2;
const RETRY_PAUSE_MS = 30_000;
/** A failure this soon with no HTTP status never left the machine (offline, DNS, connection refused). */
const UNSENT_WITHIN_MS = 10_000;

/** "Busy, try again": the model is overloaded or a gateway in front of it failed. */
export function isOverloaded(err: unknown): boolean {
  const s = (err as { status?: unknown } | null)?.status;
  return s === 500 || s === 502 || s === 503 || s === 504 || s === 529;
}

/** The request never reached the provider, so it took nothing from the quota. */
export function wasUnsent(err: unknown, elapsedMs: number): boolean {
  return typeof (err as { status?: unknown } | null)?.status !== "number" && elapsedMs < UNSENT_WITHIN_MS;
}

/**
 * Each request to the provider is counted, retries included. Until 2026-11-30 the Gemini client retried a 503
 * three times by itself while one call was counted here: in the week the brief model was overloaded, Google
 * answered "requests per day limit exceeded" (20 on the free tier) with 11 calls counted on 28 November and 17
 * on the 29th. Calls made while the machine was offline were counted as well: on 27 November the counter reached
 * 20 while 24 runs of the AI sources ended in "fetch failed", some within 300 ms. So a request that never left
 * is taken back.
 */
export async function generateJson<S extends z.ZodType>(
  req: JsonRequest<S>,
  opts: { adapter?: JsonAdapter; pauseMs?: number } = {},
): Promise<JsonResult<z.infer<S>>> {
  const status = aiStatus();
  if (!status.ok) throw new Error(`AI not configured: ${status.reason}`);
  const adapter: JsonAdapter = opts.adapter ?? (status.config.provider === "gemini" ? geminiJson : anthropicJson);
  const model = status.config.models[req.tier];
  const left = () => (req.db ? callsLeft(req.db, status.config, req.tier) : Infinity);
  if (left() <= 0) throw new Error(`daily AI budget for ${model} is spent; it resets at midnight Pacific time`);
  for (let attempt = 1; ; attempt++) {
    if (req.db) recordCall(req.db, model);
    const started = Date.now();
    try {
      return await adapter(status.config, req);
    } catch (err) {
      if (req.db && isDailyQuotaError(err)) markExhausted(req.db, model);
      else if (req.db && wasUnsent(err, Date.now() - started)) refundCall(req.db, model);
      if (attempt >= MAX_ATTEMPTS || !isOverloaded(err) || left() <= 0) throw err;
      await new Promise((done) => setTimeout(done, opts.pauseMs ?? RETRY_PAUSE_MS));
    }
  }
}
