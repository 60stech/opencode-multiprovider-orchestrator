import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentDefinitions } from "../src/core.mjs";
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
    model: { default: async () => ({ data: ref(defaultModel) }) },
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
test("limits: other agents, useless switches, maxFallbacks and maxAttempts", async () => {
  const tasks = { research, orchestration: [e("gh", "auto")] };
  const other = setup({ sessions: { x: { agent: "build", model: ref("openrouter/glm:free") } }, tasks });
  assert.equal((await other.fail("x", "openrouter/glm:free")).to, null); await other.fallback.onPrompt("x"); assert.deepEqual(other.switched, []);
  const off = setup({ sessions: { x: {} }, tasks }); await off.fallback.onPrompt("x"); assert.deepEqual(off.switched, [], "no agent yet = OpenCode default, MPO is off");
  const one = setup({ sessions: { x: { agent: "researcher" } }, tasks, policy: { maxFallbacks: 1 } });
  assert.equal((await one.fail("x", "openrouter/glm:free", { type: "provider.content-filter" })).to, null);
  assert.equal((await one.fail("x", "openrouter/glm:free")).to, "github-copilot/auto"); assert.equal((await one.fail("x", "github-copilot/auto", limit, 3)).to, null);
  const twice = setup({ sessions: { x: { agent: "researcher" } }, tasks: { ...tasks, research: [e("or", "glm:free", { maxAttempts: 2 }), e("gh", "auto")] } });
  assert.deepEqual(await twice.fail("x", "openrouter/glm:free"), { to: null, decision: { retry: true, delay: 2000 } });
  assert.equal((await twice.fail("x", "openrouter/glm:free", limit, 3)).to, "github-copilot/auto");
});
test("reasons", () => {
  const r = (type, status) => fallbackReason({ type: "provider." + type, status });
  assert.deepEqual([r("auth", 401), r("invalid-request", 404), r("internal", 503), r("timeout"), r("free-limit"), r("transport")], ["accesso non valido", "modello non disponibile", "errore del provider", "nessuna risposta", "crediti o quota esauriti", "nessuna risposta"]);
  assert.deepEqual([r("invalid-request", 400), r("content-filter"), fallbackReason(undefined)], [null, null, null]);
});
