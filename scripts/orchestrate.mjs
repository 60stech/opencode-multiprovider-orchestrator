// CLI entry: request -> deterministic orchestrator -> agents (mock by default).
// Real OpenCode execution is NOT performed here; see buildOpenCodeRunCommand + README checklist.
import { readFileSync } from "node:fs";
import { runOrchestration, mockAgentRunner } from "../src/orchestrator.mjs";
const request = process.argv.slice(2).join(" ") || "Implementa una feature";
const config = JSON.parse(readFileSync(new URL("../examples/demo-config.json", import.meta.url), "utf8"));
const report = await runOrchestration({ request, config, agentRunner: mockAgentRunner({ failFirst: { implementation: true } }), policy: { repairOnce: true } });
console.log(report.synthesis);
console.log("\nStatus:", report.status, "| spentUsd:", report.spentUsd.toFixed(3), "| events:", report.events.length);
