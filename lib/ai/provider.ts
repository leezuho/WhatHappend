import type { DatabaseSync } from "node:sqlite";
import type { z } from "zod";
import { candidates, isDailyQuotaError, markExhausted, recordCall, refundCall, usableModels, type Want } from "./budget";
import { aiStatus, type AiConfig } from "./config";
import { anthropicJson } from "./providers/anthropic";
import { geminiJson } from "./providers/gemini";

// One entry point for structured (JSON) generation, whatever the provider.
// Every adapter validates the model output against the same zod schema.

export interface JsonRequest<S extends z.ZodType> extends Want {
  /** "brief" = judgment-heavy writing; "fast" = cheap bulk work. Picks the models and effort. */
  tier: "brief" | "fast";
  system: string;
  user: string;
  schema: S;
  maxTokens?: number;
  /** Count the call against the model's daily budget (lib/ai/budget.ts) and refuse it once the budget is spent. */
  db?: DatabaseSync;
  /** Told when a model could not take the call and the next one is tried. */
  log?: (message: string) => void;
}

export interface JsonResult<T> {
  /** null when the model refused, was cut off, or returned something off-schema. */
  data: T | null;
  model: string;
  stopReason: string | null;
  usage: { input: number; output: number } | null;
}

export type JsonAdapter = <S extends z.ZodType>(config: AiConfig, req: JsonRequest<S>, model: string) => Promise<JsonResult<z.infer<S>>>;

/** Before the one retry of an overloaded model that has no other model after it. */
const RETRY_PAUSE_MS = 30_000;
/** A failure this soon with no HTTP status never left the machine (offline, DNS, connection refused). */
const UNSENT_WITHIN_MS = 10_000;
/** A failure this late with no HTTP status is a model that never answered (or a laptop that slept on the request). */
const STALLED_AFTER_MS = 4 * 60_000;

/** "Busy, try again": the model is overloaded or a gateway in front of it failed. */
export function isOverloaded(err: unknown): boolean {
  const s = (err as { status?: unknown } | null)?.status;
  return s === 500 || s === 502 || s === 503 || s === 504 || s === 529;
}

/** The request never reached the provider, so it took nothing from the quota. */
export function wasUnsent(err: unknown, elapsedMs: number): boolean {
  return typeof (err as { status?: unknown } | null)?.status !== "number" && elapsedMs < UNSENT_WITHIN_MS;
}

/** Too many requests: this model's quota for the day or the minute is spent. */
function isRateLimited(err: unknown): boolean {
  const e = err as { status?: unknown; message?: unknown } | null;
  return e?.status === 429 || /\b429\b|RESOURCE_EXHAUSTED/.test(String(e?.message ?? ""));
}

/** The provider does not know the model (any more): Google answers 404 for a retired one. */
function isGone(err: unknown): boolean {
  return (err as { status?: unknown } | null)?.status === 404;
}

/**
 * Why the next model should take the call, or null when the error would be the same there (a bad request, the
 * machine offline) and goes to the scheduler. A request that waited minutes for nothing is handed over too:
 * Node's fetch drops a response that has not started after five minutes ("fetch failed", measured 2026-12-01),
 * and the brief that gemini-3.8-flash needed one to four minutes for took gemini-3.6-flash 20 seconds.
 */
export function handover(err: unknown, elapsedMs = 0): string | null {
  if (isDailyQuotaError(err)) return "daily quota spent";
  if (isRateLimited(err)) return "rate limited";
  if (isGone(err)) return "not available (404)";
  if (isOverloaded(err)) return `overloaded (${(err as { status: number }).status})`;
  if (typeof (err as { status?: unknown } | null)?.status !== "number" && elapsedMs >= STALLED_AFTER_MS) return `no answer after ${Math.round(elapsedMs / 60_000)} minutes`;
  return null;
}

/**
 * The call goes to the first model of its tier that has budget left (usableModels) and moves down the list when
 * that one is out of quota, rate limited, overloaded, gone or silent for minutes. From 23 to 29 November 2026 the one brief model
 * answered 503 "high demand" or had spent its 20 free requests a day, and no brief was written, while the same
 * key still got answers from two other Flash models. Only the last model in line is retried, once, after a pause.
 *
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
  const config = status.config;
  const adapter: JsonAdapter = opts.adapter ?? (config.provider === "gemini" ? geminiJson : anthropicJson);
  const { db } = req;
  const usable = () => (db ? usableModels(db, config, req) : candidates(config, req));
  const models = usable();
  if (!models.length) throw new Error(`daily AI budget for ${candidates(config, req).join(", ")} is spent; it resets at midnight Pacific time`);
  let retried = false;
  for (let i = 0; ; ) {
    const model = models[i];
    if (db) recordCall(db, model);
    const started = Date.now();
    try {
      return await adapter(config, req, model);
    } catch (err) {
      const elapsed = Date.now() - started;
      if (db && (isDailyQuotaError(err) || isGone(err))) markExhausted(db, model);
      // A retired model took nothing from any quota either.
      if (db && (isGone(err) || wasUnsent(err, elapsed))) refundCall(db, model);
      const why = handover(err, elapsed);
      if (!why) throw err;
      if (i + 1 < models.length) {
        req.log?.(`${model}: ${why}; trying ${models[i + 1]}`);
        i++;
        continue;
      }
      if (retried || !isOverloaded(err) || !usable().includes(model)) throw err;
      retried = true;
      await new Promise((done) => setTimeout(done, opts.pauseMs ?? RETRY_PAUSE_MS));
    }
  }
}
