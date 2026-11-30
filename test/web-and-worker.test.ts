import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openDb } from "@/lib/db";
import { fmtDelta, fmtSigned, fmtValue } from "@/lib/format";
import { SERIES } from "@/config/series";
import { isCrossOrigin } from "@/lib/same-origin";
import { acquireWorkerLock, refreshWorkerLock, releaseWorkerLock } from "@/worker/lock";
import { changedSince, importGraph } from "@/worker/code-watch";
import { workerHealth, type WorkerInfo } from "@/lib/worker-info";
import { SOURCE_META } from "@/config/sources";
import { getStatus, heartbeat, retryWait, runSource, withDeadline } from "@/lib/sources/runner";
import type { Source } from "@/lib/sources/types";

// ---------------------------------------------------------------- same-origin guard

const post = (headers: Record<string, string>) => new Request("http://127.0.0.1:3000/api/brief", { method: "POST", headers });

test("isCrossOrigin: Sec-Fetch-Site decides when the browser sends it", () => {
  assert.equal(isCrossOrigin(post({ "sec-fetch-site": "same-origin" })), false);
  assert.equal(isCrossOrigin(post({ "sec-fetch-site": "none" })), false);
  assert.equal(isCrossOrigin(post({ "sec-fetch-site": "same-site" })), true, "another port on localhost");
  assert.equal(isCrossOrigin(post({ "sec-fetch-site": "cross-site" })), true);
});

test("isCrossOrigin: falls back to Origin vs Host, and lets header-less clients through", () => {
  assert.equal(isCrossOrigin(post({})), false, "curl");
  assert.equal(isCrossOrigin(post({ origin: "http://localhost:3000", host: "localhost:3000" })), false);
  assert.equal(isCrossOrigin(post({ origin: "https://evil.example", host: "localhost:3000" })), true);
  assert.equal(isCrossOrigin(post({ origin: "http://localhost:5173", host: "localhost:3000" })), true);
});

// ---------------------------------------------------------------- worker lock

const STALE = 60_000;
const holderRow = (db: ReturnType<typeof openDb>, pid: number, host: string, ageMs = 0) =>
  db.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('worker:lock', ?, ?)").run(JSON.stringify({ pid, host }), Date.now() - ageMs);

test("worker lock: first worker takes it, a live second one is refused", () => {
  const db = openDb(":memory:");
  assert.deepEqual(acquireWorkerLock(db, STALE), { ok: true });
  assert.equal(refreshWorkerLock(db), true);

  holderRow(db, process.ppid, hostname()); // a live process on this machine
  const r = acquireWorkerLock(db, STALE);
  assert.equal(r.ok, false);
  assert.equal(refreshWorkerLock(db), false, "the original holder notices it lost the lock");
});

test("worker lock: taken over from a dead process, a stale heartbeat, or our own reused pid", () => {
  const db = openDb(":memory:");
  holderRow(db, 999_999, hostname());
  assert.equal(acquireWorkerLock(db, STALE).ok, true, "pid no longer exists");
  holderRow(db, 4242, "other-host", 2 * STALE);
  assert.equal(acquireWorkerLock(db, STALE).ok, true, "heartbeat too old");
  holderRow(db, process.pid, hostname());
  assert.equal(acquireWorkerLock(db, STALE).ok, true, "a crashed predecessor with our pid");
});

test("worker lock: a fresh lock on another host is respected; release only removes our own", () => {
  const db = openDb(":memory:");
  holderRow(db, 4242, "other-host");
  assert.equal(acquireWorkerLock(db, STALE).ok, false);
  releaseWorkerLock(db);
  const row = db.prepare("SELECT value FROM kv WHERE key = 'worker:lock'").get() as { value: string } | undefined;
  assert.equal(row?.value, JSON.stringify({ pid: 4242, host: "other-host" }));
});

// ---------------------------------------------------------------- worker self-report

