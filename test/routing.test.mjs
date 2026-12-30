import test from "node:test"; import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { AGENT_MARKER, buildAgentDefinitions, generateAgentPack, resolveTaskModel } from "../src/core.mjs";
import { CONFIG_FILE, configTargets, locateConfig } from "../src/config-locate.mjs";
import { retireAgentFiles } from "../src/agent-pack-install.mjs";
import { writeConfigWithBackup } from "../src/setup.mjs";
import { discoverModels } from "../src/discovery.mjs";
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
  assert.equal(ed.agents.get("coder").mode, "subagent"); assert.equal(ed.defaultAgent, null, "MPO is used only on request");
});
test("global config leaves project agents alone and refreshes its own", { skip }, () => {
  const ed = editor({ coder: { description: "mio", model: "x", permissions: [] }, orchestrator: { description: AGENT_MARKER, model: "vecchio", permissions: [] } });
  plugin.applyAgents(ed, buildAgentDefinitions(config([])), "global");
  assert.equal(ed.agents.get("coder").model, "x"); assert.equal(ed.agents.get("orchestrator").model, undefined);
});

const { runMpoCommand } = await import("../src/mpo-command.mjs");
function fakeCtx(info) {
  const store = new Map();
  return { info, store, storage: { get: async k => store.get(k), set: async (k, v) => store.set(k, v), remove: async k => store.delete(k) },
    model: { default: async () => ({ data: { providerID: "opencode", id: "base" } }) },
    session: { get: async () => ({ ...info }), switchAgent: async ({ agent }) => { info.agent = agent; }, switchModel: async ({ model }) => { info.model = model; } } };
}
const mpo = (ctx, text) => runMpoCommand(ctx, { sessionID: "s", prompt: { text } }, copilot);
test("/mpo on and off switch the session and restore agent and model", async () => {
  const mine = { providerID: "openrouter", id: "x" }; const ctx = fakeCtx({ agent: "plan", model: mine });
  await assert.rejects(() => mpo(ctx, ""), /SPENTO/);
  await mpo(ctx, "on"); assert.deepEqual(ctx.info, { agent: "orchestrator", model: copilot });
  await assert.rejects(() => mpo(ctx, ""), /ATTIVO/);
  await mpo(ctx, " ON "); // twice: must not overwrite what to restore
  await mpo(ctx, "off"); assert.deepEqual(ctx.info, { agent: "plan", model: mine }); assert.equal(ctx.store.size, 0);
});
test("/mpo edge cases: new session, manual change, subagent, unknown argument", async () => {
  let ctx = fakeCtx({}); await mpo(ctx, "on"); await mpo(ctx, "off");
  assert.deepEqual(ctx.info, { agent: "build", model: { providerID: "opencode", id: "base" } });
  ctx = fakeCtx({ agent: "build" }); await mpo(ctx, "on"); ctx.info.agent = "plan"; await mpo(ctx, "off"); assert.equal(ctx.info.agent, "plan");
  await assert.rejects(() => mpo(fakeCtx({ agent: "coder", parentID: "p" }), "on"), /principale/);
  await assert.rejects(() => mpo(fakeCtx({}), "ciao"), /\/mpo on/);
});
test("setup reads the open project, not process.cwd()", { skip }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-loc-")); writeFileSync(join(dir, CONFIG_FILE), JSON.stringify(config([e("gh", "auto")])));
  const ed = editor(); const hooks = [];
  await plugin.default.setup({ location: { directory: dir, project: { directory: dir } }, storage: { async set() {} }, command: { async transform() {} },
    event: { async *subscribe() {} }, agent: { async transform(f) { f(ed); } }, session: { async hook(n) { hooks.push(n); } } });
  assert.deepEqual(ed.agents.get("orchestrator").model, copilot); assert.deepEqual(hooks, ["prompt", "retry"]);
  assert.ok(existsSync(join(dir, ".opencode/agents/coder.md")));
});

