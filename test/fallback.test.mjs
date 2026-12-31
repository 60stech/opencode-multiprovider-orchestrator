import test from "node:test";
import assert from "node:assert/strict";
import { accountFallbacks, accountTitle, mergeAccounts, setAccountAuto, buildAgentDefinitions, validateConfig } from "../src/core.mjs";
import { createFallback, fallbackReason, readFallbacks } from "../src/fallback.mjs";

const e = (providerInstanceId, modelId, extra = {}) => ({ providerInstanceId, modelId, ...extra });
const ref = (s) => { const [providerID, ...id] = s.split("/"); return { providerID, id: id.join("/") }; };
const limit = { type: "provider.rate-limit", status: 429 }, quota = { type: "provider.quota", status: 402 };

/** sessions: { id: { agent, parentID?, model? } } */
function setup({ sessions, tasks, policy, defaultModel = "opencode/picked" }) {
  const store = new Map(), switched = [], clock = { now: 1e6 };
  const ctx = {
    session: { get: async ({ sessionID }) => ({ id: sessionID, ...sessions[sessionID] }), switchModel: async ({ sessionID, model }) => { sessions[sessionID].model = model; switched.push(`${sessionID}:${model.providerID}/${model.id}`); } },
    storage: { get: async (k) => store.get(k), set: async (k, v) => { store.set(k, v); }, remove: async (k) => { store.delete(k); } },
    model: { default: async () => ({ data: ref(defaultModel) }), list: async () => ({ data: [{ ...ref("openrouter/quick"), variants: [{ id: "high" }, { id: "none" }] }] }) },
  };
  const config = { version: 1, policy, tasks, providers: [{ instanceId: "oc", definitionId: "opencode" }, { instanceId: "gh", definitionId: "github-copilot" }, { instanceId: "or", definitionId: "openrouter" }] };
  const fallback = createFallback({ ctx, config, definitions: buildAgentDefinitions(config), now: () => clock.now });
  const fail = async (sessionID, model, error = limit, attempt = 2) => {
    const event = { sessionID, agent: sessions[sessionID].agent, model: ref(model), error, attempt, decision: error === limit ? { retry: true, delay: 2000 } : { retry: false } };
    const item = await fallback.onRetry(event); return { to: item?.to ?? null, decision: event.decision };
  };
  return { ctx, store, switched, clock, fallback, fail };
}
const research = [e("or", "glm:free"), e("gh", "auto"), e("oc", "current-session")];

