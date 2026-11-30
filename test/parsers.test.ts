import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { z } from "zod";
import { errorText, fetchJson, fetchText, parseCsv } from "@/lib/sources/http";
import { unzipFirst } from "@/lib/sources/gdelt";
import { openDb } from "@/lib/db";
import { replaceEvents, utcTs } from "@/lib/sources/store";
import { absoluteUrl, normalizeUrl, pickImage, titleKey } from "@/lib/sources/rss";
import { parseTraffic } from "@/lib/sources/gtrends";
import { spikesOnly } from "@/lib/sources/wikipedia";

test("parseCsv: quoted commas, escaped quotes, CRLF, blank lines", () => {
  const csv = 'a,b\r\n"x, y","he said ""hi"""\n\n1,\n2,3';
  assert.deepEqual(parseCsv(csv), [
    ["a", "b"],
    ["x, y", 'he said "hi"'],
    ["1", ""],
    ["2", "3"],
  ]);
});

test("parseCsv: quoted field spanning lines", () => {
  assert.deepEqual(parseCsv('k,v\n"line 1\nline 2",x\n'), [
    ["k", "v"],
    ["line 1\nline 2", "x"],
  ]);
});

/** A one-entry ZIP laid out the way GDELT's exports are (CRC is not checked by unzipFirst). */
function zipOf(content: Buffer, method: 0 | 8, opts: { extra?: number; comment?: string } = {}): Buffer {
  const data = method === 8 ? deflateRawSync(content) : content;
  const name = Buffer.from("20261031.export.CSV");
  const extra = Buffer.alloc(opts.extra ?? 0);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(extra.length, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const comment = Buffer.from(opts.comment ?? "");
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + name.length, 12);
  eocd.writeUInt32LE(local.length + name.length + extra.length + data.length, 16);
  eocd.writeUInt16LE(comment.length, 20);
  return Buffer.concat([local, name, extra, data, central, name, eocd, comment]);
}

test("unzipFirst: stored and deflated entries, extra field, archive comment", () => {
  const tsv = Buffer.from("1\t2\t3\n".repeat(500));
  assert.deepEqual(unzipFirst(zipOf(tsv, 0)), tsv);
  assert.deepEqual(unzipFirst(zipOf(tsv, 8)), tsv);
  assert.deepEqual(unzipFirst(zipOf(tsv, 8, { extra: 12, comment: "gdelt" })), tsv);
});

test("unzipFirst: rejects data that is not a zip", () => {
  assert.throws(() => unzipFirst(Buffer.from("<html>rate limited</html>".padEnd(200, " "))), /not a zip/);
});

test("normalizeUrl: drops tracking params and the fragment, keeps the rest", () => {
  assert.equal(normalizeUrl(" https://news.example/a?id=5&utm_source=rss&ref=home#top "), "https://news.example/a?id=5");
  assert.equal(normalizeUrl("not a url "), "not a url");
});

test("titleKey: matches the same story across outlets and languages' diacritics", () => {
  assert.equal(titleKey("Đà Nẵng: Bão số 5 đổ bộ!"), "da nang bao so 5 do bo");
  assert.equal(titleKey("Fed holds rates — again"), titleKey("FED HOLDS RATES: again!"));
  assert.ok(titleKey("word ".repeat(40)).length <= 80);
});

test("absoluteUrl: resolves feed-relative links, rejects non-web schemes", () => {
  assert.equal(absoluteUrl("/den-luot-lisk/", "https://coin68.com/rss/tin-moi-nhat.rss"), "https://coin68.com/den-luot-lisk/");
  assert.equal(absoluteUrl(" https://a.example/x ", "https://b.example/feed"), "https://a.example/x");
  assert.equal(absoluteUrl("javascript:alert(1)", "https://b.example/feed"), null);
  assert.equal(absoluteUrl("", "https://b.example/feed"), null);
  assert.equal(absoluteUrl(undefined, "https://b.example/feed"), null);
});

test("pickImage: widest media wins, relative paths resolve, http upgrades, non-images skipped", () => {
  const base = "https://news.example/rss";
  const m = (url: string, width?: number, medium?: string) => ({ $: { url, width: width === undefined ? undefined : String(width), medium } });
  // The Guardian: same photo at 140 / 460 / 700 px.
  assert.equal(pickImage({ media: [m("https://i.example/p?w=140", 140), m("https://i.example/p?w=700", 700), m("https://i.example/p?w=460", 460)] }, base), "https://i.example/p?w=700");
  assert.equal(pickImage({ media: [m("/images/og.png", 1200)] }, "https://coin68.com/rss/x.rss"), "https://coin68.com/images/og.png");
  assert.equal(pickImage({ thumbs: [m("http://cdn.example/t.jpg")] }, base), "https://cdn.example/t.jpg");
  assert.equal(pickImage({ media: [m("https://v.example/clip.mp4", 1920, "video")], enclosure: { url: "https://i.example/e.jpg", type: "image/jpeg" } }, base), "https://i.example/e.jpg");
  assert.equal(pickImage({ enclosure: { url: "https://a.example/pod.mp3", type: "audio/mpeg" } }, base), null);
  assert.equal(pickImage({}, base), null);
});

