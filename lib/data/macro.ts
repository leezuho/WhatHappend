import type { DatabaseSync } from "node:sqlite";
import { MACRO_COUNTRIES, policyRateId, type Country } from "@/config/countries";
import { imfCpiId, imfId, oecdId, US_CPI_PARTS, type CpiPart, type ScoreCol } from "@/config/macro";
import { SERIES, type Freq } from "@/config/series";
import { freshest, getPoints, yoyOf } from "@/lib/data/series";
import { pick, type Locale } from "@/lib/i18n";
import type { Point } from "@/lib/sources/store";
import {
  averageOfYears,
  clockTrail,
  cliStatus,
  cpiStatus,
  currencyChange,
  currencyStatus,
  currentAccountStatus,
  cyclePhase,
  debtStatus,
  gdpStatus,
  unemploymentRise,
  unemploymentRiseYoy,
  unemploymentStatus,
  type ClockPoint,
  type CyclePhase,
  type Status,
} from "@/lib/signals/macro";

// The world-macro scorecard and business-cycle clock as plain SQLite reads, shared by the web
// (lib/queries-macro.ts, behind connection()) and the worker (lib/ai/macronote.ts).

const DAY = 24 * 3600_000;

export interface ScoreCell {
  value: number | null;
  /** Period start of the reading; null for daily data, which needs no period label. */
  ts: number | null;
  freq: Freq | null;
  status: Status;
  /** IMF annual estimate standing in for a missing monthly or quarterly number. */
  est?: true;
  /** Leading indicator: direction over 3 months. */
  trend?: "up" | "down";
  /** FX column of the US row: the dollar index instead of a currency. */
  dxy?: true;
}

export interface ScoreRow {
  short: string;
  name: string;
  group: Country["group"];
  cells: Record<ScoreCol, ScoreCell>;
}

export const EMPTY: ScoreCell = { value: null, ts: null, freq: null, status: null };

/** Monthly CPI inflation candidates: OECD's, the IMF CPI dataset's and the statistics office's; readers take whichever runs later (ties keep the first). */
export const cpiIds = (c: Country) => [c.oecd && oecdId("CPI", c.oecd), imfCpiId(c.imf), c.office?.cpi];

/** Quarterly GDP growth candidates: OECD's, the World Bank's and the statistics office's. */
export const gdpIds = (c: Country) => [c.oecd && oecdId("GDP", c.oecd), c.gdp, c.office?.gdp];

/** Monthly unemployment candidates: OECD's and the country's own statistics office's; readers take whichever runs later. */
export const uneIds = (c: Country) => [c.oecd && oecdId("UNE", c.oecd), c.une];

/** The rise behind the unemployment colour: from the 12-month low (Sahm), or year on year for a series with no seasonal adjustment. */
export function uneRise(c: Country, id: string, points: Point[]): number | null {
  return c.uneNsa && id === c.une ? unemploymentRiseYoy(points) : unemploymentRise(points);
}

export function lastPoint(db: DatabaseSync, id: string, now: number): Point | null {
  return (db.prepare("SELECT ts, value FROM observations WHERE series_id = ? AND ts <= ? ORDER BY ts DESC LIMIT 1").get(id, now) as Point | undefined) ?? null;
}

function liveQuote(db: DatabaseSync, id: string): number | null {
  return (db.prepare("SELECT price FROM quotes WHERE series_id = ?").get(id) as { price: number } | undefined)?.price ?? null;
}

/** An IMF annual reading for this year, as a fallback cell. */
export function imfCell(db: DatabaseSync, indicator: string, c: Country, year: number, judge: (v: number) => Status): ScoreCell {
  const ts = Date.UTC(year, 0, 1);
  const row = db.prepare("SELECT value FROM observations WHERE series_id = ? AND ts = ?").get(imfId(indicator, c.imf), ts) as { value: number } | undefined;
  return row ? { value: row.value, ts, freq: "y", status: judge(row.value), est: true } : EMPTY;
}

