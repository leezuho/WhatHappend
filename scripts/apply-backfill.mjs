// Writes a hand-prepared AI payload into the database for days when the AI provider is down:
// the daily brief (briefs), the weekly macro note (kv "macro:note") and the weekly tech note
// (kv "tech:note"), in the shapes lib/ai/*-shared.ts define. Plain Node, no tsx.
//
// Run it on the machine that runs the worker, so SQLite's WAL locking works between the two:
//
//   node scripts/apply-backfill.mjs data/backfill/2026-11-30.json [--dry-run] [--force]
//   node scripts/apply-backfill.mjs data/backfill/2026-11-30.json --undo
//
// It never replaces newer data: the brief is skipped when its day (or a later one) already has
// one, a note when the stored note is from the same or a later ISO week (--force overrides).
// What it replaces is saved beside the payload as *.undo.json; --undo puts that back, but only
// where the database still holds what this script wrote.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const has = (f) => args.includes(f);
if (!file) {
  console.error("Usage: node scripts/apply-backfill.mjs <payload.json> [--dry-run] [--force] | --undo");
  process.exit(1);
}
const dbPath = process.env.DB_PATH || path.join(process.cwd(), "data", "whathappend.db");
if (!existsSync(dbPath)) {
  console.error(`No database at ${dbPath} (run from the project root, or set DB_PATH).`);
  process.exit(1);
}
const undoFile = file.replace(/\.json$/, "") + ".undo.json";
const payload = JSON.parse(readFileSync(file, "utf8"));

const isText = (t) =>
  !!t && typeof t.headline === "string" && Array.isArray(t.watch) && Array.isArray(t.bullets) && t.bullets.every((b) => typeof b.title === "string" && typeof b.body === "string");
const isBrief = (b) => isText(b) && b.bullets.every((x) => Array.isArray(x.sources)) && typeof b.model === "string" && typeof b.headlineCount === "number";
const isNote = (n) => !!n && /^\d{4}-W\d{2}$/.test(n.week) && typeof n.hash === "string" && typeof n.model === "string" && typeof n.createdAt === "number" && isText(n.en) && isText(n.vi);
const { brief, macroNote, techNote } = payload;
if (brief && !(/^\d{4}-\d{2}-\d{2}$/.test(brief.date) && typeof brief.createdAt === "number" && isBrief(brief.en) && isBrief(brief.vi))) throw new Error("payload.brief has the wrong shape");
if (macroNote && !(isNote(macroNote) && macroNote.snapshot && typeof macroNote.snapshot === "object")) throw new Error("payload.macroNote has the wrong shape");
if (techNote && !isNote(techNote)) throw new Error("payload.techNote has the wrong shape");

const NOTES = [
  { source: "macronote", key: "macro:note", note: macroNote },
  { source: "technote", key: "tech:note", note: techNote },
].filter((n) => n.note);

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA busy_timeout = 5000");
const kvGet = db.prepare("SELECT value, updated_at FROM kv WHERE key = ?");
const kvSet = db.prepare("INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at");
const briefRows = db.prepare("SELECT date, lang, content, created_at FROM briefs WHERE date = ?");
const briefSet = db.prepare("INSERT OR REPLACE INTO briefs (date, lang, content, created_at) VALUES (?, ?, ?, ?)");
const statusGet = db.prepare("SELECT source, ok, error, count, last_run, last_ok FROM source_status WHERE source = ?");
const statusSet = db.prepare("INSERT OR REPLACE INTO source_status (source, ok, error, count, last_run, last_ok) VALUES (?, ?, ?, ?, ?, ?)");
const parse = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

