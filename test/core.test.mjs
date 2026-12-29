import test from "node:test"; import assert from "node:assert/strict";
import { validateConfig, classifyError, executeCascade, CooldownStore, generateAgentPack, PROVIDER_DEFINITIONS, definitionById } from "../src/core.mjs";
import { parseOpenCodeModels, parseOpenAICompatibleModels, parseOllamaTags, discoverModels, ModelCache } from "../src/discovery.mjs";
import { readFileSync } from "node:fs";
const demo = JSON.parse(readFileSync(new URL("../examples/demo-config.json", import.meta.url)));

test("registry covers all required provider types", () => {
  const ids = PROVIDER_DEFINITIONS.map(d => d.id);
  for (const id of ["github-copilot","chatgpt","claude-agent","ollama-cloud","opencode-go","openrouter","anthropic","openai-api","gemini","ollama","lmstudio","vllm"]) assert.ok(ids.includes(id), id);
});
test("demo config valid, no credentials", () => { const v = validateConfig(demo); assert.equal(v.ok, true, v.errors.join(";")); });
test("credential field rejected", () => { const c = structuredClone(demo); c.providers[0].apiKey = "sk-secret"; assert.equal(validateConfig(c).ok, false); });
test("reviewer same as coder rejected", () => { const c = structuredClone(demo); c.tasks.review = [{ providerInstanceId: "github-copilot-1", modelId: "x" }]; assert.equal(validateConfig(c).ok, false); });
test("classify errors", () => {
  assert.equal(classifyError({ status: 429 }).kind, "rate_limit");
  assert.equal(classifyError({ status: 402 }).kind, "quota_or_credits");
  assert.equal(classifyError({ message: "concurrency limit" }).kind, "concurrency");
  assert.equal(classifyError({ status: 503 }).kind, "provider_overload");
  assert.equal(classifyError({ message: "context length exceeded" }).needsCompactionOrLargerContext, true);
});
test("fallback on 429 to next provider, cooldown set", async () => {
  const cd = new CooldownStore(); const log = [];
  const out = await executeCascade({ task: "implementation", cascade: demo.tasks.implementation, cooldown: cd, log,
    runner: async e => { if (e.providerInstanceId === "github-copilot-1") throw Object.assign(new Error("rate limit"), { status: 429 }); return { costUsd: 0.02, result: "ok" }; } });
  assert.equal(out.ok, true); assert.equal(out.entry.providerInstanceId, "ollama-cloud-1");
  assert.equal(cd.isCooling("github-copilot-1", "mock-versatile"), true);
  assert.ok(!JSON.stringify(log).includes("prompt"));
});
test("budget guardrail skips expensive entry", async () => {
  const out = await executeCascade({ task: "implementation", policy: { budgetUsd: 0.01, maxFallbacks: 2 },
    cascade: [{ providerInstanceId: "a", modelId: "m", estimatedCostUsd: 5 }, { providerInstanceId: "b", modelId: "m", estimatedCostUsd: 0 }],
    runner: async () => ({ costUsd: 0, result: 1 }) });
  assert.equal(out.entry.providerInstanceId, "b");
});
test("maxFallbacks hard cap", async () => {
  let calls = 0;
  const out = await executeCascade({ task: "x", policy: { maxFallbacks: 1 },
    cascade: [1,2,3].map(i => ({ providerInstanceId: "p"+i, modelId: "m" })),
    runner: async () => { calls++; throw Object.assign(new Error("quota"), { status: 402 }); } });
  assert.equal(out.ok, false); assert.equal(calls, 2);
});
test("discovery parsers dynamic", () => {
  assert.deepEqual(parseOpenCodeModels("github-copilot/a\ngithub-copilot/b\nopenai/c", "github-copilot").map(m => m.id), ["a","b"]);
  assert.deepEqual(parseOpenAICompatibleModels({ data: [{ id: "m1" }] }).map(m => m.id), ["m1"]);
  assert.deepEqual(parseOllamaTags({ models: [{ name: "qwen:8b" }] }).map(m => m.id), ["qwen:8b"]);
});
test("mock discovery + cache timestamp", async () => {
  const cache = new ModelCache();
  const a = await discoverModels({ instanceId: "ollama-cloud-1", definitionId: "ollama-cloud" }, { mock: true, cache });
  assert.ok(a.models.length > 1); assert.ok(a.fetchedAtIso);
  const b = await discoverModels({ instanceId: "ollama-cloud-1", definitionId: "ollama-cloud" }, { mock: true, cache });
  assert.equal(b.cached, true);
});
test("agent pack generated with prudent permissions", () => {
  const files = generateAgentPack(demo);
  assert.ok(files[".opencode/agents/orchestrator.md"].includes("mode: primary"));
  assert.ok(files[".opencode/agents/reviewer.md"].includes('effect: deny'));
  assert.ok(files[".opencode/agents/coder.md"].includes("github-copilot/mock-versatile"));
});

test("Ollama monthly plan defaults to local signin, API key only direct same credits", () => {
  const def = definitionById("ollama-cloud");
  assert.equal(def.authType, "monthly-plan");
  assert.deepEqual(def.planOptions, ["pro","max","team"]);
  assert.equal(def.defaultAccessMethod, "local-signin");
  assert.equal(def.accessMethods[0].requiresApiKey, false);
  assert.match(def.accessMethods[0].label, /ollama signin/);
  assert.match(def.accessMethods[1].label, /stesso piano\/crediti/);
  const bad = structuredClone(demo);
  bad.providers.find(p=>p.definitionId==="ollama-cloud").envVar = "OLLAMA_API_KEY";
  assert.equal(validateConfig(bad).ok, false);
  const files = generateAgentPack(demo);
  assert.ok(files[".opencode/agents/reviewer.md"].includes("model: ollama/mock-kimi:cloud"));
});
