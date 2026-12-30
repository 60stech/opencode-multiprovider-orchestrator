import test from "node:test"; import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { AGENT_MARKER, buildAgentDefinitions, generateAgentPack, resolveTaskModel } from "../src/core.mjs";
import { CONFIG_FILE, configTargets, locateConfig } from "../src/config-locate.mjs";
import { checkConfigModels, listOpenCodeModels, parseRunOutput, testModel } from "../src/model-check.mjs";

const e = (providerInstanceId, modelId) => ({ providerInstanceId, modelId });
const config = (orchestration) => ({ version: 1, providers: [
  { instanceId: "oc", definitionId: "opencode" }, { instanceId: "gh", definitionId: "github-copilot" },
  { instanceId: "or", definitionId: "openrouter" }, { instanceId: "ol", definitionId: "ollama-cloud", accessMethod: "api-key" }],
  tasks: { orchestration, implementation: [e("or", "z/glm:free"), e("oc", "current-session")], review: [e("ol", "kimi:cloud")] } });
const copilot = { providerID: "github-copilot", id: "auto" };

test("cascade order is respected; current-session means session model", () => {
  assert.equal(resolveTaskModel(config([e("oc", "current-session")]), "orchestration"), null);
  assert.equal(resolveTaskModel(config([e("oc", "current-session"), e("gh", "auto")]), "orchestration"), null);
  assert.deepEqual(resolveTaskModel(config([e("gh", "auto"), e("oc", "current-session")]), "orchestration"), copilot);
  assert.deepEqual(resolveTaskModel(config([]), "review"), { providerID: "ollama-cloud", id: "kimi:cloud" });
  const files = generateAgentPack(config([e("gh", "auto")]));
  assert.match(files[".opencode/agents/orchestrator.md"], /model: github-copilot\/auto/);
  assert.doesNotMatch(files[".opencode/agents/fallback-opencode.md"], /^model:/m);
});

test("project config wins, otherwise the global one is inherited", () => {
  const home = mkdtempSync(join(tmpdir(), "mpo-home-")), root = mkdtempSync(join(tmpdir(), "mpo-prj-")), sub = join(root, "sub");
  mkdirSync(sub); const loc = { directory: sub, project: { directory: root } };
  assert.equal(locateConfig(loc, { home }), null);
  writeFileSync(join(home, CONFIG_FILE), '{"version":1}');
  assert.equal(locateConfig(loc, { home }).scope, "global");
  assert.equal(locateConfig({ directory: home }, { home }).scope, "global");
  writeFileSync(join(root, CONFIG_FILE), '{"version":2}');
  assert.deepEqual([locateConfig(loc, { home }).scope, locateConfig(loc, { home }).config.version], ["project", 2]);
  writeFileSync(join(root, CONFIG_FILE), "{broken");
  assert.equal(locateConfig(loc, { home }).config, null);
  assert.equal(configTargets(home, { home }).project, null);
});

