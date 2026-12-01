import { z } from "zod";
import { SOURCE_META } from "@/config/sources";
import { VN_VALUATION } from "@/config/vietnam";
import { fetchJson } from "./http";
import { upsertSeries, type Point } from "./store";
import type { Source } from "./types";

// What the VN-Index costs: its price/earnings and price/book per trading day, from VNDirect's public finfo API (the
// host vnflows reads), history from December 2017. The first run takes the whole history (about 2,200 days), later
// runs the last month, which also picks up VNDirect's revisions after late earnings.

const Resp = z.object({
  data: z.array(z.object({ code: z.string(), reportDate: z.string(), ratioCode: z.string(), value: z.number() })),
});

const RATIOS = [
  { code: "PRICE_TO_EARNINGS", id: VN_VALUATION.pe, min: 3, max: 60 },
  { code: "PRICE_TO_BOOK", id: VN_VALUATION.pb, min: 0.3, max: 10 },
] as const;

/** One ratio's rows as points, oldest first; a value outside [min, max] fails the run (a changed field, a wrong unit). */
export function ratioPoints(rows: z.infer<typeof Resp>["data"], code: string, min: number, max: number): Point[] {
  return rows
    .filter((r) => r.code === "VNINDEX" && r.ratioCode === code && /^\d{4}-\d{2}-\d{2}$/.test(r.reportDate))
    .map((r) => {
      if (!(r.value >= min && r.value <= max)) throw new Error(`${code} ${r.reportDate}: ${r.value} outside ${min}–${max}`);
      return { ts: Date.parse(`${r.reportDate}T00:00:00Z`), value: r.value };
    })
    .sort((a, b) => a.ts - b.ts);
}

export const vnvalue: Source = {
  id: "vnvalue",
  ...SOURCE_META.vnvalue,
  async run({ db }) {
    let written = 0;
    for (const r of RATIOS) {
      const have = (db.prepare("SELECT COUNT(*) AS n FROM observations WHERE series_id = ?").get(r.id) as { n: number }).n;
      const size = have < 1000 ? 5000 : 30;
      const res = await fetchJson(`https://api-finfo.vndirect.com.vn/v4/ratios?q=code:VNINDEX~ratioCode:${r.code}&sort=reportDate:desc&size=${size}`, Resp, {
        timeoutMs: 60_000,
      });
      const points = ratioPoints(res.data, r.code, r.min, r.max);
      if (!points.length) throw new Error(`no VNINDEX ${r.code} rows`);
      written += upsertSeries(db, r.id, "vnvalue", points);
      // Ten days take in Tết; longer means VNDirect stopped computing the ratio.
      const last = points[points.length - 1].ts;
      if (Date.now() - last > 10 * 24 * 3600_000) throw new Error(`${r.code} stops at ${new Date(last).toISOString().slice(0, 10)}`);
    }
    return written;
  },
};
