import test from "node:test";
import assert from "node:assert/strict";
import { accountSwitchCommand, switchToAccount } from "../src/accounts.mjs";
import { runOrchestration } from "../src/orchestrator.mjs";
test("multi-account switch command for any provider, not local", () => {
  assert.deepEqual(accountSwitchCommand({definitionId:"github-copilot",accountLabel:"lavoro"}), ["auth","switch","github-copilot","lavoro"]);
  assert.deepEqual(accountSwitchCommand({definitionId:"chatgpt",accountLabel:"personale"}), ["auth","switch","openai","personale"]);
  assert.equal(accountSwitchCommand({definitionId:"ollama",accountLabel:"x"}), null);
  assert.equal(accountSwitchCommand({definitionId:"github-copilot"}), null);
});
test("cascade falls back account A quota -> switch account B same provider", async () => {
  const switches = [];
  const config = { version:1, policy:{budgetUsd:2,reviewerDifferentFromCoder:false},
    providers:[{instanceId:"github-copilot-personale",definitionId:"github-copilot",accountLabel:"personale"},{instanceId:"github-copilot-lavoro",definitionId:"github-copilot",accountLabel:"lavoro"}],
    tasks:{ research:[{providerInstanceId:"github-copilot-personale",modelId:"auto"},{providerInstanceId:"github-copilot-lavoro",modelId:"auto"}] } };
  const report = await runOrchestration({ request:"cerca documentazione", config,
    accountSwitcher: async inst => { switches.push(inst.accountLabel); return {switched:true}; },
    agentRunner: async ({entry}) => { if (entry.providerInstanceId.endsWith("personale")) throw Object.assign(new Error("quota limit reached"),{status:402});
      return {status:"ok",summary:"ok account lavoro",filesChanged:[],tests:[],findings:[],costUsd:0}; } });
  assert.equal(report.status,"done");
  assert.deepEqual(switches,["personale","lavoro"]);
});
