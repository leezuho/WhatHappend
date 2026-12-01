import assert from "node:assert/strict";
import { test } from "node:test";
import { openDb } from "@/lib/db";
import { z } from "zod";
import { BRIEF_RESERVE, callsLeft, callsToday, candidates, dailyLimit, isDailyQuotaError, isExhausted, markExhausted, quotaDay, recordCall, refundCall, usableModels } from "@/lib/ai/budget";
import { aiStatus, type AiConfig } from "@/lib/ai/config";
import { generateJson, handover, isOverloaded, wasUnsent, type JsonAdapter, type JsonResult } from "@/lib/ai/provider";
import { cellText, changesSince, isoWeek } from "@/lib/ai/macronote";
import type { StoredMacroNote } from "@/lib/ai/macronote-shared";
import { mapBin } from "@/lib/signals/macro";

// Free-tier budget for AI calls, and the weekly macro note's pure parts.

const gemini: AiConfig = { provider: "gemini", apiKey: "x", models: { brief: ["gemini-flash-latest"], fast: ["gemini-flash-lite-latest"] } };
const claude: AiConfig = { provider: "anthropic", apiKey: "sk-ant-x", models: { brief: ["claude-sonnet-5-5"], fast: ["claude-haiku-5-5"] } };
/** Three brief models and one fast, as on a free Gemini key. */
const chain: AiConfig = { provider: "gemini", apiKey: "x", models: { brief: ["a", "b", "c"], fast: ["f"] } };

test("aiStatus: a tier's models are a list, from the variable or the provider's defaults", () => {
  const models = (env: Record<string, string>) => {
    const s = aiStatus({ NODE_ENV: "test", AI_API_KEY: "k", ...env });
    assert.ok(s.ok);
    return s.config.models;
  };
  assert.ok(models({}).brief.length > 1, "Gemini: several brief models, each with its own free quota");
  assert.equal(models({}).brief[0], "gemini-flash-latest");
  assert.deepEqual(models({ AI_MODEL_BRIEF: " gemini-pro-latest " }).brief, ["gemini-pro-latest"], "one name: that model only");
  assert.deepEqual(models({ AI_MODEL_FAST: "x, y,,x" }).fast, ["x", "y"]);
  assert.deepEqual(models({ AI_API_KEY: "sk-ant-k" }), { brief: ["claude-sonnet-5-5"], fast: ["claude-haiku-5-5"] });
});

test("usableModels: each model has its own budget; a reserve skips the ones running low; the fast models come last when asked", () => {
  const db = openDb(":memory:");
  const before = process.env.AI_DAILY_LIMIT_BRIEF;
  delete process.env.AI_DAILY_LIMIT_BRIEF;
  try {
    const now = Date.UTC(2026, 11, 1, 9);
    assert.deepEqual(candidates(chain, { tier: "brief" }), ["a", "b", "c"]);
    assert.deepEqual(candidates(chain, { tier: "brief", orFast: true }), ["a", "b", "c", "f"]);
    assert.deepEqual(candidates(chain, { tier: "fast", orFast: true }), ["f"]);
    assert.equal(callsLeft(db, chain, "brief", now), 60, "20 a day each");

    for (let i = 0; i < 14; i++) recordCall(db, "a", now);
    assert.deepEqual(usableModels(db, chain, { tier: "brief" }, now), ["a", "b", "c"], "the brief still gets the first model");
    assert.deepEqual(usableModels(db, chain, { tier: "brief", reserve: BRIEF_RESERVE, orFast: true }, now), ["b", "c", "f"], "an optional job leaves a's last 6 alone");
    assert.equal(callsLeft(db, chain, "brief", now), 46);

    markExhausted(db, "b", now);
    for (let i = 0; i < 20; i++) recordCall(db, "c", now);
    assert.deepEqual(usableModels(db, chain, { tier: "brief" }, now), ["a"]);
    assert.deepEqual(usableModels(db, chain, { tier: "brief", reserve: BRIEF_RESERVE }, now), [], "nothing to spare and no fast model asked for");
    assert.deepEqual(usableModels(db, chain, { tier: "brief", reserve: BRIEF_RESERVE, orFast: true }, now), ["f"]);
    assert.deepEqual(usableModels(db, chain, { tier: "brief" }, now + 24 * 3600_000), ["a", "b", "c"], "the next Pacific day starts afresh");
  } finally {
    if (before !== undefined) process.env.AI_DAILY_LIMIT_BRIEF = before;
    db.close();
  }
});

