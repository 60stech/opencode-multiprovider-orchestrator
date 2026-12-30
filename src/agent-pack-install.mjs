import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { AGENT_MARKER, generateAgentPack } from "./core.mjs";
/**
 * With the global configuration the plugin registers the agents at runtime. Agent files MPO
 * generated earlier in the user home would win over it, there and in every folder below:
 * they are moved to .mpo-backups. Files without the MPO marker belong to the user and stay.
 */
export function retireAgentFiles(home, now = new Date(), keep = []) {
  const agents = join(home, ".opencode", "agents");
  if (!existsSync(agents)) return { moved: [], backupDir: null };
  const moved = readdirSync(agents).filter((f) => f.endsWith(".md") && !keep.includes(f) && readFileSync(join(agents, f), "utf8").includes(AGENT_MARKER));
  if (!moved.length) return { moved, backupDir: null };
  const backupDir = join(home, ".mpo-backups", `agents-${now.toISOString().replace(/[:.]/g, "-")}`);
  mkdirSync(backupDir, { recursive: true });
  for (const f of moved) renameSync(join(agents, f), join(backupDir, f));
  return { moved, backupDir };
}
// Install agent-pack into project if missing. Never overwrites existing files.
export function ensureAgentPack(projectDir = process.cwd(), configOverride = null) {
  const cfgFile = join(projectDir, "multiprovider-orchestrator.json");
  if (!configOverride && !existsSync(cfgFile)) configOverride = { providers: [], tasks: {} };
  let config = configOverride; if (!config) { try { config = JSON.parse(readFileSync(cfgFile, "utf8")); } catch { return { installed: [], skipped: [], reason: "config-invalid" }; } }
  const installed = [], skipped = [];
  const files = generateAgentPack(config);
  for (const [rel, content] of Object.entries(files)) {
    const dest = join(projectDir, rel);
    if (existsSync(dest) && !readFileSync(dest, "utf8").includes("MultiProvider Orchestrator by 60s Tech")) { skipped.push(rel); continue; }
    if (existsSync(dest) && readFileSync(dest, "utf8") === content) continue;
    mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, content); installed.push(rel);
  }
  // Agents of tasks that went back to their group.
  const { moved } = retireAgentFiles(projectDir, new Date(), Object.keys(files).map((f) => basename(f)));
  return { installed, skipped, retired: moved };
}
