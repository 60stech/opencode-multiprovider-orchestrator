import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { validateConfig, generateAgentPack } from "../src/core.mjs";
const [cfgPath = "examples/demo-config.json", out = "agent-pack"] = process.argv.slice(2);
const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
const v = validateConfig(cfg);
if (!v.ok) { console.error(v.errors.join("\n")); process.exit(1); }
for (const [rel, content] of Object.entries(generateAgentPack(cfg))) {
  const p = join(out, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, content); console.log("wrote", p);
}
writeFileSync(join(out, "multiprovider-orchestrator.json"), JSON.stringify(cfg, null, 2) + "\n");
console.log("Agent pack generated in", out, "(not installed into real OpenCode config)");