function scoreRow(db: DatabaseSync, c: Country, lang: Locale, now: number): ScoreRow {
  const year = new Date(now).getUTCFullYear();

  // Growth: latest quarter (OECD, or the World Bank where OECD has none), judged against the country's own 2015–19 average.
  const normal = averageOfYears(getPoints(db, imfId("NGDP_RPCH", c.imf)), 2015, 2019);
  const gdpQ = freshest(db, gdpIds(c), now)?.last;
  const gdp: ScoreCell = gdpQ
    ? {
        value: gdpQ.value,
        ts: gdpQ.ts,
        freq: "q",
        status: gdpStatus(gdpQ.value, normal),
      }
    : imfCell(db, "NGDP_RPCH", c, year, (v) => gdpStatus(v, normal));

  const cpiM = freshest(db, cpiIds(c), now)?.last;
  const cpi: ScoreCell = cpiM
    ? {
        value: cpiM.value,
        ts: cpiM.ts,
        freq: "m",
        status: cpiStatus(cpiM.value, c.cpiTarget),
      }
    : imfCell(db, "PCPIPCH", c, year, (v) => cpiStatus(v, c.cpiTarget));

  const uneId = freshest(db, uneIds(c), now)?.id;
  const unePts = uneId ? getPoints(db, uneId, now - 450 * DAY).filter((p) => p.ts <= now) : [];
  const uneLast = unePts[unePts.length - 1];
  const unemp: ScoreCell =
    uneId && uneLast
      ? {
          value: uneLast.value,
          ts: uneLast.ts,
          freq: "m",
          status: unemploymentStatus(uneRise(c, uneId, unePts)),
        }
      : imfCell(db, "LUR", c, year, () => null);

  const rateId = policyRateId(c);
  const rate = rateId ? lastPoint(db, rateId, now) : null;
  const policy: ScoreCell = rate ? { value: rate.value, ts: null, freq: null, status: null } : EMPTY;
  const real: ScoreCell =
    rate && cpi.value !== null
      ? {
          value: rate.value - cpi.value,
          ts: cpi.ts,
          freq: cpi.freq,
          status: null,
          est: cpi.est,
        }
      : EMPTY;

  // OECD monthly averages, or a daily yield where the country has a newer one (FRED for the US, CNBC for Indonesia).
  // A daily reading needs no period label unless it is more than a week old.
  const y10Pick = freshest(db, [c.y10, c.oecd && oecdId("IRLT", c.oecd)], now);
  const y10Daily = y10Pick !== null && y10Pick.id === c.y10;
  const y10Stale = y10Daily && now - y10Pick.last.ts > 7 * DAY;
  const y10: ScoreCell = y10Pick
    ? {
        value: y10Pick.last.value,
        ts: y10Daily && !y10Stale ? null : y10Pick.last.ts,
        freq: y10Daily ? (y10Stale ? "w" : null) : "m",
        status: null,
      }
    : EMPTY;

  const yearEnd = Date.UTC(year - 1, 11, 31);
  let fx: ScoreCell = EMPTY;
  if (c.fx) {
    const id = `yahoo:${c.fx.symbol}`;
    const change = currencyChange(getPoints(db, id, yearEnd - 20 * DAY), c.fx.perUsd, yearEnd, liveQuote(db, id) ?? undefined);
    if (change !== null)
      fx = {
        value: change,
        ts: null,
        freq: null,
        status: currencyStatus(change),
      };
  } else {
    // The dollar's own move, read as an index level (up = stronger dollar).
    const change = currencyChange(getPoints(db, SERIES.dxy.id, yearEnd - 20 * DAY), false, yearEnd, liveQuote(db, SERIES.dxy.id) ?? undefined);
    if (change !== null) fx = { value: change, ts: null, freq: null, status: null, dxy: true };
  }

  let cli: ScoreCell = EMPTY;
  if (c.oecd) {
    const last = clockTrail(getPoints(db, oecdId("CLI", c.oecd), now - 200 * DAY), 1).at(-1);
    if (last)
      cli = {
        value: last.gap + 100,
        ts: last.ts,
        freq: "m",
        status: cliStatus(last.gap, last.momentum),
        trend: last.momentum >= 0 ? "up" : "down",
      };
  }

  return {
    short: c.short,
    name: pick(c.name, lang),
    group: c.group,
    cells: {
      gdp,
      cpi,
      unemp,
      policy,
      real,
      y10,
      fx,
      cli,
      debt: imfCell(db, "GGXWDG_NGDP", c, year, debtStatus),
      ca: imfCell(db, "BCA_NGDPD", c, year, currentAccountStatus),
    },
  };
}

/** One scorecard row per macro-page economy. */
export function scorecardRows(db: DatabaseSync, lang: Locale, now: number): ScoreRow[] {
  return MACRO_COUNTRIES.map((c) => scoreRow(db, c, lang, now));
}

export interface ClockRow {
  short: string;
  name: string;
  phase: CyclePhase;
  /** Last 7 months, oldest first; the last point is "now". */
  trail: ClockPoint[];
}

