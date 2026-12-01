import { z } from "zod";
import { SOURCE_META } from "@/config/sources";
import { VN_SAVINGS_12M } from "@/config/vietnam";
import { fetchJson } from "./http";
import { replaceItems, upsertSeries } from "./store";
import type { Source } from "./types";

// Vietcombank board rates (cash buy / transfer buy / sell), VND per unit.

const Resp = z.object({
  UpdatedDate: z.string().nullish(),
  Data: z.array(z.object({ currencyCode: z.string(), currencyName: z.string().nullish(), cash: z.string(), transfer: z.string(), sell: z.string() })),
});

const WANTED = ["USD", "EUR", "JPY", "CNY", "GBP", "KRW", "SGD", "THB", "AUD"];

// Posted deposit rates for individuals (the page's own JSON call): `rates` is a fraction a year.
const Rates = z.object({
  // Tenors a currency does not offer come back as null (USD and EUR term rows, 2026-12-01).
  Data: z.array(z.object({ tenorType: z.string(), tenor: z.string(), currencyCode: z.string(), rates: z.number().nullable() })),
});

/** The 12-month VND savings rate in % a year; null when the row is missing, an error when it is not a plausible rate. */
export function savings12m(data: z.infer<typeof Rates>["Data"]): number | null {
  const row = data.find((r) => r.tenorType === "Savings" && r.tenor === "12-months" && r.currencyCode === "VND");
  if (!row || row.rates === null) return null;
  const pct = row.rates * 100;
  if (!(pct > 0.5 && pct < 20)) throw new Error(`12-month savings rate ${pct}% is not plausible`);
  return pct;
}

const num = (s: string) => {
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const vcb: Source = {
  id: "vcb",
  ...SOURCE_META.vcb,
  async run({ db, note }) {
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(Date.now());
    const r = await fetchJson(`https://www.vietcombank.com.vn/api/exchangerates?date=${date}`, Resp);
    const rows = WANTED.flatMap((code) => {
      const x = r.Data.find((d) => d.currencyCode.trim() === code);
      return x ? [{ code, cash: num(x.cash), transfer: num(x.transfer), sell: num(x.sell) }] : [];
    });
    if (!rows.length) throw new Error("no currencies in Vietcombank response");
    const now = Date.now();
    let written = replaceItems(db, "vcb", rows.map((x) => ({ id: x.code, title: x.code, ts: now, data: x })));
    const usd = rows.find((x) => x.code === "USD");
    if (usd?.sell) written += upsertSeries(db, "vcb:USD:sell", "vcb", [{ ts: Date.parse(`${date}T00:00:00Z`), value: usd.sell }]);
    // The deposit rate is a second, smaller job: without it the exchange rates are still good.
    try {
      const rate = savings12m((await fetchJson("https://www.vietcombank.com.vn/api/interestrates?accountType=Personal", Rates)).Data);
      if (rate === null) note("no 12-month VND savings row in Vietcombank's rates");
      else written += upsertSeries(db, VN_SAVINGS_12M, "vcb", [{ ts: Date.parse(`${date}T00:00:00Z`), value: rate }]);
    } catch (err) {
      note(`savings rate not read: ${err instanceof Error ? err.message : String(err)}`);
    }
    return written;
  },
};
