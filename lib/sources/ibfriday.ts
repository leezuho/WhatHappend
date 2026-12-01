import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { SOURCE_META } from "@/config/sources";
import { VN_INTERBANK, VN_MARKET_HOLIDAYS } from "@/config/vietnam";
import { generateJson } from "@/lib/ai/provider";
import { fetchText, htmlText, viNumber } from "./http";
import { normText } from "./nso";
import { upsertSeries } from "./store";
import { DAY, type Source } from "./types";

// Fridays of Vietnam's average interbank VND rates, read by AI (LLDD 02 §7.4e, LLDD 05 §3f). `ibrate` reads Monday
// to Thursday from Thời báo Ngân hàng's daily recap, which has no Friday issue. Thời báo Tài chính Việt Nam's weekly
// column ("Thị trường tiền tệ tuần 23 - 27/11: …", Friday evening or Saturday morning) gives the week's latest
// rates and how far each moved "so với cuối tuần trước", so last week's Friday is the level minus the move. Checked
// on all nine columns from 28/9 to 27/11/2026: every Friday derived this way is the State Bank's own figure to the
// digit (20/11: 6,1 − 0,84 = 5,26 overnight). The column's wording changes every week, so the fast model points at
// each tenor's level and move with the clause they come from, and the code keeps a tenor only if that clause is in
// the column word for word, names that tenor and no other, holds both numbers and says which way the rate moved.

const TAG = "https://thoibaotaichinhvietnam.vn/tag/thi-truong-tien-te-12122.tag";
const STATE_KEY = "ibfriday:columns";
/** A column whose rates fail the checks is read again once (another model may quote it better), then left alone. */
const MAX_ATTEMPTS = 2;
const MAX_CHARS = 20_000;

type Tenor = keyof typeof VN_INTERBANK;
const TENORS = Object.keys(VN_INTERBANK) as Tenor[];
const LABEL: Record<Tenor, string> = { on: "qua đêm", w1: "1 tuần", w2: "2 tuần", m1: "1 tháng" };
/** Every tenor the column may name in one clause: a quote naming two of them could pair a number with the wrong one. */
const ALL_LABELS = ["qua đêm", "1 tuần", "2 tuần", "1 tháng", "3 tháng", "6 tháng", "9 tháng"];
const hasLabel = (s: string, label: string) => new RegExp(`(?<![\\d,])${label}(?![\\p{L}])`, "u").test(s);

const Out = z.object({
  day: z.string().nullable(),
  against: z.string().nullable(),
  rates: z.array(z.object({ tenor: z.string(), level: z.string().nullable(), change: z.string().nullable(), quote: z.string().nullable() })),
});
export type ColumnPicks = z.infer<typeof Out>;

export const IBFRIDAY_SYSTEM = `You read a weekly money-market column of Thời báo Tài chính Việt Nam, in Vietnamese, and point at the VND interbank rates it gives. Numbers use Vietnamese notation: comma for decimals ("4,68").

The column gives, for some tenors, the latest rate of the week ("lãi suất ... ở mức 4,68%/năm", "xuống 4,8%/năm") and how many percentage points it moved ("giảm 0,86 điểm phần trăm") compared with the end of the previous week.

Return:
- day: the date those latest rates are for, as printed (e.g. "19/11"); null when not given.
- against: the words saying what the moves are compared with, copied exactly (e.g. "so với cuối tuần trước", "so với mức 5,79%/năm ngày 30/10"); null when the column does not say.
- rates: one entry for each tenor asked (on = "qua đêm", w1 = "1 tuần", w2 = "2 tuần", m1 = "1 tháng"), with
  - tenor: its key;
  - level: the latest rate exactly as printed, digits and comma only (e.g. "4,8"); null when not given;
  - change: the move in percentage points exactly as printed, without sign (e.g. "0,49"); null when the column gives no move for this tenor;
  - quote: the shortest span of the column, copied character for character, that contains the tenor's name, the level and the move (e.g. "kỳ hạn 1 tuần giảm 0,49 điểm phần trăm, xuống 4,8%/năm"); null when level or change is null.

VND rates only, never the USD rates. Never compute, convert or round. A tenor without both a level and a move gets nulls.`;

export interface Week {
  /** The week's first and last day, midnight UTC. */
  start: number;
  end: number;
  /** The Friday before the week: what "cuối tuần trước" refers to. */
  friday: number;
}

/**
 * The week a column covers, from its title ("Thị trường tiền tệ tuần 23 - 27/11", "tuần 2-6/11", "tuần 28/9 - 2/10")
 * and publication time. Null when the title has no such week.
 */
