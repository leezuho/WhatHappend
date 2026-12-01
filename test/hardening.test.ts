import assert from "node:assert/strict";
import { test } from "node:test";
import { SERIES } from "@/config/series";
import { openDb } from "@/lib/db";
import { calendarRunway } from "@/lib/data/calendar";
import { logChanges, stateOf, type Change, type Observed } from "@/lib/data/changes";
import { statusChecks } from "@/lib/data/alerts";
import { lastPerDay, tileOf } from "@/lib/data/series";
import { lastStatuses, statusOf } from "@/lib/data/themes";
import type { ServiceStatus } from "@/lib/sources/cloudstatus";
import { eventTs } from "@/lib/sources/gdacs";
import { runSource } from "@/lib/sources/runner";
import { mergeGold, type GoldQuote } from "@/lib/sources/sjc";
import { nonEmpty, replaceItems, upsertSeries } from "@/lib/sources/store";
import type { Source } from "@/lib/sources/types";
import { quoteFromBars, requestedSymbol, sessionBars, sessionChange } from "@/lib/sources/yahoo";

// Fixes from the TODO list of the 2026-11-30 code review, done on 2026-12-01.

const H = 3_600_000;
const DAY = 24 * H;

// ---------------------------------------------------------------- runner notes

test("runSource: a good run's notes are stored in source_status.error while ok stays 1", async () => {
  const db = openDb(":memory:");
  const source = (notes: string[]): Source => ({
    id: "fred",
    intervalMs: H,
    async run({ note }) {
      for (const n of notes) note(n);
      return 3;
    },
  });
  const r = await runSource(source(["missing 2 of 62: SP500, DFF"]), db, () => {});
  assert.deepEqual([r.ok, r.error], [true, "missing 2 of 62: SP500, DFF"]);
  const row = db.prepare("SELECT ok, error, last_ok FROM source_status WHERE source = 'fred'").get() as { ok: number; error: string | null; last_ok: number };
  assert.deepEqual([row.ok, row.error], [1, "missing 2 of 62: SP500, DFF"]);
  await runSource(source([]), db, () => {});
  const clean = db.prepare("SELECT ok, error FROM source_status WHERE source = 'fred'").get() as { ok: number; error: string | null };
  assert.deepEqual([clean.ok, clean.error], [1, null], "a clean run clears the note");
});

test("nonEmpty: an empty answer from a feed that always has entries fails instead of emptying the list", () => {
  assert.deepEqual(nonEmpty([1], "x"), [1]);
  assert.throws(() => nonEmpty([], "HN front page"), /HN front page: empty list; kept the previous one/);
});

// ---------------------------------------------------------------- gold

test("mergeGold: the PNJ fallback is laid over the stored list; a full list replaces it; old rows go after a day", () => {
  const now = Date.UTC(2026, 10, 30, 10);
  const q = (code: string, at: number, source = "vang.today"): GoldQuote => ({ code, name: code, buy: 1, sell: 2, changeSell: null, source, at });
  const old = [q("SJL1L10", now - 2 * H), q("SJ9999", now - 2 * H), q("DOHNL", now - 2 * H), q("BTSJC", now - 30 * H)];
  const pnj = [q("SJL1L10", now, "PNJ"), q("PNJ24K", now, "PNJ")];
  assert.deepEqual(
    mergeGold(pnj, old, true, now).map((g) => [g.code, g.source]),
    [
      ["SJL1L10", "PNJ"],
      ["PNJ24K", "PNJ"],
      ["SJ9999", "vang.today"],
      ["DOHNL", "vang.today"],
    ],
    "BTSJC is over a day old",
  );
  const full = old.map((g) => ({ ...g, at: now }));
  assert.deepEqual(mergeGold(full, pnj, false, now), full, "the main source replaces the list (PNJ24K drops out)");
  assert.equal(mergeGold(pnj, [{ ...old[1], at: undefined }], true, now).length, 2, "rows stored before `at` existed are not kept");
});

