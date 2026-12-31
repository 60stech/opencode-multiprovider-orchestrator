import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { agentFor, buildAgentDefinitions, cascadeFor, unifyTasks, validateConfig } from "../src/core.mjs";
import { ensureAgentPack } from "../src/agent-pack-install.mjs";
import { suggestCascade, suggestTasks } from "../src/suggest.mjs";
import { addQuality, loadBenchmarks, parseBenchmarks, rankModels } from "../src/pricing.mjs";

const e = (p, m) => ({ providerInstanceId: p, modelId: m });
const providers = [{ instanceId: "gh", definitionId: "github-copilot" }, { instanceId: "or", definitionId: "openrouter" }];
const base = { orchestration: [e("gh", "auto")], research: [e("or", "r")], implementation: [e("gh", "auto")], review: [e("or", "v")] };
const names = (tasks) => buildAgentDefinitions({ version: 1, providers, tasks }).map(d => d.name);

test("four groups, four agents; a customised task gets its own", () => {
  assert.deepEqual(names(base), ["orchestrator", "researcher", "coder", "reviewer", "fallback-opencode"]);
  const custom = { ...base, documentation: [e("or", "cheap")], testing: [e("gh", "auto")] };
  assert.deepEqual(names(custom), ["orchestrator", "researcher", "coder", "docs", "reviewer", "fallback-opencode"], "testing repeats its group");
  const config = { providers, tasks: custom }, defs = buildAgentDefinitions(config), of = n => defs.find(d => d.name === n);
  assert.deepEqual([agentFor(config, "testing"), agentFor(config, "documentation"), agentFor(config, "planning")], ["coder", "docs", "researcher"]);
  assert.deepEqual(cascadeFor(config, "planning"), base.research); assert.equal(of("docs").model.id, "cheap");
  assert.match(of("coder").description, /eseguire test/); assert.doesNotMatch(of("coder").description, /documentazione/);
  assert.ok(of("orchestrator").permissions.some(p => p.resource === "docs")); assert.ok(!of("orchestrator").permissions.some(p => p.resource === "tester"));
});
test("older configurations: equal cascades merge, different ones are asked about", () => {
  const session = { ...e("oc", "current-session"), automaticFinalFallback: true };
  const { tasks, conflicts } = unifyTasks({ ...base, testing: [e("gh", "auto"), session], planning: [e("gh", "auto")] });
  assert.deepEqual(Object.keys(tasks).sort(), ["implementation", "orchestration", "planning", "research", "review"]);
  assert.deepEqual(conflicts.map(c => [c.group, c.options.map(o => o.tasks)]), [["research", [["research"], ["planning"]]]]);
  assert.deepEqual(unifyTasks({ debugging: [e("gh", "x")] }).tasks, { implementation: [e("gh", "x")] });
});
test("project agent files of tasks back in their group are retired", () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-groups-")), file = join(dir, ".opencode/agents/docs.md");
  ensureAgentPack(dir, { providers, tasks: { ...base, documentation: [e("or", "cheap")] } }); assert.ok(existsSync(file));
  assert.deepEqual(ensureAgentPack(dir, { providers, tasks: base }).retired, ["docs.md"]); assert.ok(!existsSync(file));
});

