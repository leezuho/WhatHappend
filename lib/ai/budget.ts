import type { DatabaseSync } from "node:sqlite";
import type { AiConfig } from "./config";

// Daily request budget per model. Free-tier Gemini keys get a small quota per
// model and day (gemini-flash-latest = gemini-3.8-flash: 20 requests a day on
// 2026-11-09), reset at midnight Pacific time. Every call made through
// generateJson() with a db is counted here; a 429 for a daily quota blocks that
// model until the reset instead of letting each source retry into it; and
// sources ask callsLeft() or usableModels() before spending, so the cheap jobs
// leave room for the daily brief.
//
// A tier has several models (lib/ai/config.ts), each with its own count and its
// own quota at the provider: 20 a day was not enough for one model, and from
// 23 to 29 November 2026 no brief was written while the others sat unused.
//
//   AI_DAILY_LIMIT_BRIEF  requests a day for each "brief" model (default: 20 on Gemini, unlimited on Claude; 0 = unlimited)
//   AI_DAILY_LIMIT_FAST   the same for each "fast" model (default: unlimited)

const QUOTA_TZ = "America/Los_Angeles";
const GEMINI_FREE_BRIEF = 20;

/**
 * Calls of each "brief" model that the optional jobs (indicator notes, theme rewrites during the day) leave untouched
 * each day: the daily brief, one "Regenerate" press, the weekly macro and tech notes, the daily theme notes, and one retry.
 */
export const BRIEF_RESERVE = 6;

export type Tier = "brief" | "fast";

/** Which models a request may go to. */
export interface Want {
  tier: Tier;
  /** Only the tier's models with more than this many calls left today: the rest is kept for the jobs that need them. */
  reserve?: number;
  /** Tier "brief": the fast models after its own, for a job that is better written by a lesser model than not at all. */
  orFast?: boolean;
}

/** The quota day a timestamp falls in (YYYY-MM-DD, Pacific time). */
export function quotaDay(now: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: QUOTA_TZ }).format(now);
}

const callsKey = (model: string, day: string) => `ai:calls:${day}:${model}`;
const exhaustedKey = (model: string) => `ai:exhausted:${model}`;

function kvGet(db: DatabaseSync, key: string): string | null {
  return (db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string | null } | undefined)?.value ?? null;
}

function kvSet(db: DatabaseSync, key: string, value: string, now: number): void {
  db.prepare("INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(
    key,
    value,
    now,
  );
}

export function callsToday(db: DatabaseSync, model: string, now = Date.now()): number {
  return Number(kvGet(db, callsKey(model, quotaDay(now))) ?? 0);
}

export function recordCall(db: DatabaseSync, model: string, now = Date.now()): void {
  kvSet(db, callsKey(model, quotaDay(now)), String(callsToday(db, model, now) + 1), now);
  // Counters of past days are kept a week for the log, then dropped.
  db.prepare("DELETE FROM kv WHERE key LIKE 'ai:calls:%' AND updated_at < ?").run(now - 7 * 24 * 3600_000);
}

/** Take back a call that never reached the provider (see generateJson). */
export function refundCall(db: DatabaseSync, model: string, now = Date.now()): void {
  const n = callsToday(db, model, now);
  if (n > 0) kvSet(db, callsKey(model, quotaDay(now)), String(n - 1), now);
}

/** After a daily-quota 429, or when the provider no longer knows the model: no more calls to it until the quota day changes. */
export function markExhausted(db: DatabaseSync, model: string, now = Date.now()): void {
  kvSet(db, exhaustedKey(model), quotaDay(now), now);
}

export function isExhausted(db: DatabaseSync, model: string, now = Date.now()): boolean {
  return kvGet(db, exhaustedKey(model)) === quotaDay(now);
}

/** A provider error that means the model's daily quota is spent (not a per-minute burst, which passes on its own). */
export function isDailyQuotaError(err: unknown): boolean {
  const e = err as { status?: number; message?: string } | null;
  const msg = e?.message ?? String(err);
  return (e?.status === 429 || /\b429\b|RESOURCE_EXHAUSTED/.test(msg)) && /per ?day|PerDay|daily/i.test(msg);
}

/** Requests a day for each model of a tier. */
export function dailyLimit(config: AiConfig, tier: Tier, env: Record<string, string | undefined> = process.env): number {
  const raw = (tier === "brief" ? env.AI_DAILY_LIMIT_BRIEF : env.AI_DAILY_LIMIT_FAST)?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return n === 0 ? Infinity : n;
  }
  return config.provider === "gemini" && tier === "brief" ? GEMINI_FREE_BRIEF : Infinity;
}

/** Calls one model of a tier has left today: 0 once a daily-quota error was seen, Infinity when unlimited. */
function modelCallsLeft(db: DatabaseSync, config: AiConfig, tier: Tier, model: string, now: number): number {
  if (isExhausted(db, model, now)) return 0;
  return Math.max(0, dailyLimit(config, tier) - callsToday(db, model, now));
}

/** Calls a tier's own models have left today, together. */
export function callsLeft(db: DatabaseSync, config: AiConfig, tier: Tier, now = Date.now()): number {
  return config.models[tier].reduce((sum, model) => sum + modelCallsLeft(db, config, tier, model, now), 0);
}

/** Every model a request may go to, in the order to try them, whatever is left of their budgets. */
export function candidates(config: AiConfig, want: Want): string[] {
  const own = config.models[want.tier];
  if (want.tier === "fast" || !want.orFast) return own;
  return [...own, ...config.models.fast.filter((model) => !own.includes(model))];
}

/** The models that can take a request now, in the order to try them. Empty: nothing left for it today. */
export function usableModels(db: DatabaseSync, config: AiConfig, want: Want, now = Date.now()): string[] {
  const own = config.models[want.tier];
  return candidates(config, want).filter((model) =>
    own.includes(model) ? modelCallsLeft(db, config, want.tier, model, now) > (want.reserve ?? 0) : modelCallsLeft(db, config, "fast", model, now) > 0,
  );
}