test("parseTraffic: Google Trends' search counts with suffixes and separators", () => {
  assert.equal(parseTraffic("200+"), 200);
  assert.equal(parseTraffic("2000+"), 2000);
  assert.equal(parseTraffic("1,000+"), 1000);
  assert.equal(parseTraffic("20K+"), 20_000);
  assert.equal(parseTraffic("2M+"), 2_000_000);
  assert.throws(() => parseTraffic("many"));
});

test("spikesOnly: keeps jumps, drops pages read at the same level every day", () => {
  const today = [
    { article: "Bot_page", views: 14_500 }, // ~15k every day: automated traffic
    { article: "Breaking_story", views: 6_000 }, // absent from earlier lists: read less than their last entry
    { article: "Evergreen", views: 1_700 },
    { article: "Slow_ramp", views: 1_600 }, // 3x its usual level: below the bar
  ];
  const day = (bot: number, evergreen: number, ramp: number) => [
    { article: "Bot_page", views: bot },
    { article: "Evergreen", views: evergreen },
    { article: "Slow_ramp", views: ramp },
    { article: "Last_entry", views: 60 },
  ];
  const earlier = [day(16_000, 2_300, 1_400), day(17_000, 2_100, 500), day(15_500, 1_900, 480)];
  assert.deepEqual(spikesOnly(today, earlier, 4).map((a) => a.article), ["Breaking_story"]);
  // A missing day (Wikimedia skips some) is ignored; no earlier day at all is an error, not an empty list.
  assert.deepEqual(spikesOnly(today, [[], ...earlier], 4).map((a) => a.article), ["Breaking_story"]);
  assert.throws(() => spikesOnly(today, [[], []], 4));
});

test("errorText: the cause Node's fetch hides behind \"fetch failed\"", () => {
  const reset = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
  assert.equal(errorText(new TypeError("fetch failed", { cause: reset })), "fetch failed: read ECONNRESET");
  const connect = Object.assign(new Error("Connect Timeout Error"), { code: "UND_ERR_CONNECT_TIMEOUT" });
  assert.equal(errorText(new TypeError("fetch failed", { cause: connect })), "fetch failed: UND_ERR_CONNECT_TIMEOUT: Connect Timeout Error");
  // Refused on every address: an AggregateError with a code and no message.
  assert.equal(errorText(new TypeError("fetch failed", { cause: Object.assign(new AggregateError([], ""), { code: "ECONNREFUSED" }) })), "fetch failed: ECONNREFUSED");
  assert.equal(errorText(new Error("HTTP 403 for https://example.test/x")), "HTTP 403 for https://example.test/x");
  assert.equal(errorText("plain"), "plain");
});

test("fetchText: a network failure names its cause and the host, never the path; an HTTP error is kept as it is", async (t) => {
  const dns = Object.assign(new Error("getaddrinfo ENOTFOUND example.test"), { code: "ENOTFOUND" });
  const mock = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("fetch failed", { cause: dns });
  });
  await assert.rejects(fetchText("https://example.test/bot123:secret/send"), (err: Error) => {
    assert.equal(err.message, "fetch failed: getaddrinfo ENOTFOUND example.test (example.test)");
    return true;
  });
  assert.equal(mock.mock.callCount(), 2, "tried twice");
  t.mock.method(globalThis, "fetch", async () => new Response("no", { status: 403 }));
  await assert.rejects(fetchText("https://example.test/x"), /^Error: HTTP 403 for https:\/\/example\.test\/x$/);
});

test("utcTs: a timestamp without an offset is UTC, not the machine's zone", () => {
  assert.equal(utcTs("2026-11-01T00:00:00"), Date.UTC(2026, 10, 1));
  assert.equal(utcTs("2026-11-01T00:00:00Z"), Date.UTC(2026, 10, 1));
  assert.equal(utcTs("2026-11-01T07:00:00+07:00"), Date.UTC(2026, 10, 1));
  assert.equal(utcTs("2026-11-01"), Date.UTC(2026, 10, 1));
  assert.equal(utcTs("soon"), 0);
  assert.equal(utcTs(null), 0);
});

test("replaceEvents: a translation is kept only while the title it translates is unchanged", () => {
  const db = openDb(":memory:");
  const quake = (title: string) => [{ id: "usgs:1", type: "earthquake", title, lat: 1, lng: 2, ts: 1000 }, { id: "usgs:2", type: "earthquake", title: "M6.1 — Fiji", lat: 3, lng: 4, ts: 2000 }];
  replaceEvents(db, "usgs", quake("M4.9 — 105 km ENE of Georgetown"));
  db.prepare("UPDATE events SET title_vi = 'vi:' || title").run();
  replaceEvents(db, "usgs", quake("M5.0 — 104 km ENE of Georgetown"));
  const vi = (id: string) => (db.prepare("SELECT title_vi FROM events WHERE id = ?").get(id) as { title_vi: string | null }).title_vi;
  assert.equal(vi("usgs:1"), null, "revised title: translated again");
  assert.equal(vi("usgs:2"), "vi:M6.1 — Fiji");
  db.close();
});

test("fetchJson: 204 No Content reaches the schema as null", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  const Resp = z.object({ features: z.array(z.unknown()) });
  assert.equal(await fetchJson("https://example.test/x", Resp.nullable()), null);
  await assert.rejects(fetchJson("https://example.test/x", Resp), /Unexpected response shape/);
});