test("intraday series: SJC gold read as the last price of each Hanoi day", () => {
  const db = openDb(":memory:");
  const day = Date.UTC(2026, 10, 30); // 07:00 in Hanoi
  const pts = [
    { ts: day - 2 * H, value: 150e6 }, // 05:00 Hanoi, 30 Nov
    { ts: day + 2 * H, value: 152e6 }, // 09:00 Hanoi, 30 Nov
    { ts: day + 10 * H, value: 153e6 }, // 17:00 Hanoi, 30 Nov
    { ts: day + 18 * H, value: 153e6 }, // 01:00 Hanoi, 1 Dec
    { ts: day + 20 * H, value: 151.47e6 }, // 03:00 Hanoi, 1 Dec
  ];
  assert.deepEqual(lastPerDay(pts), [
    { ts: day, value: 153e6 },
    { ts: day + DAY, value: 151.47e6 },
  ]);
  upsertSeries(db, SERIES.sjcGold.id, "sjc", pts);
  const t = tileOf(db, "sjcGold", day + 21 * H)!;
  assert.equal(t.value, 151.47);
  assert.ok(Math.abs(t.changePct! - -1) < 1e-9, "against yesterday's last price, not the hour before");
  assert.equal(t.spark.length, 2);
});

// ---------------------------------------------------------------- yahoo

test("requestedSymbol: Yahoo's USD-prefixed alias maps back to the symbol asked for", () => {
  const wanted = new Set(["INR=X", "USDVND=X", "^VIX"]);
  assert.equal(requestedSymbol("INR=X", wanted), "INR=X");
  assert.equal(requestedSymbol("USDINR=X", wanted), "INR=X");
  assert.equal(requestedSymbol("USDVND=X", wanted), "USDVND=X", "asked for as such");
  assert.equal(requestedSymbol("USDJPY=X", wanted), null, "not asked for");
});

test("sessionChange: a change that does not lead back to the previous close is recomputed from it", () => {
  const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-9;
  // ^VIX on 2026-12-01 at 05:20 UTC: −23.81 and −52% for a price of 21.96 against a previous close of 23.81.
  const vix = sessionChange(21.96, -23.81, -52.0, 23.81);
  assert.ok(near(vix.change, 21.96 - 23.81) && near(vix.changePct, ((21.96 - 23.81) / 23.81) * 100), JSON.stringify(vix));
  // The same quote five minutes later, as Yahoo normally gives it: kept.
  const ok = sessionChange(21.96, -1.8500004, -7.769846, 23.81);
  assert.ok(near(ok.change, -1.8500004) && near(ok.changePct, (-1.8500004 / 23.81) * 100));
  // No previous close: Yahoo's change is kept unless it implies a base of 0 or less.
  assert.deepEqual(sessionChange(4.923, -0.013, -0.26, undefined), { change: -0.013, changePct: -0.26 });
  assert.deepEqual(sessionChange(21.96, -23.81, -52, null), { change: -23.81, changePct: -52 }, "nothing to check it against");
  assert.deepEqual(sessionChange(10, 10, 100, 0), { change: null, changePct: null }, "a previous close of 0 is no close, and 10 − 10 is no base");
  assert.deepEqual(sessionChange(10, undefined, undefined, undefined), { change: null, changePct: null });
});

