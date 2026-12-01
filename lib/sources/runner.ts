import type { DatabaseSync } from "node:sqlite";
import { aiStatus } from "@/lib/ai/config";
import { errorText } from "./http";
import type { Source, SourceStatusRow } from "./types";

export function getStatus(db: DatabaseSync, id: string): SourceStatusRow | undefined {
  return db.prepare("SELECT * FROM source_status WHERE source = ?").get(id) as SourceStatusRow | undefined;
}

/** What the source still needs before it can run (empty = ready). */
export function missingEnv(source: Source): string[] {
  const missing = (source.requiresEnv ?? []).filter((k) => !process.env[k]);
  if (source.needsAi) {
    const ai = aiStatus();
    if (!ai.ok) missing.push(ai.reason);
  }
  return missing;
}

/**
 * A failure that never got an answer from the server: the machine was offline or asleep, DNS failed, the
 * connection was reset or timed out. Node words these as "fetch failed" or an aborted timeout (see errorText).
 */
const NO_ANSWER = /fetch failed|aborted due to timeout|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|UND_ERR/;

/** Failed runs since the last good one, from the fetch log (kept 7 days). */
function failStreak(db: DatabaseSync, id: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM fetch_log WHERE source = ? AND at > COALESCE((SELECT MAX(at) FROM fetch_log WHERE source = ? AND ok = 1), 0)")
    .get(id, id) as { n: number };
  return row.n;
}

/**
 * How long to wait after a failed run. Not hammering a server that answered with an error: a quarter of the
 * interval, at least a minute. A run that got no answer cost the server nothing and usually means this machine
 * was briefly offline (a laptop waking up), so it is retried after 1, 2, 4… minutes, up to that same quarter:
 * a daily source that failed on wake-up used to stay "source error" for six hours. After a 429 the full interval.
 */
export function retryWait(source: Pick<Source, "id" | "intervalMs">, status: SourceStatusRow, db: DatabaseSync): number {
  const quarter = Math.max(60_000, source.intervalMs / 4);
  // "Too many requests" is the one error that asking again sooner makes worse: ForexFactory allows a request an
  // hour, and the quarter-interval retries kept its 429 going for an hour and a half on 26 November 2026.
  if (/HTTP 429\b/.test(status.error ?? "")) return source.intervalMs;
  if (!NO_ANSWER.test(status.error ?? "")) return quarter;
  return Math.min(quarter, 60_000 * 2 ** Math.max(0, failStreak(db, source.id) - 1));
}

export function isDue(source: Source, db: DatabaseSync, now = Date.now()): boolean {
  const status = getStatus(db, source.id);
  if (source.isDue) return source.isDue(now, status, db);
  if (!status) return true;
  const wait = status.ok ? source.intervalMs : retryWait(source, status, db);
  return now - status.last_run >= wait;
}

// ---------------------------------------------------------------- sleep
// The worker mostly runs on a laptop. In the week to 30 November 2026 the fetch log shows 517 stretches of
// activity, 484 of them under a minute: the machine sleeps and wakes for a moment every 5 to 30 minutes.
// A request in flight when it goes back to sleep fails on the next wake-up ("fetch failed", a timeout) though
// the source is fine: of that week's 2,750 failed runs, 553 ordinary ones had "lasted" over three minutes and
// 150 model calls over ten.

/** Ticks this far apart mean the process was frozen in between (the worker ticks every 20 seconds). */
const FREEZE_GAP_MS = 60_000;
let lastBeat: number | null = null;
let lastWake = 0;

/** Called by the worker on every tick. Returns how long the process was frozen before this tick, 0 if it was not. */
export function heartbeat(now = Date.now()): number {
  const gap = lastBeat === null ? 0 : now - lastBeat;
  lastBeat = now;
  if (gap < FREEZE_GAP_MS) return 0;
  lastWake = now;
  return gap;
}