test("importGraph: follows runtime imports through @/ and relative paths, skips type-only ones and packages", () => {
  const root = mkdtempSync(path.join(tmpdir(), "wh-graph-"));
  try {
    mkdirSync(path.join(root, "lib/db"), { recursive: true });
    const files: Record<string, string> = {
      "main.ts": [
        'import { a } from "./a";',
        'import type { T } from "./typesOnly";',
        'export type { U } from "./typesOnly2";',
        "import {\n  type V,\n  b,\n} from '@/b';",
        'export * from "./c";',
        'import "./side.json";',
        'const lazy = () => import("./lazy");',
        'import { z } from "zod";',
        'import { readFileSync } from "node:fs";',
        'import { db } from "@/lib/db";',
      ].join("\n"),
      "a.ts": 'import { b } from "./b";\nexport const a = b;',
      "b.ts": "export const b = 1;",
      "c.ts": "export const c = 1;",
      "lazy.ts": "export default 1;",
      "side.json": "{}",
      "typesOnly.ts": "export type T = 1;",
      "typesOnly2.ts": "export type U = 1;",
      "lib/db/index.ts": "export const db = 1;",
      "unused.ts": "export const u = 1;",
    };
    for (const [f, text] of Object.entries(files)) writeFileSync(path.join(root, f), text);
    assert.deepEqual(importGraph("main.ts", root), ["a.ts", "b.ts", "c.ts", "lazy.ts", "lib/db/index.ts", "main.ts", "side.json"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("importGraph: the real worker reaches every fetcher but no web-only module", () => {
  const files = importGraph("worker/index.ts", process.cwd());
  for (const f of ["lib/sources/index.ts", "lib/sources/coingecko.ts", "lib/ai/technote.ts", "config/sources.ts", "worker/lock.ts"]) assert.ok(files.includes(f), f);
  for (const f of ["lib/queries.ts", "lib/queries-macro.ts", "components/TopBar.tsx"]) assert.ok(!files.includes(f), f);
});

test("changedSince: files edited after the start, newest first; a deleted file counts as changed", () => {
  const root = mkdtempSync(path.join(tmpdir(), "wh-mtime-"));
  try {
    const start = Date.now() - 60_000;
    const at = (f: string, ms: number) => {
      writeFileSync(path.join(root, f), "x");
      utimesSync(path.join(root, f), ms / 1000, ms / 1000);
    };
    at("old.ts", start - 1000);
    at("edited.ts", start + 1000);
    at("newer.ts", start + 5000);
    const r = changedSince(["old.ts", "edited.ts", "newer.ts", "gone.ts"], root, start);
    assert.deepEqual(r.changed, ["gone.ts", "newer.ts", "edited.ts"]);
    assert.ok(r.changedAt! > start + 5000);
    assert.deepEqual(changedSince(["old.ts"], root, start), { changed: [], changedAt: null });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("workerHealth: down, started before self-reporting, missing sources, edited code, ok", () => {
  const now = Date.UTC(2026, 10, 11, 3);
  const known = ["yahoo", "fred", "technote"];
  const lock = { value: JSON.stringify({ pid: 42, host: "h" }), updated_at: now - 10_000 };
  const info = (over: Partial<WorkerInfo> = {}) => JSON.stringify({ pid: 42, startedAt: now - 3_600_000, sources: known, files: 100, changed: [], changedAt: null, ...over });

  assert.deepEqual(workerHealth(undefined, info(), known, now - 600_000, now), { state: "down", lastSeen: now - 600_000 });
  assert.deepEqual(workerHealth({ ...lock, updated_at: now - 300_000 }, info(), known, null, now), { state: "down", lastSeen: now - 300_000 });
  assert.deepEqual(workerHealth(undefined, null, known, null, now), { state: "down", lastSeen: null });

  const legacy = { state: "outdated", startedAt: null, unknown: [], changed: [] };
  assert.deepEqual(workerHealth(lock, null, known, null, now), legacy, "the worker of 2026-11-10 never wrote worker:info");
  assert.deepEqual(workerHealth(lock, info({ pid: 7 }), known, null, now), legacy, "a report left by an earlier worker");

  const old = workerHealth(lock, info({ sources: ["yahoo", "fred"] }), known, null, now);
  assert.deepEqual(old, { state: "outdated", startedAt: now - 3_600_000, unknown: ["technote"], changed: [] });
  const edited = workerHealth(lock, info({ changed: ["lib/sources/coingecko.ts"], changedAt: now - 60_000 }), known, null, now);
  assert.deepEqual(edited, { state: "outdated", startedAt: now - 3_600_000, unknown: [], changed: ["lib/sources/coingecko.ts"] });

  assert.deepEqual(workerHealth(lock, info({ sources: [...known, "retired"] }), known, null, now), { state: "ok", startedAt: now - 3_600_000 });
});

test("workerHealth: every SOURCE_META id is registered with the worker", async () => {
  const { sources } = await import("@/lib/sources");
  const ids = new Set<string>(sources.map((s) => s.id));
  assert.deepEqual(Object.keys(SOURCE_META).filter((id) => !ids.has(id)), [], "a source the web expects but the worker never schedules");
});

// ---------------------------------------------------------------- retry after a failure

test("retryWait: a server's error waits a quarter of the interval; no answer at all is retried from a minute, doubling", () => {
  const db = openDb(":memory:");
  const H = 3600_000;
  const daily = { id: "gprc" as const, intervalMs: 24 * H };
  const status = (error: string) => ({ source: "gprc", ok: 0, error, count: 0, last_run: 0, last_ok: null });
  const log = db.prepare("INSERT INTO fetch_log (source, ok, count, error, duration_ms, at) VALUES ('gprc', ?, 0, NULL, 0, ?)");
  log.run(1, 1000);
  assert.equal(retryWait(daily, status("HTTP 403 for https://example.test/x"), db), 6 * H);
  assert.equal(retryWait(daily, status("Unexpected response shape from example.test: rows: expected array"), db), 6 * H);

  const offline = status("fetch failed: getaddrinfo ENOTFOUND example.test (example.test)");
  log.run(0, 2000);
  assert.equal(retryWait(daily, offline, db), 60_000, "first failure since the last good run");
  log.run(0, 3000);
  log.run(0, 4000);
  assert.equal(retryWait(daily, offline, db), 4 * 60_000, "third in a row");
  for (let i = 0; i < 20; i++) log.run(0, 5000 + i);
  assert.equal(retryWait(daily, offline, db), 6 * H, "never past the quarter interval");
  assert.equal(retryWait(daily, status("The operation was aborted due to timeout (example.test)"), db), 6 * H);
  assert.equal(retryWait({ id: "yahoo", intervalMs: 3 * 60_000 }, { ...offline, source: "yahoo" }, db), 60_000, "a 3-minute source keeps its one-minute floor");
  assert.equal(retryWait({ id: "calendar", intervalMs: H }, status("HTTP 429 for https://example.test/week.json"), db), H, "told to slow down: the full interval");
  db.close();
});

test("withDeadline: the run's own result or error in time, an error once the deadline passes", async () => {
  assert.equal(await withDeadline(Promise.resolve(3), 50), 3);
  await assert.rejects(withDeadline(Promise.reject(new Error("boom")), 50), /boom/);
  await assert.rejects(withDeadline(new Promise(() => {}), 20), /no result after 0 minutes/);
});

test("runSource: a failure is recorded, unless the machine slept during the run or a newer good result is stored", async () => {
  const db = openDb(":memory:");
  const source = (run: Source["run"]): Source => ({ id: "gprc", intervalMs: 1000, run });
  const quiet = () => {};
  const logged = () => (db.prepare("SELECT COUNT(*) AS n FROM fetch_log").get() as { n: number }).n;

  assert.equal((await runSource(source(async () => 5), db, quiet)).ok, true);
  const failed = await runSource(source(async () => { throw new Error("boom"); }), db, quiet);
  assert.deepEqual([failed.ok, failed.skipped, getStatus(db, "gprc")!.ok, getStatus(db, "gprc")!.error, logged()], [false, undefined, 0, "boom", 2]);
  assert.equal((await runSource(source(async () => 5), db, quiet)).ok, true);

  // The last tick was ten minutes ago: the process has just thawed and no tick has seen it yet.
  heartbeat(Date.now() - 10 * 60_000);
  const cut = await runSource(source(async () => { throw new TypeError("fetch failed"); }), db, quiet);
  assert.equal(cut.skipped, true);
  assert.match(cut.error!, /^interrupted by sleep \(fetch failed\)$/);
  assert.deepEqual([getStatus(db, "gprc")!.ok, logged()], [1, 3], "nothing recorded: the source stays as it was, and due");
  // The next tick notices the gap; a run that began before it and fails after it was cut short as well.
  let midRun = 0;
  const late = await runSource(
    source(async () => {
      await new Promise((done) => setTimeout(done, 5));
      midRun = heartbeat();
      throw new TypeError("fetch failed");
    }),
    db,
    quiet,
  );
  assert.ok(midRun >= 10 * 60_000 - 1000 && late.skipped);
  // Awake again: failures count.
  heartbeat();
  assert.equal((await runSource(source(async () => { throw new Error("boom"); }), db, quiet)).skipped, undefined);
  assert.equal(getStatus(db, "gprc")!.ok, 0);

  // A good result stored by another process while this run was under way is not overwritten by its failure.
  const overtaken = await runSource(
    source(async () => {
      db.prepare("UPDATE source_status SET ok = 1, error = NULL, last_ok = ? WHERE source = 'gprc'").run(Date.now() + 5);
      throw new Error("503");
    }),
    db,
    quiet,
  );
  assert.deepEqual([overtaken.ok, getStatus(db, "gprc")!.ok, getStatus(db, "gprc")!.error], [false, 1, null]);
  db.close();
});

// ---------------------------------------------------------------- formatting

test("format: signed values, basis points for yields, units", () => {
  assert.equal(fmtSigned(-1.5, "en", 1), "−1.5");
  assert.equal(fmtSigned(0, "en", 1), "±0.0");
  const tile = { value: 4.31, change: 0.052, changePct: null, ts: 0, spark: [] };
  assert.equal(fmtDelta(SERIES.us10y, tile, "en"), "+5 bp");
  assert.equal(fmtValue(SERIES.us10y, 4.31, "en"), "4.31%");
  assert.equal(fmtValue(SERIES.us10y, 4.31, "vi"), "4,31%");
});