test("a failing model hands the same request to the next one; the user's selection comes last", async () => {
  const s = setup({ sessions: { root: { agent: "orchestrator" }, sub: { agent: "researcher", parentID: "root" } }, tasks: { research, orchestration: [e("gh", "auto")] } });
  s.store.set("restore/root", { agent: "build", model: ref("opencode/mine") });
  assert.deepEqual(await s.fail("sub", "openrouter/glm:free"), { to: "github-copilot/auto", decision: { retry: true, delay: 0 } });
  // Copilot's router reports the model it picked: `auto` is the one that failed.
  assert.deepEqual(await s.fail("sub", "github-copilot/gpt-6-luna", quota, 3), { to: "opencode/mine", decision: { retry: true, delay: 0 } });
  assert.deepEqual(await s.fail("sub", "opencode/mine", quota, 4), { to: null, decision: { retry: false } });
  assert.deepEqual((await readFallbacks(s.ctx.storage, ["root", "sub"])).map(f => [f.agent, f.from, f.to, f.reason]), [
    ["researcher", "openrouter/glm:free", "github-copilot/auto", "troppe richieste"], ["researcher", "github-copilot/auto", "opencode/mine", "crediti o quota esauriti"]]);
});
test("a new subagent skips a resting model and uses it again afterwards", async () => {
  const sessions = { root: { agent: "orchestrator" }, a: { agent: "researcher", parentID: "root" }, b: { agent: "researcher", parentID: "root" }, c: { agent: "researcher", parentID: "root" } };
  const s = setup({ sessions, tasks: { research, orchestration: [e("gh", "auto")] } });
  await s.fail("a", "openrouter/glm:free"); await s.fallback.onPrompt("b");
  assert.deepEqual(s.switched, ["a:github-copilot/auto", "b:github-copilot/auto"]);
  await s.fallback.onPrompt("b");
  assert.deepEqual((await readFallbacks(s.ctx.storage, ["b"])).map(f => f.reason), ["in pausa 5 min dopo un errore"]);
  s.clock.now += 301e3; await s.fallback.onPrompt("a"); await s.fallback.onPrompt("c");
  assert.deepEqual(s.switched.slice(2), ["a:openrouter/glm:free"], "a goes back, c already starts on it");
});
test("orchestrator: configured model enforced, fallback kept while the first one rests", async () => {
  const s = setup({ sessions: { root: { agent: "orchestrator", model: ref("openrouter/other") } }, tasks: { orchestration: [e("oc", "big-pickle"), e("gh", "auto")] } });
  await s.fallback.onPrompt("root"); await s.fail("root", "opencode/big-pickle"); await s.fallback.onPrompt("root");
  assert.deepEqual(s.switched, ["root:opencode/big-pickle", "root:github-copilot/auto"]);
  s.clock.now += 301e3; await s.fallback.onPrompt("root"); assert.equal(s.switched.at(-1), "root:opencode/big-pickle");
});
test("current-session first: the user's choice stands and comes back after a fallback", async () => {
  const s = setup({ sessions: { root: { agent: "orchestrator", model: ref("openrouter/mine") } }, tasks: { orchestration: [e("oc", "current-session"), e("gh", "auto")] } });
  await s.fallback.onPrompt("root"); assert.deepEqual(s.switched, []);
  await s.fail("root", "openrouter/mine"); await s.fallback.onPrompt("root"); assert.deepEqual(s.switched, ["root:github-copilot/auto"]);
  s.clock.now += 301e3; await s.fallback.onPrompt("root"); assert.equal(s.switched.at(-1), "root:openrouter/mine");
  await s.fallback.onPrompt("root"); assert.equal(s.switched.length, 2);
});
test("limits: other agents, useless switches, an old maxFallbacks and maxAttempts", async () => {
  const tasks = { research, orchestration: [e("gh", "auto")] };
  const other = setup({ sessions: { x: { agent: "build", model: ref("openrouter/glm:free") } }, tasks });
  assert.equal((await other.fail("x", "openrouter/glm:free")).to, null); await other.fallback.onPrompt("x"); assert.deepEqual(other.switched, []);
  const off = setup({ sessions: { x: {} }, tasks }); await off.fallback.onPrompt("x"); assert.deepEqual(off.switched, [], "no agent yet = OpenCode default, MPO is off");
  const one = setup({ sessions: { x: { agent: "researcher" } }, tasks: { ...tasks, research: [e("or", "glm:free"), e("gh", "auto"), e("or", "last")] }, policy: { maxFallbacks: 1 } });
  assert.equal((await one.fail("x", "openrouter/glm:free", { type: "provider.content-filter" })).to, null);
  assert.equal((await one.fail("x", "openrouter/glm:free")).to, "github-copilot/auto"); assert.equal((await one.fail("x", "github-copilot/auto", limit, 3)).to, "openrouter/last", "the old limit is ignored"); assert.equal((await one.fail("x", "openrouter/last", limit, 4)).to, null);
  const twice = setup({ sessions: { x: { agent: "researcher" } }, tasks: { ...tasks, research: [e("or", "glm:free", { maxAttempts: 2 }), e("gh", "auto")] } });
  assert.deepEqual(await twice.fail("x", "openrouter/glm:free"), { to: null, decision: { retry: true, delay: 2000 } });
  assert.equal((await twice.fail("x", "openrouter/glm:free", limit, 3)).to, "github-copilot/auto");
  const again = (error) => setup({ sessions: { x: { agent: "researcher" } }, tasks: { ...tasks, research: [e("or", "glm:free", { maxAttempts: 3 }), e("gh", "auto")] } }).fail("x", "openrouter/glm:free", error);
  assert.equal((await again({ ...limit, retryAfterMs: 120e3 })).to, "github-copilot/auto", "a long wait is not worth it");
  assert.equal((await again({ type: "provider.quota", status: 402 })).to, "github-copilot/auto", "spent credit does not come back");
});
test("reasons", () => {
  const r = (type, status) => fallbackReason({ type: "provider." + type, status });
  assert.deepEqual([r("auth", 401), r("invalid-request", 404), r("internal", 503), r("timeout"), r("free-limit"), r("transport")], ["accesso non valido", "modello non disponibile", "errore del provider", "nessuna risposta", "crediti o quota esauriti", "nessuna risposta"]);
  assert.deepEqual([r("invalid-request", 400), r("content-filter"), fallbackReason(undefined)], [null, null, null]);
});

