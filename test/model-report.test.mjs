import test from "node:test";
import assert from "node:assert/strict";
import { behaviour, formatModelReport, modelReport } from "../src/model-report.mjs";

const reply = (ref, { agent = "researcher", s = 2, error } = {}) => { const [providerID, ...id] = ref.split("/"); return { type: "assistant", agent, model: { providerID, id: id.join("/") }, time: { created: 0, completed: s * 1000 }, tokens: {}, error }; };
const many = (n, ...a) => Array.from({ length: n }, () => reply(...a));
test("errors count only when they are the model's; auto adds up what GitHub picked", () => {
  const b = behaviour([...many(3, "openrouter/a"), reply("openrouter/a", { error: { type: "aborted", message: "Step interrupted" } }), reply("openrouter/a", { error: { message: "Unsupported parameter: 'temperature'" } }), reply("openrouter/a", { error: { message: "no credits" } }),
    reply("github-copilot/gpt-6-luna", { s: 4 }), reply("openrouter/a", { agent: "build" }), { type: "user" }],
  [{ from: "openrouter/a (Work)", reason: "troppe richieste" }, { from: "openrouter/a", reason: "in pausa 5 min dopo un errore" }]);
  assert.deepEqual([b.get("openrouter/a").replies, b.get("openrouter/a").failures, b.get("openrouter/a").seconds], [3, 2, 2]);
  assert.deepEqual([b.get("github-copilot/auto").replies, b.get("github-copilot/auto").seconds, [...b.get("github-copilot/auto").picked]], [1, 4, [["gpt-6-luna", 1]]]);
});
const q = (n) => ({ general: n, code: n, basis: "published" }), price = (input) => [{ input, output: input * 5 }];
const setup = (messages, policy = {}, extra = []) => modelReport({ messages, days: 30,
  config: { version: 1, policy: { modelsPerTask: 3, ...policy }, providers: [{ instanceId: "or", definitionId: "openrouter" }, { instanceId: "gh", definitionId: "github-copilot" }],
    tasks: { research: [{ providerInstanceId: "or", modelId: "b" }, { providerInstanceId: "or", modelId: "gone" }, { providerInstanceId: "gh", modelId: "auto" }] } },
  benchmarks: { scores: new Map([["a", q(60)], ["b", q(58)]]), unknown: { general: 20, code: 20, basis: "none" } },
  models: [{ id: "a", providerID: "openrouter", cost: price(1) }, { id: "b", providerID: "openrouter", cost: price(1) }, { id: "auto", providerID: "github-copilot", cost: [] }, ...extra] });
const research = (r) => r.groups.find((g) => g.id === "research");
test("the user's data moves the order; weights add up and follow the page's choice", () => {
  const order = (m, p) => research(setup(m, p)).suggested.filter((s) => s.ref.startsWith("openrouter")).map((s) => s.ref);
  assert.deepEqual(order([]), ["openrouter/a", "openrouter/b"], "without data: quality and price");
  assert.deepEqual(order([...many(20, "openrouter/a"), ...many(10, "openrouter/a", { error: { message: "down" } })]), ["openrouter/b", "openrouter/a"]);
  for (const w of [0, 50, 100]) { const s = research(setup([], { qualityWeight: w })).share; assert.ok(Math.abs(s.quality + s.price + s.reliability + s.speed - 1) < 1e-9); if (w === 0) assert.equal(s.quality, 0); }
  const g = research(setup([])); assert.deepEqual(g.others.map((o) => [o.ref, o.missing]), [["openrouter/gone", true]]); assert.equal(g.suggested.find((s) => s.ref === "openrouter/b").now, 1); assert.equal(g.same, false);
});
test("auto: successes and times, plus the quality of the models picked when known; never a price", () => {
  const score = (m) => research(setup(m)).suggested.find((s) => s.ref === "github-copilot/auto");
  const none = score([]), good = score(many(30, "github-copilot/x", { s: 1 })), bad = score([...many(15, "github-copilot/x", { s: 9 }), ...many(15, "github-copilot/x", { error: { message: "down" } })]);
  const mixed = score([...many(30, "github-copilot/a"), ...many(10, "github-copilot/b"), ...many(5, "github-copilot/x")]); assert.deepEqual([mixed.quality, mixed.basis, mixed.costUsd], [60, "estimated", null]);
  assert.equal(none.score, 50); assert.ok(good.score > 80 && bad.score < 30, `${good.score} ${bad.score}`); assert.equal(good.costUsd, null);
  const text = formatModelReport(setup(many(30, "github-copilot/x", { s: 1 }))); assert.match(text, /la qualità non è stimabile \(x\), senza prezzo/); assert.match(text, /auto \| \d+ \| n\/d \| n\/d \| 0 su 30 \| 1,0 s \| 3° \|/); assert.match(text, /gone \(non più disponibile\)/);
});