test("OpenCode as provider: session model or one of its own models", async () => {
  const instance = { instanceId: "oc", definitionId: "opencode" };
  const ok = await discoverModels(instance, { pricing: false, execImpl: async () => ({ stdout: "github-copilot/auto\nopencode/big-pickle\n" }) });
  assert.deepEqual(ok.models.map(m => m.id).sort(), ["big-pickle", "current-session"]);
  const offline = await discoverModels(instance, { pricing: false, execImpl: async () => { throw new Error("ENOENT"); } });
  assert.deepEqual(offline.models.map(m => m.id), ["current-session"]);
  assert.deepEqual(resolveTaskModel(config([e("oc", "big-pickle")]), "orchestration"), { providerID: "opencode", id: "big-pickle" });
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
  const cwd = join(mkdtempSync(join(tmpdir(), "mpo-test-")), "model-test");
  let args; const ok = await testModel(cfg, e("gh", "auto"), { cwd, run: async (a, o) => { args = a; assert.equal(o.cwd, cwd); return { ok: true, stdout: line({ type: "text", part: { text: "OK" } }) }; } });
  assert.equal(ok.status, "verified"); assert.ok(existsSync(cwd), "opencode reload needs the folder to survive"); assert.deepEqual(args.slice(0, 5), ["run", "--model", "github-copilot/auto", "--agent", "build"]);
  assert.equal(parseRunOutput({ stdout: line({ type: "error", error: { type: "provider.quota", status: 402, message: "credits" } }) }).kind, "quota_or_credits");
  assert.equal(parseRunOutput({ stdout: line({ type: "error", error: { type: "provider.no-route", message: "Model unavailable: a/b" } }) }).kind, "model_unavailable");
  assert.equal(parseRunOutput({ timedOut: true }).kind, "timeout_or_network");
  assert.equal(parseRunOutput({ ok: true, stdout: "" }).ok, false);
  const bad = await testModel(cfg, e("gh", "a&calc"), { run: async () => assert.fail("must not run") });
  assert.equal(bad.ok, false);
});

test("orchestrator can only work through MPO agents", () => {
  const { permissions } = buildAgentDefinitions(config([e("oc", "big-pickle")])).find(d => d.name === "orchestrator");
  const effect = (action, resource) => permissions.filter(p => p.action === action && (p.resource === "*" || p.resource === resource)).at(-1)?.effect;
  for (const action of ["shell", "edit", "webfetch"]) assert.equal(effect(action, "x"), "deny");
  for (const action of ["read", "glob", "grep"]) assert.notEqual(effect(action, "x"), "deny", "short readings need no subagent");
  assert.deepEqual(["researcher", "coder", "fallback-opencode", "explore", "general"].map(n => effect("subagent", n)), ["allow", "allow", "allow", "deny", "deny"]);
});
test("global configuration: old MPO agent files are moved to a backup, user files stay", () => {
  const home = mkdtempSync(join(tmpdir(), "mpo-retire-")), agents = join(home, ".opencode", "agents");
  assert.deepEqual(retireAgentFiles(home), { moved: [], backupDir: null });
  mkdirSync(agents, { recursive: true });
  const content = generateAgentPack(config([e("oc", "big-pickle")]))[".opencode/agents/researcher.md"];
  writeFileSync(join(agents, "researcher.md"), content); writeFileSync(join(agents, "mine.md"), "mio agente");
  const { moved, backupDir } = retireAgentFiles(home);
  assert.deepEqual(moved, ["researcher.md"]); assert.equal(readFileSync(join(backupDir, "researcher.md"), "utf8"), content);
  assert.ok(!existsSync(join(agents, "researcher.md"))); assert.ok(existsSync(join(agents, "mine.md")));
  assert.deepEqual(retireAgentFiles(home).moved, []);
});
test("global save writes only the configuration", () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-global-")), file = join(dir, CONFIG_FILE);
  writeConfigWithBackup({ version: 1, providers: [{ instanceId: "oc", definitionId: "opencode" }], tasks: { orchestration: [e("oc", "current-session")] } }, file, { pack: false });
  assert.ok(existsSync(file)); assert.ok(!existsSync(join(dir, "agent-pack")));
});
