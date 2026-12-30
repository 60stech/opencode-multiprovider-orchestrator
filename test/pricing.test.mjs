import test from "node:test"; import assert from "node:assert/strict";
import { enrichModels, recommendModel, formatModelLabel, estimateTaskCostUsd } from "../src/pricing.mjs";

test("pricing: Muse known, Github Copilot auto unknown, local zero", () => {
  const muse = enrichModels({id:"muse-api"}, [{id:"muse-spark-1.3"}])[0];
  assert.equal(muse.pricing.input, 1.25); assert.equal(muse.pricing.output, 4.25);
  const gh = enrichModels({id:"github-copilot"}, [{id:"auto"}])[0];
  assert.equal(gh.pricing.input, null); assert.match(formatModelLabel(gh), /n\/d/);
  const local = enrichModels({id:"ollama"}, [{id:"qwen2.5-coder:7b"}])[0];
  assert.equal(estimateTaskCostUsd(local), 0);
});
test("recommendation marks (*) and changes by task cost/quality", () => {
  const models = enrichModels({id:"muse-api"}, [{id:"muse-wonder-1.0"},{id:"muse-spark-1.3"},{id:"muse-ember-1.1"}]);
  assert.equal(recommendModel(models, "planning", "qualita").id, "muse-wonder-1.0");
  assert.equal(recommendModel(models, "documentation", "risparmio").id, "muse-ember-1.1");
  assert.match(formatModelLabel(models[1], {recommended:true}), /\(\*\)/);
});
test("Models.dev catalog enriches exact model only", () => {
  const catalog = { anthropic: { models: { "claude-sonnet": { cost:{input:3,output:15,cache_read:.3}, limit:{context:200000}, reasoning:true, tool_call:true } } } };
  const [m] = enrichModels({id:"anthropic"}, [{id:"claude-sonnet"}], catalog);
  assert.equal(m.pricing.source, "Models.dev"); assert.equal(m.capabilities.context, 200000);
});