export function weekOf(title: string, published: number): Week | null {
  const m = /tuần\s+(\d{1,2})(?:\/(\d{1,2}))?\s*[-–]\s*(\d{1,2})\/(\d{1,2})/.exec(title);
  if (!m) return null;
  const [d1, d2, m2] = [Number(m[1]), Number(m[3]), Number(m[4])];
  const m1 = m[2] ? Number(m[2]) : m2;
  // The column comes out at the end of its week: a December week can be published in January.
  let y = new Date(published).getUTCFullYear();
  if (Date.UTC(y, m2 - 1, d2) > published + 2 * DAY) y--;
  const end = Date.UTC(y, m2 - 1, d2);
  const start = Date.UTC(m1 > m2 ? y - 1 : y, m1 - 1, d1);
  if (new Date(end).getUTCDate() !== d2 || new Date(start).getUTCDate() !== d1 || end < start || end - start > 6 * DAY) return null;
  let friday = start - DAY;
  while (new Date(friday).getUTCDay() !== 5) friday -= DAY;
  return { start, end, friday };
}

const dm = (ts: number) => `${new Date(ts).getUTCDate()}/${new Date(ts).getUTCMonth() + 1}`;
const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The sign of a move from the words right before its number: "giảm 0,86", "nhích tăng 0,05", "thấp hơn 1,28",
 * "thêm 1,22", "giảm thêm 0,2" (a fall: "thêm" only adds to the verb before it).
 */
export function moveSign(quote: string, change: string): 1 | -1 | null {
  const m = new RegExp(`((?:tăng|giảm|nhích|thêm|cao hơn|thấp hơn|hạ|lùi)(?:\\s+(?:tăng|giảm|mạnh|nhẹ|thêm))*)\\s+${esc(change)}\\s*điểm phần trăm`, "u").exec(quote);
  if (!m) return null;
  return /giảm|thấp hơn|hạ|lùi/u.test(m[1]) ? -1 : 1;
}

export interface FridayRates {
  values: Partial<Record<Tenor, number>>;
  dropped: Partial<Record<Tenor, string>>;
}

/**
 * Last week's Friday for each tenor the checks let through: level − move. The whole column is refused when it
 * compares with something other than the end of the previous week, or gives its rates for a day outside its week.
 */
export function fridayRates(picks: ColumnPicks, text: string, week: Week): FridayRates | { refused: string } {
  const t = normText(text);
  if (picks.against !== null) {
    const a = normText(picks.against);
    if (!t.includes(a)) return { refused: `comparison "${a}" is not in the column` };
    const fri = dm(week.friday);
    if (!/cuối tuần/u.test(a) && !new RegExp(`(?<!\\d)${esc(fri)}(?![\\d/])`).test(a)) return { refused: `moves compared "${a}", not with Friday ${fri}` };
  }
  if (picks.day !== null) {
    const d = /^(\d{1,2})\/(\d{1,2})$/.exec(picks.day.trim());
    if (!d) return { refused: `day "${picks.day}" is not d/m` };
    const inWeek = [0, 1, 2, 3, 4, 5, 6].map((i) => dm(week.start + i * DAY)).filter((_, i) => week.start + i * DAY <= week.end);
    if (!inWeek.includes(`${Number(d[1])}/${Number(d[2])}`)) return { refused: `rates are for ${picks.day}, outside the week` };
  }
  const values: FridayRates["values"] = {};
  const dropped: FridayRates["dropped"] = {};
  for (const tenor of TENORS) {
    const p = picks.rates.find((r) => r.tenor === tenor);
    if (!p || p.level === null || p.change === null || p.quote === null) {
      dropped[tenor] = "not given";
      continue;
    }
    const q = normText(p.quote);
    const level = p.level.trim();
    const change = p.change.trim().replace(/^[+-]/, "");
    const why = !t.includes(q)
      ? "quote not in the column"
      : /USD/.test(q)
        ? "quote is about USD"
        : !hasLabel(q, LABEL[tenor]) || ALL_LABELS.some((l) => l !== LABEL[tenor] && hasLabel(q, l))
          ? "quote does not name this tenor alone"
          : !new RegExp(`(?<![\\d,])${esc(level)}\\s*%`).test(q)
            ? `level ${level} not in the quote`
            : null;
    if (why) {
      dropped[tenor] = why;
      continue;
    }
    const sign = moveSign(q, change);
    const [lv, ch] = [viNumber(level), viNumber(change)];
    if (sign === null || !Number.isFinite(lv) || !Number.isFinite(ch)) {
      dropped[tenor] = `no rise or fall of ${change} points in the quote`;
      continue;
    }
    const value = Math.round((lv - sign * ch) * 100) / 100;
    if (!(value >= 0 && value <= 30)) {
      dropped[tenor] = `implausible Friday rate ${value}`;
      continue;
    }
    values[tenor] = value;
  }
  return { values, dropped };
}

export interface Column {
  title: string;
  published: number;
  text: string;
}