test("quotaDay: the Pacific-time day Google resets free-tier quotas on", () => {
  // 07:59 UTC on 9 Nov is still 8 Nov in Los Angeles (PST, UTC−8); 08:00 is the 9th.
  assert.equal(quotaDay(Date.UTC(2026, 10, 9, 7, 59)), "2026-11-08");
  assert.equal(quotaDay(Date.UTC(2026, 10, 9, 8, 0)), "2026-11-09");
});

test("dailyLimit: 20 for Gemini's brief model unless overridden, unlimited otherwise; 0 means unlimited", () => {
  assert.equal(dailyLimit(gemini, "brief", {}), 20);
  assert.equal(dailyLimit(gemini, "fast", {}), Infinity);
  assert.equal(dailyLimit(claude, "brief", {}), Infinity);
  assert.equal(dailyLimit(gemini, "brief", { AI_DAILY_LIMIT_BRIEF: "250" }), 250);
  assert.equal(dailyLimit(gemini, "brief", { AI_DAILY_LIMIT_BRIEF: "0" }), Infinity);
  assert.equal(dailyLimit(gemini, "fast", { AI_DAILY_LIMIT_FAST: "1000" }), 1000);
  assert.equal(dailyLimit(gemini, "brief", { AI_DAILY_LIMIT_BRIEF: "abc" }), 20);
});

test("budget: calls are counted per model and quota day; a daily-quota error closes the model until the reset", () => {
  const db = openDb(":memory:");
  const before = process.env.AI_DAILY_LIMIT_BRIEF;
  delete process.env.AI_DAILY_LIMIT_BRIEF;
  try {
    const day1 = Date.UTC(2026, 10, 9, 9);
    for (let i = 0; i < 3; i++) recordCall(db, "gemini-flash-latest", day1);
    recordCall(db, "gemini-flash-lite-latest", day1);
    assert.equal(callsToday(db, "gemini-flash-latest", day1), 3);
    assert.equal(callsLeft(db, gemini, "brief", day1), 17);
    assert.equal(callsLeft(db, gemini, "fast", day1), Infinity);
    // The next Pacific day starts from zero.
    assert.equal(callsLeft(db, gemini, "brief", day1 + 24 * 3600_000), 20);

    markExhausted(db, "gemini-flash-latest", day1);
    assert.ok(isExhausted(db, "gemini-flash-latest", day1));
    assert.equal(callsLeft(db, gemini, "brief", day1), 0);
    assert.equal(callsLeft(db, gemini, "fast", day1), Infinity, "the other model keeps its own quota");
    assert.ok(!isExhausted(db, "gemini-flash-latest", day1 + 24 * 3600_000), "lifted on the next quota day");
  } finally {
    if (before !== undefined) process.env.AI_DAILY_LIMIT_BRIEF = before;
    db.close();
  }
});

test("generateJson: every request is counted, an overload is retried once, a request that never left is taken back", async () => {
  const db = openDb(":memory:");
  const vars = ["AI_API_KEY", "AI_PROVIDER", "AI_MODEL_BRIEF", "AI_MODEL_FAST", "AI_DAILY_LIMIT_BRIEF", "GEMINI_API_KEY", "GOOGLE_API_KEY", "ANTHROPIC_API_KEY"];
  const keep = vars.map((k) => [k, process.env[k]] as const);
  for (const k of vars) delete process.env[k];
  process.env.AI_API_KEY = "test-key";
  // One model in the tier: nothing to hand over to.
  process.env.AI_MODEL_BRIEF = "gemini-flash-latest";
  try {
    const model = "gemini-flash-latest";
    const ok: JsonResult<{ a: number }> = { data: { a: 1 }, model, stopReason: "STOP", usage: null };
    const req = { tier: "brief" as const, system: "s", user: "u", schema: z.object({ a: z.number() }), db };
    const busy = Object.assign(new Error("high demand"), { status: 503 });
    // Answers in turn; an Error is thrown.
    const adapter = (...answers: (JsonResult<{ a: number }> | Error)[]): JsonAdapter => {
      let n = 0;
      return (async () => {
        const a = answers[Math.min(n++, answers.length - 1)];
        if (a instanceof Error) throw a;
        return a;
      }) as JsonAdapter;
    };

    assert.deepEqual((await generateJson(req, { adapter: adapter(busy, ok), pauseMs: 0 })).data, { a: 1 });
    assert.equal(callsToday(db, model), 2, "the 503 and the retry both count");

    await assert.rejects(generateJson(req, { adapter: adapter(busy), pauseMs: 0 }), /high demand/);
    assert.equal(callsToday(db, model), 4, "two requests, then the error goes to the scheduler");

    await assert.rejects(generateJson(req, { adapter: adapter(new TypeError("fetch failed")), pauseMs: 0 }), /fetch failed/);
    assert.equal(callsToday(db, model), 4, "offline: nothing reached the provider");

    const bad = Object.assign(new Error("invalid argument"), { status: 400 });
    await assert.rejects(generateJson(req, { adapter: adapter(bad), pauseMs: 0 }), /invalid argument/);
    assert.equal(callsToday(db, model), 5, "refused by the provider: counted, not retried");

    // One call left: the overload is not retried into an empty budget, and its own error is the one reported.
    for (let i = 0; i < 14; i++) recordCall(db, model);
    await assert.rejects(generateJson(req, { adapter: adapter(busy, ok), pauseMs: 0 }), /high demand/);
    assert.equal(callsToday(db, model), 20);
    await assert.rejects(generateJson(req, { adapter: adapter(ok) }), /daily AI budget for gemini-flash-latest is spent/);

    refundCall(db, "never-called");
    assert.equal(callsToday(db, "never-called"), 0, "a refund never goes below zero");
  } finally {
    for (const [k, v] of keep) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    db.close();
  }
});

