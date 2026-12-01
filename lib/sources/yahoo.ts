import YahooFinance from "yahoo-finance2";
import { SOURCE_META } from "@/config/sources";
import { YAHOO_SYMBOLS } from "@/config/series";
import { TECH_SYMBOLS } from "@/config/tech";
import { getLastPoints } from "@/lib/data/series";
import { replaceItems, upsertQuotes, upsertSeries, type QuoteRow } from "./store";
import type { Source } from "./types";

// Quotes for every Yahoo symbol each run (one batched call); daily history at
// most hourly. A symbol with little stored history gets a ~14-month backfill:
// a year of 1-year charts, and the 21-session dollar change and 200-session S&P
// average the risk regime reads (its ten-year VIX and S&P history come from FRED).

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
const HISTORY_EVERY = 60 * 60_000;
const BACKFILL_DAYS = 430;
const DAY = 24 * 3600_000;
const TECH = new Set(TECH_SYMBOLS);

export interface TechCap {
  /** In the listing's own currency. */
  cap: number;
  currency: string | null;
}

/** Calendar date of a bar in the exchange's own timezone, as midnight UTC. */
function barDay(date: Date, tz: string | undefined): number {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC" }).format(date);
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * A price Yahoo really has. Exactly 0 is a placeholder, not a price: on 30 November 2026 the 10-year yield (^TNX)
 * was stored as 0 for a while (the change the log kept, −4.848, is the previous close to the digit), and the
 * "What's new" strip reported a session move of −485 bp, 109 times the usual.
 */
const isPrice = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v !== 0;

/**
 * The session's change, checked against the previous close. Yahoo's `regularMarketChange` is price − previous close,
 * except when it is not: on 1 December 2026 from 05:20 to 05:25 UTC it gave ^VIX a change of −23.81 (the previous
 * close to the digit, as if the price were 0) and −52%, while the price (21.96) and the previous close (23.81) were
 * right. The same window had left seven `vix:day:-` rows of −44% to −53% in the change log from 12 to 27 November.
 * A change that does not lead back to the previous close is recomputed from it; without a previous close to check
 * against, a change that implies a base of 0 or less is dropped.
 */
export function sessionChange(price: number, change: unknown, changePct: unknown, prevClose: unknown): { change: number | null; changePct: number | null } {
  const given = typeof change === "number" && Number.isFinite(change) ? change : null;
  if (isPrice(prevClose)) {
    const fits = given !== null && Math.abs(price - given - prevClose) <= Math.abs(prevClose) * 1e-3;
    const c = fits ? given : price - prevClose;
    return { change: c, changePct: (c / prevClose) * 100 };
  }
  if (given === null || price - given <= 0) return { change: null, changePct: null };
  return { change: given, changePct: typeof changePct === "number" && Number.isFinite(changePct) ? changePct : (given / (price - given)) * 100 };
}

/**
 * The symbol we asked for, for a quote Yahoo returned. It sometimes answers "INR=X" as "USDINR=X" (the same pair):
 * stored under the name it gave, the quote we read went stale, and INR=X was "missing" 158 times from 17 to 30
 * November 2026 while yahoo:USDINR=X and ten other such rows piled up. Null for a symbol we did not ask for.
 */
export function requestedSymbol(symbol: string, wanted: ReadonlySet<string>): string | null {
  if (wanted.has(symbol)) return symbol;
  const pair = /^USD([A-Z]{3})=X$/.exec(symbol);
  return pair && wanted.has(`${pair[1]}=X`) ? `${pair[1]}=X` : null;
}

/**
 * Daily bars to store. Futures and currencies trade from Sunday evening, and Yahoo keeps a bar dated Sunday (or
 * Saturday) for that stub of a session: gold on Sunday 22 November 2026 was 3,610.7 between Friday's 3,515.4 and
 * Monday's 3,651.4. It became the base of "1 week" on Sundays and a session of its own in the DXY gauge. Only
 * crypto trades on the weekend.
 */
export function sessionBars(bars: { date: Date; close?: number | null }[], tz: string | undefined, crypto: boolean): { ts: number; value: number }[] {
  return bars.flatMap((b) => {
    if (!isPrice(b.close)) return [];
    const ts = barDay(b.date, tz);
    const weekday = new Date(ts).getUTCDay();
    return crypto || (weekday !== 0 && weekday !== 6) ? [{ ts, value: b.close }] : [];
  });
}

/**
 * A quote built from the last two daily bars, for a symbol whose stored quote is a day old and older than its newest bar: Yahoo's
 * quote for coffee (KC=F) sat 115 hours old in late November 2026 while the daily history had the newer sessions.
 */
export function quoteFromBars(seriesId: string, points: { ts: number; value: number }[]): QuoteRow | null {
  const last = points.at(-1);
  if (!last) return null;
  const prev = points.at(-2);
  return {
    seriesId,
    price: last.value,
    change: prev ? last.value - prev.value : null,
    changePct: prev && prev.value ? (last.value / prev.value - 1) * 100 : null,
    marketState: "CLOSED",
    ts: last.ts,
  };
}

export const yahoo: Source = {
  id: "yahoo",
  ...SOURCE_META.yahoo,
  async run({ db, log }) {
    const quotes = await yf.quote(YAHOO_SYMBOLS, { return: "array" });
    const wanted = new Set(YAHOO_SYMBOLS);
    const rows: QuoteRow[] = quotes.flatMap((q) => {
      const symbol = requestedSymbol(q.symbol, wanted);
      return symbol && isPrice(q.regularMarketPrice)
        ? [
            {
              seriesId: `yahoo:${symbol}`,
              price: q.regularMarketPrice,
              // Crypto never closes: its change runs from another base than regularMarketPreviousClose (BTC on
              // 2026-12-01: +223.6 against a "previous close" 668.8 below the price), so it is not checked against it.
              ...sessionChange(
                q.regularMarketPrice,
                q.regularMarketChange,
                q.regularMarketChangePercent,
                q.quoteType === "CRYPTOCURRENCY" ? null : q.regularMarketPreviousClose,
              ),
              marketState: q.marketState ?? null,
              ts: q.regularMarketTime instanceof Date ? q.regularMarketTime.getTime() : Date.now(),
            },
          ]
        : [];
    });
    const missing = YAHOO_SYMBOLS.filter((s) => !rows.some((r) => r.seriesId === `yahoo:${s}`));
    if (missing.length) log(`no quote for: ${missing.join(", ")}`);
    let written = upsertQuotes(db, rows);
    // Rows left by aliases before requestedSymbol, or by symbols since dropped from the config.
    const ids = YAHOO_SYMBOLS.map((s) => `yahoo:${s}`);
    db.prepare(`DELETE FROM quotes WHERE series_id LIKE 'yahoo:%' AND series_id NOT IN (${ids.map(() => "?").join(",")})`).run(...ids);

    // Market cap and trading currency of the tech page's stocks (the quotes table keeps only prices).
    const caps = quotes.flatMap((q) =>
      TECH.has(q.symbol) && typeof q.marketCap === "number" ? [{ id: q.symbol, title: q.symbol, data: { cap: q.marketCap, currency: q.currency ?? null } satisfies TechCap }] : [],
    );
    if (caps.length) replaceItems(db, "tech_caps", caps);

    const last = db.prepare("SELECT value FROM kv WHERE key = 'yahoo:history'").get() as { value: string } | undefined;
    if (last && Date.now() - Number(last.value) < HISTORY_EVERY) return written;

    const count = db.prepare("SELECT COUNT(*) AS n FROM observations WHERE series_id = ?");
    const dropWeekends = db.prepare("DELETE FROM observations WHERE series_id = ? AND strftime('%w', ts / 1000, 'unixepoch') IN ('0', '6')");
    const storedQuote = db.prepare("SELECT ts FROM quotes WHERE series_id = ?");
    const behind: QuoteRow[] = [];
    for (const symbol of YAHOO_SYMBOLS) {
      const id = `yahoo:${symbol}`;
      const have = (count.get(id) as { n: number }).n;
      // Yahoo rewrites a stock's whole history after a split (FPT splits most years), so the tech page's stocks
      // re-pull the full window each time; indices, FX and futures never split and only top up the last days.
      const days = have < 200 || TECH.has(symbol) ? BACKFILL_DAYS : 10;
      try {
        const chart = await yf.chart(symbol, { period1: new Date(Date.now() - days * DAY), interval: "1d" });
        const crypto = chart.meta.instrumentType === "CRYPTOCURRENCY";
        const points = sessionBars(chart.quotes, chart.meta.exchangeTimezoneName, crypto);
        // Weekend stubs stored before sessionBars dropped them.
        if (!crypto) dropWeekends.run(id);
        written += upsertSeries(db, id, "yahoo", points);
        const quoted = storedQuote.get(id) as { ts: number } | undefined;
        const last = points.at(-1);
        // Over a day old as well: a live quote early in a session (Sydney opens at 23:00 UTC, before its day's UTC
        // midnight stamp) can be older than the bar that is being built.
        if (last && (!quoted || (quoted.ts < last.ts && Date.now() - quoted.ts > DAY))) {
          const q = quoteFromBars(id, getLastPoints(db, id, 2));
          if (q) behind.push(q);
        }
      } catch (err) {
        log(`history ${symbol}: ${err instanceof Error ? err.message : err}`);
      }
    }
    if (behind.length) {
      log(`quote older than the daily history, taken from the bars: ${behind.map((q) => q.seriesId.slice("yahoo:".length)).join(", ")}`);
      written += upsertQuotes(db, behind);
    }
    db.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('yahoo:history', ?, ?)").run(String(Date.now()), Date.now());
    return written;
  },
};