const model = (id, general, price, extra = {}) => ({ id, quality: { general, code: general, basis: "published" }, pricing: { input: price, output: price * 4 }, capabilities: { toolCall: true }, ...extra });
const A = { instanceId: "a", models: [model("a1", 100, 0), model("a2", 95, 0), model("a3", 90, 0), model("a4", 85, 0), model("a5", 80, 0), model("blind", 100, 0, { capabilities: { toolCall: false } })] };
const B = { instanceId: "b", models: [model("b1", 20, 5), model("current-session", 100, 0)] };
test("five models from two providers: both are always there", () => {
  const { entries, leftOut } = suggestCascade({ providers: [A, B], task: "implementation", count: 5 });
  assert.deepEqual(entries.map(x => x.modelId), ["a1", "b1", "a2", "a3", "a4"]); assert.deepEqual(leftOut, []);
  assert.equal(suggestCascade({ providers: [B], task: "implementation", count: 5 }).entries.length, 1, "never pads with duplicates");
  assert.deepEqual(suggestCascade({ providers: [A, B], task: "implementation", count: 1 }).leftOut, ["b"]);
});
test("variants of one model come last; priority first; reviewer leads with another provider", () => {
  const v = { instanceId: "v", models: [model("x/big:free", 90, 0), model("x/big", 90, 1), model("x/other", 30, 1)] };
  assert.deepEqual(suggestCascade({ providers: [v], task: "research", count: 3 }).entries.map(x => x.modelId), ["x/big:free", "x/other", "x/big"]);
  assert.equal(suggestCascade({ providers: [A, { ...B, priority: true }], task: "research", count: 2 }).entries[0].providerInstanceId, "b");
  const { tasks } = suggestTasks({ providers: [A, B], tasks: ["review", "implementation"], count: 2 });
  assert.deepEqual([tasks.implementation[0].providerInstanceId, tasks.review[0].providerInstanceId], ["a", "b"]);
  assert.equal(suggestTasks({ providers: [A, B], tasks: ["review"], count: 2, coderProvider: "a", reviewerDifferentFromCoder: false }).tasks.review[0].providerInstanceId, "a");
});
test("quality/price weight", () => {
  const models = [model("top", 100, 10), model("cheap", 40, 0.05), model("free-weak", 20, 0), model("free-good", 45, 0)];
  const first = w => rankModels(models, "implementation", w)[0].model.id;
  assert.deepEqual([first(0), first(100)], ["free-good", "top"]);
});
test("published scores: normalised, matched across names, low when missing", () => {
  const ai = (id, i, extra = {}) => ({ id, benchmarks: { artificial_analysis: { intelligence_index: i, engineering_index: null, coding_agent_index: null, ...extra } } });
  const b = parseBenchmarks({ data: [ai("x/best", 60), ai("x/flash-1.1", 30, { coding_agent_index: 60 }), ai("x/flash-1.1-1214", 45), ai("x/low", 12), { id: "~x/latest", alias_target: { slug: "x/best" } }, { id: "x/none", benchmarks: { design_arena: [] } }] });
  const q = id => addQuality([{ id }], b)[0].quality;
  assert.deepEqual(q("x/best:free"), { general: 100, code: 100, basis: "published" });
  assert.deepEqual(q("flash-1.1-free"), { general: 50, code: 75, basis: "published" });
  assert.equal(q("~x/latest").general, 100); assert.equal(q("big-pickle").basis, "none"); assert.ok(q("big-pickle").general <= 50);
  assert.equal(parseBenchmarks({}), null); assert.deepEqual(addQuality([{ id: "a" }], null), [{ id: "a" }]);
});
test("policy limits", () => {
  const ok = policy => validateConfig({ version: 1, providers, tasks: base, policy }).ok;
  assert.deepEqual([{ modelsPerTask: 5, qualityWeight: 70 }, { modelsPerTask: 11 }, { qualityWeight: 101 }].map(ok), [true, false, false]);
});
test("missing index: estimated from Design Arena only when the two sources agree", () => {
  const m = (i, index, elo) => ({ id: `x/m${i}x`, benchmarks: { artificial_analysis: index == null ? null : { intelligence_index: index }, design_arena: [{ arena: "models", elo }] } });
  const data = Array.from({ length: 20 }, (_, i) => m(i, 10 + i * 2, 1000 + i * 20));
  const q = (list) => addQuality([{ id: "new" }], parseBenchmarks({ data: list }))[0].quality;
  const fresh = { ...m(0, null, 1190), id: "x/new" };
  assert.deepEqual(q([...data, fresh]), { general: 60, code: 60, basis: "estimated" });
  assert.equal(q([...data.map((x, i) => m(i, 10 + (i * 7) % 20, 1000 + i * 20)), fresh]).basis, "none");
});
test("scores: read again after 24 hours, last copy kept when offline", async () => {
  let calls = 0, saved = null, up = true; const H = 3600e3, store = { read: () => saved, write: d => { saved = d; } };
  const fetchImpl = async () => { calls++; if (!up) throw new Error("offline"); return { ok: true, json: async () => ({ data: [{ id: "x/a", benchmarks: { artificial_analysis: { intelligence_index: 50 } } }] }) }; };
  const at = now => loadBenchmarks({ fetchImpl, store, now });
  await at(100 * H); await at(120 * H); assert.equal(calls, 1);
  assert.equal((await at(125 * H)).readAt, 125 * H); up = false;
  assert.equal((await at(150 * H)).readAt, 125 * H); assert.equal(calls, 3); assert.equal(saved.scores.length, 2);
});
test("autocomplete is optional, hidden, and never delegated to", () => {
  const config = { version: 1, providers, tasks: { ...base, autocomplete: [e("or", "anthropic/claude-haiku-5.5")] } }, defs = buildAgentDefinitions(config), of = (n) => defs.find((d) => d.name === n);
  assert.deepEqual([of("completer").hidden, of("completer").model.id], [true, "anthropic/claude-haiku-5.5"]); assert.doesNotMatch(of("orchestrator").system, /completer/);
  assert.ok(!of("orchestrator").permissions.some((p) => p.resource === "completer")); assert.ok(!names(base).includes("completer"));
  assert.deepEqual(unifyTasks(config.tasks).tasks.autocomplete, config.tasks.autocomplete);
  assert.ok(!validateConfig({ ...config, tasks: { ...base, autocomplete: [e("or", "current-session")] } }).ok); assert.ok(validateConfig(config).ok);
  const list = [{ instanceId: "or", models: ["z/best", "openai/gpt-6-luna-pro", "openai/gpt-6-luna", "~anthropic/claude-haiku-5.5", "anthropic/claude-haiku-5.5"].map((id) => ({ id })) }];
  assert.deepEqual(suggestTasks({ providers: list, tasks: ["autocomplete"], count: 3 }).tasks.autocomplete.map((x) => x.modelId), ["anthropic/claude-haiku-5.5", "openai/gpt-6-luna"]);
});