function apply() {
  const now = Date.now();
  const undo = { appliedAt: now, briefs: null, kv: {}, status: [] };
  const done = [];
  // Mark the source healthy, as the runner does after a good run: the panel reads source_status for its "stale" label.
  const markOk = (source, count) => {
    const row = statusGet.get(source);
    if (row) undo.status.push({ ...row });
    statusSet.run(source, 1, null, count, now, now);
  };

  if (brief) {
    const rows = briefRows.all(brief.date);
    const { latest } = db.prepare("SELECT MAX(date) AS latest FROM briefs").get();
    if (latest && latest > brief.date && !has("--force")) console.log(`skip brief: a later brief (${latest}) exists`);
    else if (rows.length && !has("--force")) console.log(`skip brief: ${brief.date} already has one`);
    else {
      undo.briefs = rows.map((r) => ({ ...r }));
      for (const lang of ["en", "vi"]) briefSet.run(brief.date, lang, JSON.stringify(brief[lang]), brief.createdAt);
      markOk("brief", 2);
      done.push(`brief ${brief.date} (en, vi)`);
    }
  }
  for (const { source, key, note } of NOTES) {
    const row = kvGet.get(key);
    const stored = row?.value ? parse(row.value) : null;
    if (stored?.week >= note.week && !has("--force")) {
      console.log(`skip ${source}: the stored note is already from ${stored.week}`);
      continue;
    }
    undo.kv[key] = row ? { ...row } : null;
    kvSet.run(key, JSON.stringify(note), note.createdAt);
    markOk(source, 1);
    done.push(`${source} ${note.week} (replaces ${stored?.week ?? "nothing"})`);
  }
  return { undo, done };
}

function revert() {
  if (!existsSync(undoFile)) throw new Error(`nothing to undo: ${undoFile} not found`);
  const undo = JSON.parse(readFileSync(undoFile, "utf8"));
  const done = [];
  const restoreStatus = (source) => {
    const cur = statusGet.get(source);
    const old = undo.status.find((s) => s.source === source);
    // Only when the worker has not run the source since.
    if (old && cur && cur.last_run === undo.appliedAt) statusSet.run(old.source, old.ok, old.error, old.count, old.last_run, old.last_ok);
  };
  if (brief && undo.briefs) {
    const mine = briefRows.all(brief.date).filter((r) => r.created_at === brief.createdAt && parse(r.content)?.model === payload.model);
    if (mine.length) {
      for (const r of mine) db.prepare("DELETE FROM briefs WHERE date = ? AND lang = ?").run(r.date, r.lang);
      for (const r of undo.briefs) briefSet.run(r.date, r.lang, r.content, r.created_at);
      restoreStatus("brief");
      done.push(`brief ${brief.date}`);
    } else console.log("skip brief: the database no longer holds this payload's brief");
  }
  for (const { source, key, note } of NOTES) {
    if (!(key in undo.kv)) continue;
    const stored = parse(kvGet.get(key)?.value ?? "");
    if (stored?.createdAt !== note.createdAt || stored?.model !== note.model) {
      console.log(`skip ${source}: the database no longer holds this payload's note`);
      continue;
    }
    const old = undo.kv[key];
    if (old) kvSet.run(key, old.value, old.updated_at);
    else db.prepare("DELETE FROM kv WHERE key = ?").run(key);
    restoreStatus(source);
    done.push(source);
  }
  return { done };
}

db.exec("BEGIN IMMEDIATE");
try {
  const { undo, done } = has("--undo") ? revert() : apply();
  if (has("--dry-run")) {
    db.exec("ROLLBACK");
    console.log(done.length ? `dry run, would ${has("--undo") ? "restore" : "write"}: ${done.join("; ")}` : "dry run: nothing to do");
  } else {
    db.exec("COMMIT");
    // Keep the first undo file: a second run must not overwrite what the database held before the first.
    if (undo && done.length && !existsSync(undoFile)) writeFileSync(undoFile, JSON.stringify(undo));
    console.log(done.length ? `${has("--undo") ? "restored" : "wrote"}: ${done.join("; ")}` : "nothing to do");
  }
} catch (err) {
  db.exec("ROLLBACK");
  throw err;
} finally {
  db.close();
}