/** Title, publication time and body text of a column page; null when the page is not laid out as expected. */
export function parseColumn(html: string): Column | null {
  const title = /<meta property="og:title" content="([^"]+)"/.exec(html)?.[1];
  const published = Date.parse(/<meta property="article:published_time" content="([^"]+)"/.exec(html)?.[1] ?? "");
  const start = html.indexOf('class="article-detail-content"');
  if (!title || !Number.isFinite(published) || start < 0) return null;
  const stop = html.indexOf('<div class="article-tags', start);
  const body = html.slice(start, stop > start ? stop : start + 200_000).replace(/<(script|style|figure)\b[\s\S]*?<\/\1>/gi, " ");
  return { title: normText(htmlText(title)), published, text: normText(htmlText(body)).slice(0, MAX_CHARS) };
}

/** Links to the weekly columns on the tag page, newest first. */
export function columnLinks(html: string): string[] {
  return [...new Set([...html.matchAll(/href="(https:\/\/thoibaotaichinhvietnam\.vn\/thi-truong-tien-te-tuan-[^"]+\.html)"/g)].map((m) => m[1]))];
}

interface ColumnRecord {
  friday?: string;
  kept?: Partial<Record<Tenor, number>>;
  dropped?: Partial<Record<Tenor, string>>;
  model?: string;
  attempts?: number;
  error?: string;
}

class ColumnError extends Error {}

function readState(db: DatabaseSync): Record<string, ColumnRecord> {
  const row = db.prepare("SELECT value FROM kv WHERE key = ?").get(STATE_KEY) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as Record<string, ColumnRecord>) : {};
}

function writeState(db: DatabaseSync, state: Record<string, ColumnRecord>, now: number) {
  // The tag page lists about nine columns; older records are no longer needed to skip anything.
  const kept = Object.fromEntries(Object.entries(state).slice(-40));
  db.prepare("INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(
    STATE_KEY,
    JSON.stringify(kept),
    now,
  );
}

export const ibfriday: Source = {
  id: "ibfriday",
  ...SOURCE_META.ibfriday,
  async run({ db, log }) {
    const now = Date.now();
    const links = columnLinks(await fetchText(TAG, { timeoutMs: 20_000 }));
    if (!links.length) throw new Error("no weekly money-market column on the tag page (listing or URLs changed)");
    const state = readState(db);
    const todo = links.filter((u) => !state[u] || (state[u].error !== undefined && (state[u].attempts ?? 1) < MAX_ATTEMPTS));
    let written = 0;
    let failed = 0;
    let done = 0;
    for (const url of todo) {
      const prev = state[url];
      try {
        const col = parseColumn(await fetchText(url, { timeoutMs: 20_000 }));
        if (!col || col.text.length < 1500) throw new ColumnError("title, date or body not found");
        const week = weekOf(col.title, col.published);
        if (!week) throw new ColumnError(`no week in the title "${col.title}"`);
        const friday = isoDay(week.friday);
        // "Cuối tuần trước" is then the Thursday, which ibrate already has.
        if (VN_MARKET_HOLIDAYS.includes(friday)) {
          state[url] = { friday, kept: {} };
          log(`${friday} was a holiday; column skipped`);
          continue;
        }
        const res = await generateJson({
          tier: "fast",
          system: IBFRIDAY_SYSTEM,
          user: JSON.stringify({ title: col.title, tenors: TENORS.map((k) => ({ tenor: k, name: LABEL[k] })), text: col.text }),
          schema: Out,
          maxTokens: 2048,
          db,
          log,
        });
        if (!res.data) throw new ColumnError(`nothing from ${res.model} (stop_reason=${res.stopReason})`);
        const r = fridayRates(res.data, col.text, week);
        if ("refused" in r) throw new ColumnError(r.refused);
        const kept = Object.keys(r.values) as Tenor[];
        const reasons = Object.entries(r.dropped).map(([k, why]) => `${k}: ${why}`).join("; ");
        if (!kept.length) throw new ColumnError(`no rate passed the checks (${reasons})`);
        for (const k of kept) written += upsertSeries(db, VN_INTERBANK[k], "ibfriday", [{ ts: week.friday, value: r.values[k]! }]);
        state[url] = { friday, kept: r.values, ...(reasons ? { dropped: r.dropped } : {}), model: res.model };
        done++;
        log(`${friday}: ${kept.map((k) => `${k} ${r.values[k]}`).join(", ")} by ${res.model}${reasons ? `; dropped ${reasons}` : ""}`);
      } catch (err) {
        // Not fetched or not sent to the model: the run fails and the column is read again next time, uncounted.
        if (!(err instanceof ColumnError)) throw err;
        failed++;
        state[url] = { attempts: (prev?.attempts ?? 0) + 1, error: err.message };
        log(`${url}: ${err.message}`);
      } finally {
        writeState(db, state, now);
      }
    }
    if (failed && !done) throw new Error(`${failed} column(s) failed the checks; see the log`);
    return written;
  },
};
