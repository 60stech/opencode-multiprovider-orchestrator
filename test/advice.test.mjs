import test from "node:test";
import assert from "node:assert/strict";
import { createAdvisor, findAdvice, formatAdvice } from "../src/advice.mjs";

const e = (p, m) => ({ providerInstanceId: p, modelId: m });
const m = (providerID, id, input, extra = {}) => ({ providerID, id, enabled: true, status: "active", capabilities: { tools: true }, cost: [{ input, output: input * 4 }], ...extra });
const s = (n) => ({ general: n, code: n, basis: "published" });
const benchmarks = { readAt: 0, scores: new Map([["now", s(50)], ["good", s(70)], ["cheap", s(48)], ["weak", s(20)], ["top", s(100)], ["old", s(90)]]), unknown: { general: 20, code: 20, basis: "none" } };
const config = (first, policy = {}) => ({ version: 1, policy, providers: [{ instanceId: "or", definitionId: "openrouter" }, { instanceId: "gh", definitionId: "github-copilot" }, { instanceId: "oc", definitionId: "opencode" }], tasks: { implementation: [first] } });
const advice = (models, first = e("or", "now")) => findAdvice({ config: config(first), models: [m("openrouter", "now", 1), ...models], benchmarks }).map((i) => i.to);

test("only clear gains, only usable models of configured providers", () => {
  assert.deepEqual(advice([m("openrouter", "good", 1)]), ["openrouter/good"]);
  assert.deepEqual(advice([m("openrouter", "cheap", 0.5)]), ["openrouter/cheap"]);
  assert.deepEqual(advice([m("openrouter", "cheap", 0.8), m("openrouter", "top", 5), m("openrouter", "weak", 0), m("openrouter", "mystery", 0)]), []);
  assert.deepEqual(advice([m("anthropic", "good", 0), m("openrouter", "old", 0, { status: "deprecated" }), m("openrouter", "good", 0, { capabilities: { tools: false } })]), []);
});
test("nothing to compare: session model, model without score", () => {
  const good = m("openrouter", "good", 0);
  assert.deepEqual(advice([good], e("oc", "current-session")), []);
  assert.deepEqual(advice([good, m("github-copilot", "auto", 0)], e("gh", "auto")), []);
});
test("message", () => {
  const item = { task: "implementation", from: "a/x", to: "b/y", quality: [50, 60], costUsd: [0.1, 0.05] };
  assert.match(formatAdvice([item]), /^Sviluppo: b\/y invece di a\/x \(qualità 50 → 60, costo stimato -50%\)\nNulla è cambiato/);
  assert.match(formatAdvice([{ ...item, costUsd: [0, 0] }]), /stesso costo/); assert.match(formatAdvice([{ ...item, costUsd: [0.1, 0] }]), /gratuito/); assert.match(formatAdvice(Array(5).fill(item)), /e altri 2/);
});
test("once a day, each advice shown once, silent when offline", async () => {
  const store = new Map(), H = 3600e3; let now = 100 * H, reads = 0, events = 0, scores = () => ({ ...benchmarks, readAt: now }), models = [m("openrouter", "now", 1), m("openrouter", "good", 1)];
  const make = (first = e("or", "now")) => createAdvisor({ storage: { get: async (k) => store.get(k), set: async (k, v) => { store.set(k, v); } }, file: "f", config: config(first), listModels: async () => models, loadScores: async () => { reads++; return scores(); }, onAdvice: () => { events++; }, now: () => now });
  let a = make(); await Promise.all([a.check(), a.check()]); await a.check(); assert.deepEqual([reads, events], [1, 1]);
  const { id, items } = await a.pending(); assert.equal(items.length, 1); await a.seen(id); assert.equal((await a.pending()).items.length, 0);
  now += 25 * H; await a.check(); assert.deepEqual([reads, events], [2, 1], "same advice: silent");
  models.push(m("openrouter", "top", 1)); now += 25 * H; await a.check(); assert.equal(events, 2);
  scores = () => null; now += 25 * H; await a.check(); await a.check(); assert.equal(reads, 5, "retries until it can read");
  scores = () => ({ ...benchmarks, readAt: now }); a = make(e("or", "top")); assert.equal((await a.pending()).items.length, 0); await a.check(); assert.equal(events, 2, "changed configuration: checked at once");
});