test("sessionBars: weekend stubs dropped except for crypto; quoteFromBars from the last two closes", () => {
  const bar = (iso: string, close: number | null) => ({ date: new Date(`${iso}T05:00:00Z`), close });
  const bars = [bar("2026-11-20", 3515.4), bar("2026-11-22", 3610.7), bar("2026-11-23", 3651.4), bar("2026-11-24", null), bar("2026-11-25", 0)];
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  assert.deepEqual(sessionBars(bars, "America/New_York", false), [
    { ts: day("2026-11-20"), value: 3515.4 },
    { ts: day("2026-11-23"), value: 3651.4 },
  ]);
  assert.equal(sessionBars(bars, "UTC", true).length, 3, "crypto keeps Sunday");
  const q = quoteFromBars("yahoo:KC=F", [
    { ts: day("2026-11-26"), value: 275 },
    { ts: day("2026-11-27"), value: 280.5 },
  ])!;
  assert.deepEqual([q.price, q.change, q.ts, q.marketState], [280.5, 5.5, day("2026-11-27"), "CLOSED"]);
  assert.ok(Math.abs(q.changePct! - 2) < 1e-9);
  assert.equal(quoteFromBars("x", []), null);
});

// ---------------------------------------------------------------- events

test("eventTs: an event's latest episode, not its start; a future end date is ignored", () => {
  const now = Date.UTC(2026, 10, 30, 6);
  assert.equal(eventTs("2022-09-21T00:00:00", "2026-11-28T00:00:00", now), Date.UTC(2026, 10, 28));
  assert.equal(eventTs("2026-11-29T00:00:00", "2027-01-15T00:00:00", now), Date.UTC(2026, 10, 29));
  assert.equal(eventTs("2026-11-29T06:00:00", null, now), Date.UTC(2026, 10, 29, 6));
  assert.equal(eventTs(null, null, now), now);
});

// ---------------------------------------------------------------- themes and the change log

test("statusOf: a theme heats at +0.5 and stays heating until it falls under +0.35", () => {
  assert.equal(statusOf(0.45), "steady");
  assert.equal(statusOf(0.45, "heating"), "heating");
  assert.equal(statusOf(0.34, "heating"), "steady");
  assert.equal(statusOf(-0.4998, "cooling"), "cooling", "18 November 2026: energy no longer flips at −0.4998");
  assert.equal(statusOf(-0.4998, "steady"), "steady");
  assert.equal(statusOf(0.6, "cooling"), "heating");
  assert.equal(statusOf(null, "heating"), "unknown");
});

test("lastStatuses: the theme statuses the worker saved on its last run", () => {
  const db = openDb(":memory:");
  assert.deepEqual(lastStatuses(db), {});
  db.prepare("INSERT INTO kv (key, value, updated_at) VALUES ('changes:state', ?, 0)").run(JSON.stringify({ regime: "neutral", themes: { energy: "cooling" } }));
  assert.deepEqual(lastStatuses(db), { energy: "cooling" });
});

test("stateOf: an unknown reading keeps the last known state, so neutral → unknown → risk-off is still a change", () => {
  const o = (regime: Observed["regime"]["regime"], ai: Observed["themes"][string]["status"]): Observed => ({
    regime: { regime, score: null },
    themes: { ai: { status: ai, heat: null } },
    alerts: {},
    moves: {},
    releases: {},
    kev: {},
  });
  const first = stateOf(o("neutral", "cooling"));
  const second = stateOf(o("unknown", "unknown"), first);
  assert.deepEqual([second.regime, second.themes.ai], ["neutral", "cooling"]);
  assert.deepEqual([stateOf(o("risk-off", "steady"), second).regime, stateOf(o("risk-off", "steady"), second).themes.ai], ["risk-off", "steady"]);
});

test("logChanges: a theme is compared with its own latest row, so A → B → A → B within a day ends on B", () => {
  const db = openDb(":memory:");
  const now = Date.UTC(2026, 10, 18, 3);
  const theme = (from: "steady" | "cooling", to: "steady" | "cooling"): Change => ({ key: `energy:${to}`, data: { kind: "theme", id: "energy", from, to, heat: null } });
  assert.equal(logChanges(db, [theme("steady", "cooling")], now), 1);
  assert.equal(logChanges(db, [theme("cooling", "cooling")], now + H), 0, "same state again: a repeat");
  assert.equal(logChanges(db, [theme("cooling", "steady")], now + 2 * H), 1);
  assert.equal(logChanges(db, [theme("steady", "cooling")], now + 3 * H), 1, "used to be dropped as a repeat of the first row");
  const regime = (to: "neutral" | "risk-off"): Change => ({ key: to, data: { kind: "regime", from: to === "neutral" ? "risk-off" : "neutral", to, score: null } });
  assert.equal(logChanges(db, [regime("risk-off")], now), 1);
  assert.equal(logChanges(db, [regime("neutral")], now + H), 1);
  assert.equal(logChanges(db, [regime("risk-off")], now + 2 * H), 1);
  assert.equal(logChanges(db, [regime("risk-off")], now + 3 * H), 0);
});