test("generateJson: a model that is out of quota, overloaded or gone hands the call to the next one", async () => {
  const db = openDb(":memory:");
  const vars = ["AI_API_KEY", "AI_PROVIDER", "AI_MODEL_BRIEF", "AI_MODEL_FAST", "AI_DAILY_LIMIT_BRIEF", "AI_DAILY_LIMIT_FAST", "GEMINI_API_KEY", "GOOGLE_API_KEY", "ANTHROPIC_API_KEY"];
  const keep = vars.map((k) => [k, process.env[k]] as const);
  for (const k of vars) delete process.env[k];
  Object.assign(process.env, { AI_API_KEY: "test-key", AI_MODEL_BRIEF: "a,b,c", AI_MODEL_FAST: "f" });
  try {
    const req = { tier: "brief" as const, system: "s", user: "u", schema: z.object({ a: z.number() }), db };
    const daily = Object.assign(new Error("Quota exceeded: generate requests per day limit exceeded, limit: 20"), { status: 429 });
    const minute = Object.assign(new Error("Quota exceeded: requests per minute"), { status: 429 });
    const busy = Object.assign(new Error("high demand"), { status: 503 });
    const gone = Object.assign(new Error("models/b is no longer available"), { status: 404 });
    // What each model answers; a model with no entry answers well.
    const asked: string[] = [];
    const adapter = (errors: Record<string, Error>): JsonAdapter =>
      (async (_config: AiConfig, _req: unknown, model: string) => {
        asked.push(model);
        if (errors[model]) throw errors[model];
        return { data: { a: 1 }, model, stopReason: "STOP", usage: null };
      }) as JsonAdapter;
    const run = async (errors: Record<string, Error>, more: object = {}) => {
      asked.length = 0;
      const said: string[] = [];
      const res = await generateJson({ ...req, ...more, log: (m) => said.push(m) }, { adapter: adapter(errors), pauseMs: 0 });
      return { model: res.model, asked: [...asked], said };
    };

    assert.deepEqual(await run({ a: daily }), { model: "b", asked: ["a", "b"], said: ["a: daily quota spent; trying b"] });
    assert.ok(isExhausted(db, "a"), "closed until the quota day changes");
    assert.deepEqual((await run({})).asked, ["b"], "and not asked again");

    assert.deepEqual(await run({ b: busy }), { model: "c", asked: ["b", "c"], said: ["b: overloaded (503); trying c"] });
    assert.deepEqual((await run({ b: minute })).asked, ["b", "c"], "a burst limit passes: b is asked again next time");
    assert.deepEqual([callsToday(db, "a"), callsToday(db, "b"), callsToday(db, "c")], [1, 4, 2], "every request counted on its own model");

    assert.deepEqual((await run({ b: gone })).said, ["b: not available (404); trying c"]);
    assert.ok(isExhausted(db, "b"), "a retired model is left alone for the day");
    assert.equal(callsToday(db, "b"), 4, "and took nothing from a quota");

    // Only c is left: an overload there is retried once, as with a single model.
    await assert.rejects(run({ c: busy }), /high demand/);
    assert.deepEqual(asked, ["c", "c"]);
    assert.deepEqual((await run({ c: busy }, { orFast: true })).asked, ["c", "f"], "the brief goes on to the fast model");

    markExhausted(db, "c");
    await assert.rejects(run({}), /daily AI budget for a, b, c is spent/);
    assert.deepEqual(asked, [], "nothing sent");
    assert.equal((await run({}, { orFast: true })).model, "f");

    await assert.rejects(run({ f: Object.assign(new Error("invalid argument"), { status: 400 }) }, { tier: "fast" }), /invalid argument/);
    assert.equal(handover(new TypeError("fetch failed"), 300), null, "offline: the next model is on the same host");
    assert.equal(handover(new TypeError("fetch failed"), 301_000), "no answer after 5 minutes", "Node gives up on a silent model after five minutes");
    assert.equal(handover(Object.assign(new Error("invalid argument"), { status: 400 }), 301_000), null, "an answer, however late, is not a stall");
  } finally {
    for (const [k, v] of keep) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    db.close();
  }
});

