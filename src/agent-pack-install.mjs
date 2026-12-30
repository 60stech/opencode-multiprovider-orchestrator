import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { generateAgentPack } from "./core.mjs";
// Install agent-pack into project if missing. Never overwrites existing files.
export function ensureAgentPack(projectDir = process.cwd(), configOverride = null) {
  const cfgFile = join(projectDir, "multiprovider-orchestrator.json");
  if (!configOverride && !existsSync(cfgFile)) configOverride = { providers: [], tasks: {} };
  let config = configOverride; if (!config) { try { config = JSON.parse(readFileSync(cfgFile, "utf8")); } catch { return { installed: [], skipped: [], reason: "config-invalid" }; } }
  const installed = [], skipped = [];
  for (const [rel, content] of Object.entries(generateAgentPack(config))) {
    const dest = join(projectDir, rel);
    if (existsSync(dest) && !readFileSync(dest, "utf8").includes("MultiProvider Orchestrator by 60s Tech")) { skipped.push(rel); continue; }
    if (existsSync(dest) && readFileSync(dest, "utf8") === content) continue;
    mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, content); installed.push(rel);
  }
  return { installed, skipped };
}