/** When the worker last came back from a freeze; 0 if it never did (or this process has no heartbeat). */
export function wokeAt(): number {
  return lastWake;
}

/** Whether the process was frozen at some point since `started`: seen by a tick, or no tick yet since the thaw. */
function frozeSince(started: number, now: number): boolean {
  return lastBeat !== null && (lastWake > started || now - lastBeat >= FREEZE_GAP_MS);
}

/** Longest a run may take. The slowest real ones are the model calls: up to five models in turn, each request cut at five minutes. */
const RUN_DEADLINE_MS = 30 * 60_000;

/** `run`, or an error once the deadline passes: a promise that never settles would keep its source from ever running again. */
export function withDeadline<T>(run: Promise<T>, ms = RUN_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no result after ${Math.round(ms / 60_000)} minutes`)), ms);
  });
  return Promise.race([run, late]).finally(() => clearTimeout(timer));
}

export interface RunResult {
  id: string;
  ok: boolean;
  count: number;
  /** Why the run failed, or, on a good run, its notes ("missing 2 of 62: SP500, DFF"). */
  error?: string;
  durationMs: number;
  skipped?: boolean;
}

/** Notes of a good run as stored in `source_status.error`, at most 500 characters. */
export function noteText(notes: string[]): string | undefined {
  return notes.length ? notes.join("; ").slice(0, 500) : undefined;
}

export async function runSource(source: Source, db: DatabaseSync, log = console.log): Promise<RunResult> {
  const missing = missingEnv(source);
  if (missing.length) {
    return { id: source.id, ok: false, count: 0, error: `not configured: ${missing.join("; ")}`, durationMs: 0, skipped: true };
  }
  const started = Date.now();
  const notes: string[] = [];
  let result: RunResult;
  try {
    const tag = (m: string) => `[${source.id}] ${m}`;
    const count = await withDeadline(
      source.run({
        db,
        log: (m) => log(tag(m)),
        note: (m) => {
          notes.push(m);
          log(tag(`note: ${m}`));
        },
      }),
    );
    result = { id: source.id, ok: true, count, error: noteText(notes), durationMs: Date.now() - started };
  } catch (err) {
    const error = errorText(err).slice(0, 500);
    // Cut short by the machine going to sleep: says nothing about the source, so nothing is recorded and it
    // stays due for the next tick.
    if (frozeSince(started, Date.now())) {
      return { id: source.id, ok: false, count: 0, error: `interrupted by sleep (${error})`, durationMs: Date.now() - started, skipped: true };
    }
    result = { id: source.id, ok: false, count: 0, error, durationMs: Date.now() - started };
  }
  const now = Date.now();
  // A good result stored for this source while it ran (`npm run fetch` in another terminal, the backfill script)
  // stands: the failure goes to the log only. On 30 November 2026 a brief run that had started before a backfill
  // failed after it and left the panel on "source error" beside the day's brief.
  const overtaken = !result.ok && (getStatus(db, source.id)?.last_ok ?? 0) > started;
  if (!overtaken) {
    db.prepare(
      `INSERT INTO source_status (source, ok, error, count, last_run, last_ok) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(source) DO UPDATE SET ok = excluded.ok, error = excluded.error, count = excluded.count,
         last_run = excluded.last_run, last_ok = COALESCE(excluded.last_ok, source_status.last_ok)`,
    ).run(source.id, result.ok ? 1 : 0, result.error ?? null, result.count, now, result.ok ? now : null);
  }
  db.prepare("INSERT INTO fetch_log (source, ok, count, error, duration_ms, at) VALUES (?, ?, ?, ?, ?, ?)").run(
    source.id,
    result.ok ? 1 : 0,
    result.count,
    result.error ?? null,
    result.durationMs,
    now,
  );
  // Keep the log bounded.
  db.prepare("DELETE FROM fetch_log WHERE at < ?").run(now - 7 * 24 * 3600_000);
  return result;
}
