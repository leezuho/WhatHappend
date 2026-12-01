import type { DatabaseSync } from "node:sqlite";
import { SOURCE_META } from "@/config/sources";
import { FRED_CODES, FRED_LONG_CODES, SERIES } from "@/config/series";
import { getPoints } from "@/lib/data/series";
import { globalLiquidity, netLiquidity, recessionSeries, spreadBp } from "@/lib/signals/macro";
import { fetchText, parseCsv } from "./http";
import { upsertSeries, type Point } from "./store";
import type { Source } from "./types";

// FRED's public graph CSV needs no API key. One request per series: batching
// ids of mixed frequency makes FRED answer with a ZIP instead of a CSV.
// After fetching, the series derived from FRED inputs are recomputed.

/** Global central-bank liquidity, US net liquidity, the US recession probability and the Fed path priced in (lib/signals/macro.ts), stored as calc:* series. */
export function writeDerived(db: DatabaseSync): number {
  const f = (code: string) => getPoints(db, `fred:${code}`);
  const liquidity = globalLiquidity({ fed: f("WALCL"), ecb: f("ECBASSETSW"), boj: f("JPNASSETS"), usdPerEur: f("DEXUSEU"), jpyPerUsd: f("DEXJPUS") });
  const recession = recessionSeries(f("T10Y3M"));
  const net = netLiquidity({ fed: f("WALCL"), rrp: f("RRPONTSYD"), tga: f("WTREGEN") });
  const priced = spreadBp(f("DGS1"), f("DFF"));
  let n = 0;
  if (liquidity.length) n += upsertSeries(db, SERIES.globalLiq.id, "fred", liquidity);
  if (net.length) n += upsertSeries(db, SERIES.netLiq.id, "fred", net);
  if (recession.length) n += upsertSeries(db, SERIES.recProb.id, "fred", recession);
  if (priced.length) n += upsertSeries(db, SERIES.fedPriced.id, "fred", priced);
  return n;
}

const YEARS_BACK = 3;
/** The regime's gauges (FRED_LONG_CODES); SP500 stops at ten years anyway (S&P's licence). */
const YEARS_BACK_LONG = 10;

/** One FRED series from the keyless graph CSV, observations since `since` (YYYY-MM-DD); missing values ('.') are dropped. */
export async function fetchFredPoints(code: string, since: string): Promise<Point[]> {
  const csv = await fetchText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${code}&cosd=${since}`, { timeoutMs: 30_000 });
  const rows = parseCsv(csv);
  const header = rows[0] ?? [];
  if (header[0] !== "observation_date" || header[1] !== code) throw new Error(`unexpected header ${header.join(",")}`);
  return rows.slice(1).flatMap(([date, v]) => {
    const value = Number(v);
    return v && v !== "." && Number.isFinite(value) ? [{ ts: Date.parse(`${date}T00:00:00Z`), value }] : [];
  });
}

export const fred: Source = {
  id: "fred",
  ...SOURCE_META.fred,
  async run({ db, log, note }) {
    const sinceYears = (years: number) => new Date(Date.now() - years * 365.25 * 24 * 3600_000).toISOString().slice(0, 10);
    let written = 0;
    const failed: string[] = [];
    for (const code of [...new Set(FRED_CODES)]) {
      try {
        const since = sinceYears(FRED_LONG_CODES.includes(code) ? YEARS_BACK_LONG : YEARS_BACK);
        written += upsertSeries(db, `fred:${code}`, "fred", await fetchFredPoints(code, since));
      } catch (err) {
        failed.push(`${code}: ${err instanceof Error ? err.message : err}`);
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    if (failed.length) log(`failed: ${failed.join(" | ")}`);
    const total = new Set(FRED_CODES).size;
    if (failed.length > total / 2) throw new Error(`${failed.length} FRED series failed`);
    if (failed.length) note(`missing ${failed.length} of ${total}: ${failed.map((f) => f.split(":")[0]).join(", ")}`);
    return written + writeDerived(db);
  },
};