test("wasUnsent, isOverloaded: what a provider error says about the request", () => {
  assert.ok(wasUnsent(new TypeError("fetch failed"), 250));
  assert.ok(!wasUnsent(new TypeError("fetch failed"), 60 * 60_000), "died an hour in (the laptop slept): the provider may have counted it");
  assert.ok(!wasUnsent({ status: 503, message: "high demand" }, 250));
  assert.ok(isOverloaded({ status: 503 }) && isOverloaded({ status: 529 }));
  assert.ok(!isOverloaded({ status: 429 }) && !isOverloaded(new TypeError("fetch failed")));
});

test("isDailyQuotaError: a per-day 429 yes, a per-minute burst or another error no", () => {
  const daily = { status: 429, message: '{"error":{"code":429,"message":"Quota exceeded for metric: generate_content_free_tier_requests ... requests per day limit exceeded"}}' };
  const minute = { status: 429, message: "Quota exceeded: requests per minute per model" };
  assert.ok(isDailyQuotaError(daily));
  assert.ok(!isDailyQuotaError(minute));
  assert.ok(!isDailyQuotaError(new Error("HTTP 503 model overloaded")));
});

test("isoWeek: ISO weeks in Vietnam time", () => {
  assert.equal(isoWeek(Date.UTC(2026, 10, 9, 3)), "2026-W46"); // Monday 9 Nov
  assert.equal(isoWeek(Date.UTC(2026, 10, 8, 16, 59)), "2026-W45"); // Sunday 23:59 in Hanoi
  assert.equal(isoWeek(Date.UTC(2026, 10, 8, 17, 0)), "2026-W46"); // Monday 00:00 in Hanoi
  assert.equal(isoWeek(Date.UTC(2027, 0, 1, 5)), "2026-W53"); // Friday 1 Jan 2027 belongs to 2026's last week
});

test("macro note input: cells as compact text, and only real changes since last week", () => {
  assert.deepEqual(cellText("cpi", { value: 3.71, ts: Date.UTC(2026, 8, 1), freq: "m", status: "warn" }), { s: "3.7 Sep '26 [warn]", v: 3.71 });
  assert.deepEqual(cellText("debt", { value: 127.4, ts: Date.UTC(2026, 0, 1), freq: "y", status: "crit", est: true }), { s: "127 IMF est 2026 [crit]", v: 127.4 });
  assert.deepEqual(cellText("cli", { value: 100.33, ts: Date.UTC(2026, 8, 1), freq: "m", status: null, trend: "up" }), { s: "100.3 Sep '26 rising", v: 100.33 });
  assert.deepEqual(cellText("y10", { value: null, ts: null, freq: null, status: null }), { s: "n/a", v: null });

  const snap = (cpi: string, y10: number, fx: number): StoredMacroNote["snapshot"] => ({
    Japan: { cpi: { s: cpi, v: 0 }, y10: { s: y10.toFixed(2), v: y10 }, fx: { s: fx.toFixed(1), v: fx }, real: { s: "x", v: 1 } },
  });
  assert.deepEqual(changesSince(undefined, snap("2.2 Sep '26", 2.7, -1)), []);
  assert.deepEqual(changesSince(snap("2.0 Aug '26", 2.7, -1), snap("2.2 Sep '26", 2.75, -1.5)), ["Japan cpi: 2.0 Aug '26 → 2.2 Sep '26"], "small market moves are noise");
  assert.deepEqual(changesSince(snap("2.2 Sep '26", 2.4, 1), snap("2.2 Sep '26", 2.7, -2)), ["Japan y10: 2.40 → 2.70", "Japan fx: 1.0 → -2.0"]);
});

test("mapBin: values fall in the class whose lower threshold they reach", () => {
  const t = [-5, -2.5, -0.5, 0.5, 2.5, 5];
  assert.equal(mapBin(-9, t), 0);
  assert.equal(mapBin(-5, t), 1);
  assert.equal(mapBin(0, t), 3);
  assert.equal(mapBin(8.4, t), 6);
  assert.equal(mapBin(1.9, [2, 3, 5, 10, 20]), 0);
  assert.equal(mapBin(25, [2, 3, 5, 10, 20]), 5);
});