/** Each economy's position on the business-cycle clock (countries without an OECD leading indicator are left out). */
export function cycleRows(db: DatabaseSync, lang: Locale, now: number): ClockRow[] {
  const since = now - 400 * DAY;
  return MACRO_COUNTRIES.flatMap((c) => {
    if (!c.oecd) return [];
    const trail = clockTrail(getPoints(db, oecdId("CLI", c.oecd), since), 7, 3);
    const last = trail[trail.length - 1];
    return last
      ? [
          {
            short: c.short,
            name: pick(c.name, lang),
            phase: cyclePhase(last.gap, last.momentum),
            trail,
          },
        ]
      : [];
  });
}

// ---------------------------------------------------------------- growth vs inflation

export interface GrowthInflationPoint {
  short: string;
  name: string;
  group: Country["group"];
  /** GDP y/y minus the 2015–19 average (pp), CPI y/y minus the central bank's target (pp), for the latest quarter. */
  growthGap: number;
  inflationGap: number;
  /** Quarter start of the latest point. */
  ts: number;
  /** The same for up to `tail` earlier quarters, oldest first. */
  trail: { ts: number; growthGap: number; inflationGap: number }[];
}

/** Mean of the monthly readings that fall in the quarter starting at `q`; null when none do. */
function quarterMean(points: Point[], q: number): number | null {
  const d = new Date(q);
  const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
  const xs = points.filter((p) => p.ts >= q && p.ts < end);
  return xs.length ? xs.reduce((s, p) => s + p.value, 0) / xs.length : null;
}

/**
 * Each economy's latest quarter on growth against its own normal and inflation against its target, with a tail
 * of the quarters before: the four quadrants read as overheating, stable, stagflation and weak. Economies with
 * no quarterly GDP or no 2015–19 IMF average are left out.
 */
export function growthInflation(db: DatabaseSync, lang: Locale, now: number, tail = 4): GrowthInflationPoint[] {
  return MACRO_COUNTRIES.flatMap((c) => {
    const normal = averageOfYears(getPoints(db, imfId("NGDP_RPCH", c.imf)), 2015, 2019);
    const gdpId = freshest(db, gdpIds(c), now)?.id;
    const cpiId = freshest(db, cpiIds(c), now)?.id;
    if (normal === null || !gdpId || !cpiId) return [];
    const gdp = getPoints(db, gdpId, now - (tail + 2) * 100 * DAY).filter((p) => p.ts <= now);
    const cpi = getPoints(db, cpiId, now - (tail + 3) * 100 * DAY);
    const quarters = gdp.flatMap((g) => {
      const inf = quarterMean(cpi, g.ts);
      return inf === null ? [] : [{ ts: g.ts, growthGap: g.value - normal, inflationGap: inf - c.cpiTarget }];
    });
    const last = quarters.at(-1);
    if (!last) return [];
    return [{ short: c.short, name: pick(c.name, lang), group: c.group, ...last, trail: quarters.slice(-1 - tail, -1) }];
  });
}

// ---------------------------------------------------------------- US CPI by group

export interface CpiPartsView {
  /** One row per month: ts plus each group's y/y change (null when that group has no reading yet). */
  rows: ({ ts: number } & Record<CpiPart["key"], number | null>)[];
  /** Latest month of each group, with the change in percentage points from three months earlier. */
  /** `est`: against an estimated base month (yoyOf). */
  last: { key: CpiPart["key"]; name: string; value: number; change3: number | null; ts: number; est?: true }[];
}

/** US_CPI_PARTS as y/y lines over the last `months` months (FRED indexes, stored as levels). */
export function usCpiParts(db: DatabaseSync, lang: Locale, months = 24): CpiPartsView {
  const yoy = new Map(US_CPI_PARTS.map((p) => [p.key, yoyOf(getPoints(db, `fred:${p.code}`))]));
  const stamps = [...new Set([...yoy.values()].flatMap((pts) => pts.map((p) => p.ts)))].sort((a, b) => a - b).slice(-months);
  const at = new Map([...yoy].map(([k, pts]) => [k, new Map(pts.map((p) => [p.ts, p.value]))]));
  const rows = stamps.map((ts) => {
    const row = { ts } as CpiPartsView["rows"][number];
    for (const p of US_CPI_PARTS) row[p.key] = at.get(p.key)!.get(ts) ?? null;
    return row;
  });
  const last = US_CPI_PARTS.flatMap((p) => {
    const pts = yoy.get(p.key)!;
    const cur = pts[pts.length - 1];
    if (!cur) return [];
    const d = new Date(cur.ts);
    const before = at.get(p.key)!.get(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 3, 1));
    return [{ key: p.key, name: pick(p.name, lang), value: cur.value, change3: before === undefined ? null : cur.value - before, ts: cur.ts, ...(cur.est ? { est: true as const } : {}) }];
  });
  return { rows, last };
}
