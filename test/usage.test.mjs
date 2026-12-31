import test from "node:test";
import assert from "node:assert/strict";
import { createUsageReader, formatReset, formatUsage, formatUsageShort, mainMeter, openCodeProvider, parseCopilot, parseOpenRouter, usageBar, usageLevel } from "../src/usage.mjs";

const NOW = Date.UTC(2026, 11, 30, 16);
const copilot = { quota_reset_date_utc: "2027-01-01T00:00:00.000Z", quota_snapshots: {
  chat: { entitlement: 200, quota_remaining: 185.9, has_quota: true, unlimited: false },
  completions: { entitlement: 2000, quota_remaining: 1935, has_quota: true, unlimited: false },
  premium_interactions: { entitlement: 0, quota_remaining: 0, has_quota: false, unlimited: false } } };

test("OpenRouter: free requests have a total, a key without a cap gets no percentage", () => {
  const [spend, free] = parseOpenRouter({ limit: null, limit_remaining: null, usage_monthly: 0.5, free_model_daily_requests: { used: 750, limit: 1000, remaining: 250 } }, NOW);
  assert.equal(spend.percent, null); assert.equal(usageLevel(spend), "none"); assert.equal(formatUsage(spend, NOW), "$0,50 · nessun limite sulla chiave");
  assert.equal(free.percent, 75); assert.equal(usageLevel(free), "warn"); assert.equal(formatUsage(free, NOW), "750 / 1000 richieste · si azzera tra 8h");
  const [capped] = parseOpenRouter({ limit: 10, limit_remaining: 1 }, NOW);
  assert.equal(capped.percent, 90); assert.equal(usageLevel(capped), "high");
});
test("OpenRouter: the cap resets by UTC day, Monday week or month", () => {
  const reset = (limit_reset, now = NOW) => parseOpenRouter({ limit: 10, limit_remaining: 5, limit_reset }, now)[0].resetsAt;
  assert.deepEqual(["daily", "weekly", "monthly", null].map(r => reset(r)), [Date.UTC(2026, 11, 31), Date.UTC(2027, 0, 4), Date.UTC(2027, 0, 1), null]);
  assert.equal(reset("weekly", Date.UTC(2027, 0, 3, 12)), Date.UTC(2027, 0, 4));
  assert.equal(reset("weekly", Date.UTC(2027, 0, 4, 0)), Date.UTC(2027, 0, 11));
});
test("Copilot: quotas the plan lacks and editor completions are not shown", () => {
  const meters = parseCopilot(copilot);
  assert.deepEqual(meters.map(m => m.label), ["Chat"]); assert.ok(Math.abs(meters[0].percent - 7.05) < 0.001);
  assert.equal(formatUsage(meters[0], NOW), "14,1 / 200 crediti · si azzera tra 32h");
});
test("OpenCode: Go windows, or no limit reported", () => {
  const p = openCodeProvider({ go: { rolling: { percent: 31, limited: false, resetsAt: NOW + 7200e3 }, weekly: { percent: 95, limited: true, resetsAt: NOW }, monthly: { percent: 10, limited: false, resetsAt: NOW } }, budgets: [] });
  assert.deepEqual(p.meters.map(m => usageLevel(m)), ["ok", "full", "ok"]);
  assert.equal(openCodeProvider({ budgets: [] }).note, "nessun limite comunicato"); assert.equal(openCodeProvider(null).meters.length, 0);
});
test("levels, bar and reset", () => {
  assert.deepEqual([69.9, 70, 90, 100].map(percent => usageLevel({ percent })), ["ok", "warn", "high", "full"]);
  assert.equal(usageLevel({ percent: 50 }, { warn: 40, high: 60 }), "warn");
  assert.deepEqual([0, 1, 50, 130].map(p => usageBar(p)), ["░░░░░░░░░░", "█░░░░░░░░░", "█████░░░░░", "██████████"]);
  assert.equal(formatUsageShort(parseCopilot(copilot)[0], NOW), "14/200 ↻ 32h");
  assert.equal(formatReset(NOW - 1, NOW), ""); assert.equal(formatReset(NOW + 5 * 86400e3, NOW), "si azzera tra 5g");
});
test("reader: each key goes only to its provider, results are cached and carry no secrets", async () => {
  const calls = []; let time = NOW, fail = false;
  const integration = { get: async ({ integrationID: id }) => ({ data: { connections: [{ id, label: "personale" }] } }), connection: { resolve: async c => c.id === "openrouter" ? { type: "key", key: "sk-secret" } : { type: "oauth", refresh: "gho-secret", access: "x" } } };
  const read = createUsageReader({ integration, now: () => time, fetchImpl: async (url, o) => { calls.push([new URL(url).host, o.headers.authorization]); return fail ? { ok: false, status: 401 } : { ok: true, json: async () => url.includes("openrouter") ? { data: { limit: 10, limit_remaining: 5 } } : copilot }; } });
  const [first] = await Promise.all([read(), read()]);
  assert.deepEqual(calls, [["openrouter.ai", "Bearer sk-secret"], ["api.github.com", "Bearer gho-secret"]]);
  assert.deepEqual(first.providers.map(p => p.id), ["openrouter", "github-copilot"]); assert.ok(!JSON.stringify(first).includes("secret"));
  assert.deepEqual(JSON.parse(JSON.stringify(first)), first);
  time += 60_000; await read(); assert.equal(calls.length, 2); fail = true;
  const forced = await read({ force: true }); assert.equal(calls.length, 4); assert.equal(forced.providers[0].note, "limiti non disponibili (HTTP 401)");
  assert.deepEqual((await createUsageReader({ integration: { get: async () => ({ data: { connections: [] } }) } })()).providers, []);
});
test("one row per account, named only when there are several; main meter is the closest to its limit", async () => {
  const integration = { get: async ({ integrationID }) => ({ data: { connections: integrationID === "openrouter" ? [{ label: "personale" }, { label: "lavoro" }] : [] } }), connection: { resolve: async c => ({ type: "key", key: c.label }) } };
  const { providers } = await createUsageReader({ integration, fetchImpl: async () => ({ ok: true, json: async () => ({ data: { limit: 10, limit_remaining: 8, free_model_daily_requests: { used: 500, limit: 1000 } } }) }) })();
  assert.deepEqual(providers.map(p => p.label), ["OpenRouter (personale)", "OpenRouter (lavoro)"]);
  assert.equal(mainMeter(providers[0]).label, "Modelli gratuiti, oggi"); assert.equal(mainMeter({ meters: [] }), null);
});
test("an account connected or removed shows up at once, even with recent rows in the cache", async () => {
  let list = [{ id: "a", label: "uno" }], calls = 0;
  const integration = { get: async ({ integrationID }) => ({ data: { connections: integrationID === "openrouter" ? list : [] } }), connection: { resolve: async c => ({ type: "key", key: c.id }) } };
  const read = createUsageReader({ integration, now: () => NOW, fetchImpl: async () => { calls++; return { ok: true, json: async () => ({ data: { limit: 10, limit_remaining: 8 } }) }; } });
  assert.equal((await read()).providers.length, 1); await read(); assert.equal(calls, 1);
  list = [...list, { id: "b", label: "due" }];
  assert.deepEqual((await read()).providers.map(p => p.account), ["uno", "due"]); await read(); assert.equal(calls, 3);
  list = [list[1]]; assert.equal((await read()).providers.length, 1);
});
