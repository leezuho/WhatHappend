import type { z } from "zod";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) WhatHappendDashboard/0.1";

export interface FetchOpts {
  timeoutMs?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
  /** Some hosts reject non-browser user agents; send a plain browser UA instead. */
  browserUA?: boolean;
}

/**
 * An error's message followed by what caused it. Node's fetch reports every network failure as "fetch failed"
 * and keeps the reason (ENOTFOUND, ECONNRESET, a connect timeout…) in `cause`, which the status table never saw.
 */
export function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const parts = [err.message];
  let cause: unknown = err.cause;
  for (let depth = 0; cause && depth < 3; depth++) {
    const c = cause as { code?: unknown; message?: unknown; cause?: unknown };
    const msg = typeof c.message === "string" ? c.message : "";
    const code = typeof c.code === "string" ? c.code : "";
    // An AggregateError (connection refused on every address) has a code and no message.
    const text = code && !msg.includes(code) ? (msg ? `${code}: ${msg}` : code) : msg;
    if (text && !parts.includes(text)) parts.push(text);
    cause = c.cause;
  }
  return parts.join(": ");
}

async function request(url: string, opts: FetchOpts = {}): Promise<Response> {
  const headers: Record<string, string> = {
    "User-Agent": opts.browserUA
      ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
      : UA,
    Accept: "*/*",
    ...opts.headers,
  };
  let lastErr: unknown;
  let httpErr = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: opts.method ?? "GET",
        body: opts.body,
        headers,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      });
      if (res.status >= 500 || res.status === 429) {
        lastErr = new Error(`HTTP ${res.status} for ${url}`);
        httpErr = true;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("HTTP 4")) throw err;
      lastErr = err;
      httpErr = false;
    }
  }
  if (httpErr) throw lastErr;
  // Never got an answer: say why and from which host (the host only: some URLs carry a key).
  throw new Error(`${errorText(lastErr)} (${new URL(url).host})`);
}

export async function fetchText(url: string, opts?: FetchOpts): Promise<string> {
  return (await request(url, opts)).text();
}

export async function fetchBuffer(url: string, opts?: FetchOpts): Promise<Buffer> {
  return Buffer.from(await (await request(url, opts)).arrayBuffer());
}

/**
 * Fetch JSON and validate it; a schema mismatch fails the run loudly instead of storing junk.
 * A 204 No Content reaches the schema as `null`, so only a source whose schema accepts null treats it as "nothing found".
 */
export async function fetchJson<S extends z.ZodType>(url: string, schema: S, opts?: FetchOpts): Promise<z.infer<S>> {
  const res = await request(url, { ...opts, headers: { Accept: "application/json", ...opts?.headers } });
  const json: unknown = res.status === 204 ? null : await res.json();
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`Unexpected response shape from ${new URL(url).host}: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  return parsed.data;
}

/** Minimal RFC-4180-ish CSV parser (quoted fields, commas, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Plain text of an HTML fragment: tags dropped, entities decoded, whitespace collapsed, Unicode composed (NFC) so Vietnamese compares reliably. */
export function htmlText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
      if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    })
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFC");
}

/** Every <tr> of an HTML page as its cells' text (th and td alike). Enough for the simple server-rendered tables we scrape. */
export function tableRows(html: string): string[][] {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => htmlText(c[1])));
}

/** A number written the Vietnamese way ("4,500%", "1.234,5"): dot groups thousands, comma marks decimals. NaN when it is not one. */
export function viNumber(s: string): number {
  const t = s.replace(/[%\s]/g, "");
  return /^-?[\d.]+(,\d+)?$/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : NaN;
}
