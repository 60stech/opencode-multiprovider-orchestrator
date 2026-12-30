// Easy setup: presets, detection, config building, backup/rollback. No credential values.
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { PROVIDER_DEFINITIONS, TASK_GROUPS, definitionById, validateConfig, generateAgentPack } from "./core.mjs";

export const PRESETS = {
  bilanciato: { label: "Bilanciato (consigliato)", budgetUsd: 2, maxFallbacks: 2, order: ["strong","versatile","economy","local"] },
  risparmio: { label: "Risparmio", budgetUsd: 0.5, maxFallbacks: 2, order: ["economy","local","versatile","strong"] },
  qualita: { label: "Qualità", budgetUsd: 5, maxFallbacks: 2, order: ["strong","versatile","economy","local"] },
  locale: { label: "Locale/privacy", budgetUsd: 0, maxFallbacks: 1, order: ["local","economy","versatile","strong"] },
};
export const ENV_VARS_TO_CHECK = [...new Set(PROVIDER_DEFINITIONS.flatMap(d => [d.envVar, ...(d.accessMethods || []).map(a => a.envVar)]).filter(Boolean))];
export function detectEnv(env = process.env) {
  return ENV_VARS_TO_CHECK.map(name => ({ name, present: Boolean(env[name]) })); // name + presence only, never value
}
export function modelTier(modelId = "", definitionId = "") {
  const id = modelId.toLowerCase();
  if (["ollama","lmstudio","vllm"].includes(definitionId) || /local|8b|small|mini|flash|haiku|light|fast/.test(id)) return /32b|70b|large/.test(id) ? "versatile" : "local";
  if (/opus|fable|astra|sol|carbon|neon|strong|pro\b|max|large|70b|480b/.test(id)) return "strong";
  if (/haiku|flash|mini|small|light|fast|econom|nano/.test(id)) return "economy";
  return "versatile";
}
export function pickModel(models, wantedTier, definitionId) {
  if (!models?.length) return null;
  return models.find(m => modelTier(m.id, definitionId) === wantedTier) || models[0];
}
const TASK_TIERS = {
  orchestration:["versatile","economy","local"], planning:["strong","versatile","economy"],
  implementation:["versatile","economy","local"], debugging:["strong","versatile","economy"],
  review:["strong","versatile","economy"], research:["economy","versatile","local"],
  testing:["local","economy","versatile"], documentation:["economy","local","versatile"],
};
export function buildConfig({ selected, preset = "bilanciato", budgetUsd } = {}) {
  // selected: [{definitionId, models:[{id}], instanceId?}]
  const p = PRESETS[preset] || PRESETS.bilanciato;
  const providers = selected.map((s, i) => {
    const def = definitionById(s.definitionId);
    const out = { instanceId: s.instanceId || `${s.definitionId}-1`, definitionId: s.definitionId, label: s.accountLabel ? `${def.label} · ${s.accountLabel}` : def.label, ...(s.accountLabel ? { accountLabel: s.accountLabel } : {}) };
    if (s.definitionId === "ollama-cloud") {
      out.plan = s.plan || def.defaultPlan || "pro";
      out.accessMethod = s.accessMethod || def.defaultAccessMethod || "local-signin";
      const access = def.accessMethods.find(a => a.id === out.accessMethod) || def.accessMethods[0];
      out.baseURL = s.baseURL || access.baseURL;
      if (access.envVar) out.envVar = access.envVar;
    } else {
      if (def.baseURL) out.baseURL = def.baseURL;
      if (def.envVar) out.envVar = def.envVar;
    }
    return out;
  });
  const tasks = {};
  for (const { id: task } of TASK_GROUPS) {
    const tiers = TASK_TIERS[task] || ["versatile"];
    const entries = [];
    // primary by preset order preference across providers, then fallbacks other providers
    const ranked = [...selected].sort((a,b) => {
      const ta = Math.min(...(a.models||[]).map(m => p.order.indexOf(modelTier(m.id, a.definitionId))));
      const tb = Math.min(...(b.models||[]).map(m => p.order.indexOf(modelTier(m.id, b.definitionId))));
      return ta - tb;
    });
    for (const s of ranked) {
      const wanted = preset === "locale" && ["ollama","lmstudio","vllm"].includes(s.definitionId) ? "local" : tiers[entries.length] || tiers[tiers.length-1];
      const model = pickModel(s.models, wanted, s.definitionId);
      if (model && !entries.some(e => e.providerInstanceId === providers[selected.indexOf(s)].instanceId))
        entries.push({ providerInstanceId: providers[selected.indexOf(s)].instanceId, modelId: model.id, maxAttempts: 1, estimatedCostUsd: ["ollama","lmstudio","vllm"].includes(s.definitionId) ? 0 : 0.03 });
      if (entries.length >= 3) break;
    }
    // reviewer different from coder: rotate if needed
    if (task === "review" && tasks.implementation?.[0] && entries[0]?.providerInstanceId === tasks.implementation[0].providerInstanceId && entries.length > 1)
      entries.push(entries.shift());
    if (entries.length) tasks[task] = entries;
  }
  const config = { version: 1, grouped: true, preset, providers, tasks, policy: { budgetUsd: budgetUsd ?? p.budgetUsd, maxFallbacks: p.maxFallbacks, reviewerDifferentFromCoder: true } };
  return config;
}
export function summarizeConfig(config) {
  const lines = [`Preset: ${config.preset || "-"} · Budget task: $${config.policy?.budgetUsd ?? "-"} · Max fallback: ${config.policy?.maxFallbacks ?? "-"}`,
    `Provider (${config.providers.length}): ${config.providers.map(p => p.definitionId === "ollama-cloud" ? `${p.label} [piano ${p.plan || "pro"}, ${p.accessMethod === "api-key" ? "diretto API key, stessi crediti piano" : "signin locale :cloud, nessuna API key"}]` : (p.label || p.definitionId)).join(", ")}`];
  for (const [task, cascade] of Object.entries(config.tasks || {}))
    lines.push(`  ${task}: ${cascade.map(e => `${e.providerInstanceId}/${e.modelId}`).join(" → ")}`);
  return lines.join("\n");
}
export function diffSummary(oldConfig, newConfig) {
  if (!oldConfig) return "Nuova configurazione (nessuna precedente).";
  const oldP = new Set(oldConfig.providers.map(p=>p.definitionId)), newP = new Set(newConfig.providers.map(p=>p.definitionId));
  const added = [...newP].filter(x=>!oldP.has(x)), removed = [...oldP].filter(x=>!newP.has(x));
  return [`Provider aggiunti: ${added.join(", ")||"nessuno"}`, `Provider rimossi: ${removed.join(", ")||"nessuno"}`,
    `Preset: ${oldConfig.preset||"-"} → ${newConfig.preset||"-"}`, `Budget: $${oldConfig.policy?.budgetUsd??"-"} → $${newConfig.policy?.budgetUsd??"-"}`].join("\n");
}
export function backupFile(file, backupDir) {
  if (!existsSync(file)) return null;
  mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dest = join(backupDir, `${stamp}-${file.split(/[\\/]/).pop()}.bak`);
  copyFileSync(file, dest); return dest;
}
export function writeConfigWithBackup(config, outFile, { dryRun = false, pack = true } = {}) {
  const v = validateConfig(config);
  if (!v.ok) throw new Error("Config non valida: " + v.errors.join("; "));
  const backupDir = join(dirname(outFile), ".mpo-backups");
  if (dryRun) return { dryRun: true, outFile, backup: null, validation: v };
  mkdirSync(dirname(outFile), { recursive: true });
  const backup = backupFile(outFile, backupDir);
  writeFileSync(outFile, JSON.stringify(config, null, 2) + "\n");
  // The global configuration needs no files: the plugin registers its agents at runtime.
  if (!pack) return { dryRun: false, outFile, backup, validation: v };
  // agent pack next to config
  const packDir = join(dirname(outFile), "agent-pack");
  for (const [rel, content] of Object.entries(generateAgentPack(config))) {
    const dest = join(packDir, rel); mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, content);
  }
  writeFileSync(join(packDir, "multiprovider-orchestrator.json"), JSON.stringify(config, null, 2) + "\n");
  return { dryRun: false, outFile, backup, packDir, validation: v };
}
export function rollbackLatest(outFile) {
  const backupDir = join(dirname(outFile), ".mpo-backups");
  if (!existsSync(backupDir)) throw new Error("Nessun backup trovato.");
  const files = readdirSync(backupDir).filter(f => f.endsWith(".bak")).sort();
  if (!files.length) throw new Error("Nessun backup trovato.");
  const latest = join(backupDir, files[files.length-1]);
  copyFileSync(latest, outFile);
  return { restoredFrom: latest, outFile };
}
export function readConfig(file) { return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null; }
