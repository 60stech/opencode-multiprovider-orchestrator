import test from "node:test"; import assert from "node:assert/strict";
import { classifyRequest, planDelegation, runOrchestration, mockAgentRunner, detectFileConflicts, buildOpenCodeRunCommand } from "../src/orchestrator.mjs";
import { addProvider, updateEntry, moveEntry, exportConfig } from "../public/ui-logic.mjs";
import { readFileSync } from "node:fs";
const demo = JSON.parse(readFileSync(new URL("../examples/demo-config.json", import.meta.url)));

test("classify + delegation plan", () => {
  assert.equal(classifyRequest("Fix bug crash"), "bug");
  assert.equal(classifyRequest("Implementa feature"), "feature");
  const p = planDelegation("Implementa feature");
  assert.deepEqual(p.groups[0].map(s => s.agent), ["researcher", "planner"]); // independent parallel
  assert.deepEqual(p.groups[1].map(s => s.agent), ["coder"]); // single writer
});
test("orchestration: CLI request -> agents -> fallback 429 -> synthesis", async () => {
  const report = await runOrchestration({ request: "Implementa una feature", config: demo,
    agentRunner: mockAgentRunner({ failFirst: { implementation: true } }) });
  assert.equal(report.status, "done");
  const coder = report.steps.find(s => s.agent === "coder");
  assert.equal(coder.provider, "ollama-cloud-1"); // fell back from Copilot
  assert.ok(report.synthesis.includes("Test: 1/1"));
  assert.ok(report.events.some(e => e.kind === "rate_limit"));
  assert.ok(!JSON.stringify(report.events).includes("Implementa"));
});
test("file conflicts block merge", () => {
  assert.equal(detectFileConflicts([{ agent: "a", filesChanged: ["x"] }, { agent: "b", filesChanged: ["x"] }]).length, 1);
});
test("opencode command builder (argv only, not executed)", () => {
  const c = buildOpenCodeRunCommand({ definition: { opencodeProviderId: "github-copilot" }, entry: { modelId: "m" }, agent: "coder", instruction: "x" });
  assert.deepEqual(c.args.slice(0, 3), ["run", "--model", "github-copilot/m"]);
});
test("UI logic: provider change repopulates model from discovered dropdown", () => {
  let s = { providers: [], tasks: { implementation: [] }, policy: {}, discovered: { "a-1": { models: [{ id: "ma" }] }, "b-1": { models: [{ id: "mb1" }, { id: "mb2" }] } } };
  s = addProvider(s, { id: "a", label: "A" }); s = addProvider(s, { id: "b", label: "B" });
  s.tasks.implementation = [{ providerInstanceId: "a-1", modelId: "ma" }, { providerInstanceId: "a-1", modelId: "ma" }];
  s = updateEntry(s, "implementation", 0, { providerInstanceId: "b-1" });
  assert.equal(s.tasks.implementation[0].modelId, "mb1");
  s = moveEntry(s, "implementation", 1, -1);
  assert.equal(s.tasks.implementation[0].providerInstanceId, "a-1");
  assert.equal(exportConfig(s).discovered, undefined);
});