// ---------------------------------------------------------------- calendars, alerts

test("calendarRunway: a hand-kept list ending within the window is named with its file", () => {
  const lines = calendarRunway(Date.UTC(2026, 10, 30));
  assert.ok(lines.some((l) => /^Bank Indonesia meetings end 2026-12-16 \(config\/central-banks\.ts\)$/.test(l)), lines.join("\n"));
  assert.ok(!lines.some((l) => l.startsWith("ECB")), "the ECB's list runs through 2027");
  assert.ok(calendarRunway(Date.UTC(2027, 10, 15)).some((l) => /Vietnam market holidays end with 2027/.test(l)));
});

test("statusChecks: an incident keeps its key when its regions change", () => {
  const db = openDb(":memory:");
  const now = Date.now();
  const page = (where: string): ServiceStatus => ({
    level: "major",
    description: null,
    incidents: [{ title: "EC2 outage", impact: "major", status: null, since: now - 5 * H, where, url: null }],
  });
  replaceItems(db, "status", [{ id: "aws", title: "aws", data: page("Bahrain") }]);
  const before = statusChecks(db, now, "en")[0].checks[0].key;
  replaceItems(db, "status", [{ id: "aws", title: "aws", data: page("Bahrain, UAE") }]);
  assert.equal(statusChecks(db, now, "en")[0].checks[0].key, before);
});

// ---------------------------------------------------------------- VN-Index valuation

test("ratioPoints: VNDirect's rows for one ratio, oldest first; a value out of range fails", async () => {
  const { ratioPoints } = await import("@/lib/sources/vnvalue");
  const row = (reportDate: string, ratioCode: string, value: number, code = "VNINDEX") => ({ code, reportDate, ratioCode, value });
  const rows = [row("2026-11-30", "PRICE_TO_EARNINGS", 10.39), row("2026-11-27", "PRICE_TO_EARNINGS", 10.39), row("2026-11-30", "PRICE_TO_BOOK", 1.77), row("2026-11-30", "PRICE_TO_EARNINGS", 99, "HNX")];
  assert.deepEqual(ratioPoints(rows, "PRICE_TO_EARNINGS", 3, 60).map((p) => new Date(p.ts).toISOString().slice(0, 10)), ["2026-11-27", "2026-11-30"]);
  assert.throws(() => ratioPoints([row("2026-11-30", "PRICE_TO_BOOK", 177)], "PRICE_TO_BOOK", 0.3, 10), /outside/);
});

test("historyRank: share of earlier days below the latest reading; needs a year of days", async () => {
  const { historyRank } = await import("@/lib/data/vietnam");
  const db = openDb(":memory:");
  upsertSeries(db, "vnd:PE:VNINDEX", "test", Array.from({ length: 100 }, (_, i) => ({ ts: i * DAY, value: i })));
  assert.equal(historyRank(db, "vnd:PE:VNINDEX"), null);
  upsertSeries(db, "vnd:PE:VNINDEX", "test", Array.from({ length: 300 }, (_, i) => ({ ts: i * DAY, value: i % 100 })));
  const r = historyRank(db, "vnd:PE:VNINDEX")!;
  // Last value 99 (day 299); of the 299 earlier days, 297 are below it: all but the two earlier 99s.
  assert.ok(Math.abs(r.pct - (297 / 299) * 100) < 1e-9, String(r.pct));
  assert.equal(r.n, 300);
});