// index.mjs needs @opencode/plugin, which npm ci installs.
const plugin = await import("../src/index.mjs").catch((err) => { if (err.code !== "ERR_MODULE_NOT_FOUND") throw err; return null; });
const skip = plugin ? false : "@opencode/plugin non installato";
function editor(initial = {}) {
  const agents = new Map(Object.entries(initial)); const out = { agents, defaultAgent: null };
  return Object.assign(out, { get: (n) => agents.get(n), default: (n) => { out.defaultAgent = n; },
    update(n, f) { const a = agents.get(n) || { permissions: [] }; agents.set(n, a); f(a); } });
}
test("agents get their models even when the orchestrator has none", { skip }, () => {
  const ed = editor(); plugin.applyAgents(ed, buildAgentDefinitions(config([e("oc", "current-session")])), "global");
  assert.equal(ed.agents.get("orchestrator").model, undefined);
  assert.deepEqual(ed.agents.get("coder").model, { providerID: "openrouter", id: "z/glm:free" });
  assert.equal(ed.agents.get("coder").mode, "subagent"); assert.equal(ed.defaultAgent, "orchestrator");
});
test("global config leaves project agents alone and refreshes its own", { skip }, () => {
  const ed = editor({ coder: { description: "mio", model: "x", permissions: [] }, orchestrator: { description: AGENT_MARKER, model: "vecchio", permissions: [] } });
  plugin.applyAgents(ed, buildAgentDefinitions(config([])), "global");
  assert.equal(ed.agents.get("coder").model, "x"); assert.equal(ed.agents.get("orchestrator").model, undefined);
});
test("only the root orchestrator session is switched", { skip }, async () => {
  const run = async (info) => { const calls = []; await plugin.governOrchestratorModel({ get: async () => info, switchModel: async (c) => calls.push(c) }, "s", copilot); return calls; };
  assert.deepEqual(await run({ agent: "orchestrator" }), [{ sessionID: "s", model: copilot }]);
  assert.deepEqual(await run({ agent: "coder", parentID: "p" }), []);
  assert.deepEqual(await run({ agent: "orchestrator", parentID: "p" }), []);
  assert.deepEqual(await run({ agent: "plan" }), []);
  assert.deepEqual(await run({ agent: "orchestrator", model: copilot }), []);
});
test("setup reads the open project, not process.cwd()", { skip }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-loc-")); writeFileSync(join(dir, CONFIG_FILE), JSON.stringify(config([e("gh", "auto")])));
  const ed = editor(); let hook = null;
  await plugin.default.setup({ location: { directory: dir, project: { directory: dir } }, storage: { async set() {} }, command: { async transform() {} },
    event: { async *subscribe() {} }, agent: { async transform(f) { f(ed); } }, session: { async hook(n) { hook = n; } } });
  assert.deepEqual(ed.agents.get("orchestrator").model, copilot); assert.equal(hook, "prompt");
  assert.ok(existsSync(join(dir, ".opencode/agents/coder.md")));
});

test("recognition: listed, missing, session, CLI unavailable", async () => {
  const cfg = config([e("oc", "current-session"), e("gh", "auto")]);
  const list = await listOpenCodeModels({ run: async (args) => { assert.deepEqual(args, ["models"]); return { ok: true, stdout: "github-copilot/auto\r\nopenrouter/z/glm:free\n" }; } });
  const { models, unrecognized } = await checkConfigModels(cfg, { list });
  const status = Object.fromEntries(models.map(m => [m.key, m.status]));
  assert.deepEqual(status, { "oc/current-session": "session", "gh/auto": "recognized", "or/z/glm:free": "recognized", "ol/kimi:cloud": "unrecognized" });
  assert.equal(unrecognized.length, 1);
  assert.equal((await checkConfigModels(cfg, { list: { ok: false, error: "x" } })).unrecognized.length, 0);
});
test("real test: reply, missing credit, unavailable model, unsafe id", async () => {
  const cfg = config([]); const line = (o) => JSON.stringify(o);
  let args; const ok = await testModel(cfg, e("gh", "auto"), { run: async (a) => { args = a; return { ok: true, stdout: line({ type: "text", part: { text: "OK" } }) }; } });
  assert.equal(ok.status, "verified"); assert.deepEqual(args.slice(0, 5), ["run", "--model", "github-copilot/auto", "--agent", "build"]);
  assert.equal(parseRunOutput({ stdout: line({ type: "error", error: { type: "provider.quota", status: 402, message: "credits" } }) }).kind, "quota_or_credits");
  assert.equal(parseRunOutput({ stdout: line({ type: "error", error: { type: "provider.no-route", message: "Model unavailable: a/b" } }) }).kind, "model_unavailable");
  assert.equal(parseRunOutput({ timedOut: true }).kind, "timeout_or_network");
  assert.equal(parseRunOutput({ ok: true, stdout: "" }).ok, false);
  const bad = await testModel(cfg, e("gh", "a&calc"), { run: async () => assert.fail("must not run") });
  assert.equal(bad.ok, false);
});