/** Two accounts of the same provider. `active` is listed first, as OpenCode does. */
function accounts({ accountFallback = true, connected = ["uno", "due"], tasks, providers, exhausted, sessions = { x: { agent: "researcher" } } } = {}) {
  let list = connected.map((label) => ({ id: "cred-" + label, label })); const activated = [], store = new Map(), clock = { now: 1e6 }, switched = [];
  const ctx = {
    session: { get: async ({ sessionID }) => ({ id: sessionID, ...sessions[sessionID] }), switchModel: async ({ sessionID, model }) => { sessions[sessionID].model = model; switched.push(`${model.providerID}/${model.id}`); } },
    storage: { get: async (k) => store.get(k), set: async (k, v) => { store.set(k, v); }, remove: async (k) => { store.delete(k); } }, model: { default: async () => ({ data: ref("opencode/picked") }) },
    integration: { get: async ({ integrationID }) => ({ data: { connections: integrationID === "anthropic" ? list : [] } }) },
    credential: { activate: async ({ credentialID }) => { activated.push(credentialID.slice(5)); list = [...list.filter((c) => c.id === credentialID), ...list.filter((c) => c.id !== credentialID)]; } },
  };
  const config = { version: 1, policy: { accountFallback }, tasks: tasks || { orchestration: [e("or", "m")], research: [e("a", "m"), e("b", "m"), e("or", "other")] },
    providers: providers || [{ instanceId: "a", definitionId: "anthropic", accountLabel: "uno" }, { instanceId: "b", definitionId: "anthropic", accountLabel: "due" }, { instanceId: "or", definitionId: "openrouter", accountLabel: "solo" }] };
  const fallback = createFallback({ ctx, config, definitions: buildAgentDefinitions(config), exhausted, now: () => clock.now });
  const request = (id, model) => fallback.onRequest({ sessionID: id, agent: sessions[id].agent, model: ref(model) });
  const fail = async (id, model, attempt = 2) => { const event = { sessionID: id, agent: sessions[id].agent, model: ref(model), error: quota, attempt, decision: { retry: false } }; return { item: await fallback.onRetry(event), decision: event.decision }; };
  return { config, fallback, activated, switched, clock, request, fail };
}
test("the same model goes on with the second account, then with the next model", async () => {
  const s = accounts(); await s.request("x", "anthropic/m");
  const first = await s.fail("x", "anthropic/m");
  assert.deepEqual([first.item.from, first.item.to, first.decision], ["anthropic/m (uno)", "anthropic/m (due)", { retry: true, delay: 0 }]);
  assert.deepEqual([s.activated, s.switched], [["due"], []], "account changed, model kept");
  await s.request("x", "anthropic/m"); assert.equal((await s.fail("x", "anthropic/m", 3)).item.to, "openrouter/other");
  s.clock.now += 3601e3; await s.fallback.onPrompt("x"); assert.deepEqual([s.activated.at(-1), s.switched.at(-1)], ["uno", "anthropic/m"], "back to the first row once rested");
});
test("two sessions failing on the same account do not blame the other one", async () => {
  const s = accounts({ sessions: { x: { agent: "researcher" }, y: { agent: "researcher" } } });
  await s.request("x", "anthropic/m"); await s.request("y", "anthropic/m");
  await s.fail("x", "anthropic/m"); assert.equal((await s.fail("y", "anthropic/m")).item.to, "anthropic/m (due)"); assert.deepEqual(s.activated, ["due"]);
});
test("accounts are never switched without consent, nor towards one that is not connected", async () => {
  const off = accounts({ accountFallback: false }); assert.equal((await off.fail("x", "anthropic/m")).item.to, "openrouter/other"); assert.deepEqual(off.activated, []);
  const gone = accounts({ connected: ["uno"] }); await gone.request("x", "anthropic/m"); assert.equal((await gone.fail("x", "anthropic/m")).item.to, "openrouter/other"); assert.deepEqual(gone.activated, []);
});
test("configuration: several accounts are recognised for any provider, and useless rows are reported", () => {
  const { config } = accounts(); assert.deepEqual(accountFallbacks(config).map((a) => [a.provider, a.accounts]), [["anthropic", ["uno", "due"]]]);
  assert.ok(!validateConfig(config).warnings.some((w) => /ignorata/.test(w)));
  assert.ok(validateConfig({ ...config, policy: {} }).warnings.some((w) => /righe 1 e 2.*non è attivo/.test(w)));
  assert.ok(!validateConfig({ ...config, policy: { accountFallback: "sì" } }).ok);
  const same = structuredClone(config); same.providers[1].accountLabel = "uno"; assert.deepEqual(accountFallbacks(same), []); assert.ok(validateConfig(same).warnings.some((w) => /ignorata/.test(w)));
});