// ---------------------------------------------------------------- what beat a bank deposit

test("savings12m: Vietcombank's 12-month VND savings row; null rows and missing tenors are not a rate", async () => {
  const { savings12m } = await import("@/lib/sources/vcb");
  const r = (tenorType: string, tenor: string, currencyCode: string, rates: number | null) => ({ tenorType, tenor, currencyCode, rates });
  assert.equal(savings12m([r("Savings", "12-months", "USD", null), r("Online", "12-months", "VND", 0.06), r("Savings", "12-months", "VND", 0.054)]), 5.4);
  assert.equal(savings12m([r("Savings", "12-months", "VND", null)]), null);
  assert.throws(() => savings12m([r("Savings", "12-months", "VND", 5.4)]), /not plausible/, "a percent where a fraction was expected");
});

test("assetClassRowsVnd: dollar assets in dong, the dollar index swapped for USD/VND, a deposit accrued since 1 January", async () => {
  const { assetClassRowsVnd, inDong, savingsYtd } = await import("@/lib/data/markets");
  const db = openDb(":memory:");
  const now = Date.UTC(2026, 6, 2, 12); // 182.5 days into 2026
  const lastYear = Date.UTC(2025, 11, 31);
  const series = (id: string, start: number, end: number) =>
    upsertSeries(db, id, "test", [
      { ts: lastYear, value: start },
      { ts: Date.UTC(2026, 6, 1), value: end },
    ]);
  series("yahoo:USDVND=X", 25000, 26000); // +4%
  series("yahoo:^GSPC", 5000, 5500); // +10% in dollars
  series("vn:VNINDEX", 1200, 1260); // +5% in dong
  series("yahoo:DX-Y.NYB", 100, 90);
  assert.ok(Math.abs(inDong(10, 4) - 14.4) < 1e-9);
  assert.equal(savingsYtd(db, now), null, "no rate stored");
  upsertSeries(db, "vcb:SAVE_12M", "vcb", [{ ts: Date.UTC(2026, 5, 1), value: 5 }]);
  const s = savingsYtd(db, now)!;
  assert.deepEqual([s.rate, s.fromYearStart], [5, false]);
  assert.ok(Math.abs(s.ytd - (5 * 182.5) / 365) < 1e-9);
  const v = assetClassRowsVnd(db, "en", now)!;
  const ytd = (name: string) => v.rows.find((r) => r.name.startsWith(name))?.ytd;
  assert.ok(Math.abs(ytd("US stocks")! - 14.4) < 1e-9);
  assert.ok(Math.abs(ytd("VN-Index")! - 5) < 1e-9, "already in dong");
  assert.ok(Math.abs(ytd("US dollar (USD/VND)")! - 4) < 1e-9, "the dollar itself, not the DXY");
  upsertSeries(db, "vcb:SAVE_12M", "vcb", [{ ts: Date.UTC(2025, 11, 20), value: 4.8 }]);
  assert.deepEqual([savingsYtd(db, now)!.rate, savingsYtd(db, now)!.fromYearStart], [4.8, true], "the rate in force on 1 January wins");
});

test("vnMarketDates: FTSE's inclusion tranches on their official effective Mondays", async () => {
  const { vnMarketDates } = await import("@/lib/data/vietnam");
  const ftse = vnMarketDates(Date.UTC(2027, 0, 1), Date.UTC(2027, 11, 31)).filter((d) => d.kind === "ftse");
  assert.deepEqual(
    ftse.map((d) => [new Date(d.ts).toISOString().slice(0, 10), new Date(d.ts).getUTCDay(), d.ftse?.added, d.ftse?.total]),
    [
      ["2027-03-22", 1, 20, 30],
      ["2027-06-21", 1, 35, 65],
      ["2027-09-20", 1, 35, 100],
    ],
  );
});
