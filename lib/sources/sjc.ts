import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { SOURCE_META } from "@/config/sources";
import { SERIES } from "@/config/series";
import { SJC_PREMIUM_ID } from "@/config/vietnam";
import { OZ_PER_LUONG } from "@/lib/data/vietnam";
import { fetchJson } from "./http";
import { replaceItems, upsertSeries } from "./store";
import type { Source } from "./types";

// Vietnamese gold prices (VND per lượng). sjc.com.vn sits behind a Cloudflare
// challenge, so we read the aggregator vang.today and fall back to PNJ.

const VangToday = z.object({
  success: z.boolean(),
  timestamp: z.number().nullish(),
  prices: z.record(
    z.string(),
    z.object({ name: z.string(), buy: z.number().nullish(), sell: z.number().nullish(), change_buy: z.number().nullish(), change_sell: z.number().nullish(), currency: z.string().nullish() }),
  ),
});

const Pnj = z.object({
  // Products we don't show may carry "" instead of a price (e.g. raw-gold buyback rows).
  data: z.array(z.object({ masp: z.string(), tensp: z.string(), giaban: z.unknown(), giamua: z.unknown() })),
});

export interface GoldQuote {
  code: string;
  name: string;
  buy: number | null;
  sell: number | null;
  changeSell: number | null;
  source: string;
  /** ms epoch the price was read; absent on rows stored before 2026-12-01. */
  at?: number;
}

/** A row the fallback could not refresh is kept this long, shown with its time, then dropped. */
const KEEP_OLD_MS = 24 * 3600_000;
/** Live world prices older than this (a long holiday, a broken quote) are not used for the premium. */
const WORLD_FRESH_MS = 4 * 24 * 3600_000;

/** World gold in VND per lượng from the live COMEX and USD/VND quotes, or null when either is missing or old. */
export function worldGoldNow(db: DatabaseSync, now: number): number | null {
  const q = db.prepare("SELECT price, ts FROM quotes WHERE series_id = ?");
  const gold = q.get(SERIES.gold.id) as { price: number; ts: number } | undefined;
  const usd = q.get(SERIES.usdvnd.id) as { price: number; ts: number } | undefined;
  if (!gold || !usd || now - gold.ts > WORLD_FRESH_MS || now - usd.ts > WORLD_FRESH_MS) return null;
  return gold.price * usd.price * OZ_PER_LUONG;
}

/**
 * The list to store. A full list from vang.today replaces the old one. PNJ, the fallback, has only the SJC bar and
 * its own ring, so its rows are laid over the old list: on 30 November 2026, 15 of 18 runs used PNJ, and replacing
 * the list each time dropped SJ9999, DOHNL and BTSJC from the panel. Old rows keep their own time and source, and go
 * after a day. Order: the fresh rows' order, then the old rows'.
 */
export function mergeGold(fresh: GoldQuote[], old: GoldQuote[], fallback: boolean, now: number): GoldQuote[] {
  if (!fallback) return fresh;
  const have = new Set(fresh.map((q) => q.code));
  return [...fresh, ...old.filter((q) => !have.has(q.code) && q.at !== undefined && now - q.at <= KEEP_OLD_MS)];
}

const WANTED = ["SJL1L10", "SJ9999", "DOHNL", "BTSJC"];

async function fromVangToday(): Promise<GoldQuote[]> {
  const r = await fetchJson("https://www.vang.today/api/prices", VangToday);
  if (!r.success) throw new Error("vang.today success=false");
  return WANTED.flatMap((code) => {
    const p = r.prices[code];
    return p ? [{ code, name: p.name, buy: p.buy ?? null, sell: p.sell ?? null, changeSell: p.change_sell ?? null, source: "vang.today" }] : [];
  });
}

const PNJ_CODES: Record<string, string> = { SJC: "SJL1L10", N24K: "PNJ24K" };

/** The SJC bar and PNJ ring rows; a price that is not a positive number fails the run. */
export function pnjQuotes(data: z.infer<typeof Pnj>["data"]): GoldQuote[] {
  return data
    .filter((x) => x.masp in PNJ_CODES)
    .map((x) => {
      const { giaban: sell, giamua: buy } = x;
      if (typeof sell !== "number" || typeof buy !== "number" || sell <= 0 || buy <= 0) {
        throw new Error(`PNJ ${x.masp}: unexpected price ${JSON.stringify({ sell, buy })}`);
      }
      // PNJ quotes thousand VND per chỉ; 1 lượng = 10 chỉ.
      return { code: PNJ_CODES[x.masp], name: x.tensp, buy: buy * 10_000, sell: sell * 10_000, changeSell: null, source: "PNJ" };
    });
}

async function fromPnj(): Promise<GoldQuote[]> {
  const r = await fetchJson("https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00", Pnj);
  const quotes = pnjQuotes(r.data);
  if (!quotes.length) throw new Error("PNJ: no SJC or 24K ring row");
  return quotes;
}

export const sjc: Source = {
  id: "sjc",
  ...SOURCE_META.sjc,
  async run({ db, log, note }) {
    const now = Date.now();
    let quotes: GoldQuote[];
    let fallback = false;
    try {
      quotes = await fromVangToday();
      if (!quotes.some((q) => q.code === "SJL1L10")) throw new Error("SJC bar missing");
    } catch (err) {
      log(`vang.today failed (${err instanceof Error ? err.message : err}); using PNJ`);
      quotes = await fromPnj();
      fallback = true;
    }
    quotes = quotes.map((q) => ({ ...q, at: now }));
    // Rows stored before `at` existed carry their time in the item's ts.
    const old = (db.prepare("SELECT ts, data FROM items WHERE kind = 'gold_vn' ORDER BY rank").all() as { ts: number | null; data: string | null }[]).map(
      (r): GoldQuote => {
        const q = JSON.parse(r.data ?? "{}") as GoldQuote;
        return q.at === undefined && r.ts !== null ? { ...q, at: r.ts } : q;
      },
    );
    const list = mergeGold(quotes, old, fallback, now);
    if (fallback) {
      const kept = list.filter((q) => q.at !== now);
      note(`vang.today unavailable, PNJ fallback${kept.length ? `; ${kept.map((q) => q.code).join(", ")} as of ${new Date(Math.min(...kept.map((q) => q.at!))).toISOString().slice(0, 16)}Z` : ""}`);
    }
    const hour = Math.floor(now / 3600_000) * 3600_000;
    let written = replaceItems(db, "gold_vn", list.map((q) => ({ id: q.code, title: q.name, ts: q.at ?? now, data: q })));
    // Only prices read in this run go into the history: a kept row is not a new reading.
    for (const q of quotes) if (q.sell) written += upsertSeries(db, `goldvn:${q.code}:sell`, "sjc", [{ ts: hour, value: q.sell }]);
    // The premium as of now, against world gold as of now (the daily chart uses New York closes).
    const bar = quotes.find((q) => q.code === "SJL1L10")?.sell;
    const world = worldGoldNow(db, now);
    if (bar && world) written += upsertSeries(db, SJC_PREMIUM_ID, "sjc", [{ ts: hour, value: (bar - world) / 1e6 }]);
    return written;
  },
};