test("automatic account: one row tries every account, active first, spent ones last", async () => {
  const providers = [{ instanceId: "a", definitionId: "anthropic" }, { instanceId: "or", definitionId: "openrouter" }], tasks = { orchestration: [e("or", "m")], research: [e("a", "m"), e("or", "other")] };
  const s = accounts({ providers, tasks, connected: ["uno", "due", "tre"], exhausted: () => ["due"] });
  const steps = []; for (let i = 2; i < 5; i++) { await s.request("x", "anthropic/m"); steps.push((await s.fail("x", "anthropic/m", i)).item.to); }
  assert.deepEqual(steps, ["anthropic/m (tre)", "anthropic/m (due)", "openrouter/other"]);
  const off = accounts({ providers, tasks, accountFallback: false }); assert.equal((await off.fail("x", "anthropic/m")).item.to, "openrouter/other"); assert.deepEqual(off.activated, []);
  assert.deepEqual(accountFallbacks(s.config), []); assert.deepEqual(accountFallbacks(s.config, { anthropic: ["uno", "due"] })[0].accounts, ["uno", "due"]);
});
test("named account: used without consent when a cascade has only that one", async () => {
  const providers = [{ instanceId: "a", definitionId: "anthropic", accountAuto: false }, { instanceId: "or", definitionId: "openrouter" }];
  const s = accounts({ providers, accountFallback: false, tasks: { orchestration: [e("or", "m")], research: [{ ...e("a", "m"), account: "due" }, e("or", "other")] } });
  await s.fallback.onPrompt("x"); assert.deepEqual(s.activated, ["due"]); assert.ok(s.fallback.tracksAccounts);
  await s.request("x", "anthropic/m"); assert.equal((await s.fail("x", "anthropic/m")).item.to, "openrouter/other");
});
test("automatic on: rows collapse; off: rows take the active account; older copies are joined", () => {
  const row = (id, m, account) => ({ ...e(id, m), ...(account ? { account } : {}) }), names = (c) => c.tasks.research.map((x) => [x.providerInstanceId, x.modelId, x.account ?? null]);
  const base = { providers: [{ instanceId: "a", definitionId: "github-copilot", accountAuto: false }, { instanceId: "or", definitionId: "openrouter" }], tasks: { research: [row("a", "auto", "uno"), row("or", "m"), row("a", "auto", "due"), row("a", "gpt", "due")] } };
  const on = setAccountAuto(base, "a", true); assert.deepEqual(names(on), [["a", "auto", null], ["or", "m", null], ["a", "gpt", null]]); assert.ok(!("accountAuto" in on.providers[0]));
  assert.deepEqual(names(setAccountAuto(on, "a", false, ["due", "uno"])), [["a", "auto", "due"], ["or", "m", null], ["a", "gpt", "due"]]);
  const old = { providers: [{ instanceId: "a", definitionId: "github-copilot", accountLabel: "uno", label: "x" }, { instanceId: "or", definitionId: "openrouter" }, { instanceId: "b", definitionId: "github-copilot", accountLabel: "due" }], tasks: { research: [row("a", "auto"), row("b", "auto"), row("or", "m")] } };
  const joined = mergeAccounts(old); assert.deepEqual(joined.providers.map((p) => [p.instanceId, p.accountAuto ?? true]), [["a", true], ["or", true]]); assert.deepEqual(names(joined), [["a", "auto", null], ["or", "m", null]]);
  const apart = mergeAccounts({ ...old, tasks: { research: [row("b", "auto")], review: [row("a", "auto")] } }); assert.equal(apart.providers[0].accountAuto, false); assert.deepEqual(names(apart), [["a", "auto", "due"]]);
  assert.equal(accountTitle("openrouter", "lavoro"), "OpenRouter · lavoro"); assert.equal(accountTitle("github-copilot", "GitHub Copilot+01"), "GitHub Copilot+01");
});
test("autocomplete: shortest variant, resting models skipped in silence", async () => {
  const sessions = { a: { agent: "completer" }, b: { agent: "completer" } };
  const s = setup({ sessions, tasks: { orchestration: [e("gh", "auto")], autocomplete: [e("or", "quick"), e("or", "spare")] } });
  await s.fallback.onPrompt("a"); assert.deepEqual(sessions.a.model, { ...ref("openrouter/quick"), variant: "none" });
  await s.fallback.onPrompt("a"); assert.equal(s.switched.length, 1);
  assert.equal((await s.fail("a", "openrouter/quick")).to, "openrouter/spare");
  await s.fallback.onPrompt("b"); assert.deepEqual(sessions.b.model, ref("openrouter/spare")); assert.deepEqual(await readFallbacks(s.ctx.storage, ["b"]), []);
});
