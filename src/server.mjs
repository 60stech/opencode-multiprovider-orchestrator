// Local-only config server. Binds 127.0.0.1. API keys posted here are saved
// only to the OS user environment/credentials file, never config or logs.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { PROVIDER_DEFINITIONS, TASK_TYPES, modelRefFor, validateConfig, generateAgentPack } from "./core.mjs";
import { suggestTasks } from "./suggest.mjs";
import { readConfig, writeConfigWithBackup } from "./setup.mjs";
import { configTargets, locateConfig } from "./config-locate.mjs";
import { ensureAgentPack, retireAgentFiles } from "./agent-pack-install.mjs";
import { discoverModels, ModelCache } from "./discovery.mjs";
import { accountsIn, openCodeConfigFile, readOpenCodeConfig } from "./claude-accounts.mjs";
import { checkConfigModels, listOpenCodeModels, testModel } from "./model-check.mjs";
import { runOrchestration, mockAgentRunner } from "./orchestrator.mjs";
import { checkForUpdate } from "./update-check.mjs";
import { saveApiKey, apiKeyStorageDescription, detectOpenCodeConnectedProviders } from "./credentials.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { reloadOpenCode, opencodeCommand, opencodeExec } from "./opencode-command.mjs";
import { openCodeProvider, UsageRpc } from "./usage.mjs";
import { detectClaudeCode, installClaudeCode, claudeAuthGuidance, uninstallInstructions, detectClaudeAgentProvider, upgradeOpenCode, claudeAgentConnectGuidance } from "./claude-code.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const cache = new ModelCache();
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".md": "text/markdown" };

async function body(req) { let s = ""; for await (const c of req) { s += c; if (s.length > 1e6) throw new Error("body too large"); } return s ? JSON.parse(s) : {}; }
function send(res, code, data, type = "application/json") { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(typeof data === "string" ? data : JSON.stringify(data)); }

async function openCodeApi(...args) {
  const c = opencodeExec(["api", ...args]); const { stdout } = await promisify(execFile)(c.file, c.args, { timeout: 25000, windowsHide: true });
  return JSON.parse(stdout.slice(stdout.indexOf("{")));
}
// Asked to the running OpenCode service, so the account keys never reach this page.
async function readUsage() {
  const [remote, own] = await Promise.all([
    openCodeApi("POST", `/api/rpc/${UsageRpc.id}/usage`, "-d", '{"input":{}}').catch(() => null),
    openCodeApi("GET", "/api/experimental/usage/limits").then((r) => openCodeProvider(r.data)).catch(() => null),
  ]);
  const data = remote?.output;
  return { ok: !!data?.providers, providers: [...(data?.providers || []), ...(own ? [own] : [])], thresholds: data?.thresholds, accounts: data?.accounts };
}

export function createConfigServer({ reload = reloadOpenCode } = {}) {
let modelList = null, modelListAt = 0;
const openCodeModels = async (fresh) => {
  if (fresh || !modelList?.ok || Date.now() - modelListAt > 60000) { modelList = await listOpenCodeModels(); modelListAt = Date.now(); }
  return modelList;
};
const checkModels = async (cfg, { mock, fresh }) => checkConfigModels(cfg, { mock, list: mock ? null : await openCodeModels(fresh) });
let mockClaudeInstalled = false; let mockProviderPresent = false;
return createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/api/ping") return send(res, 200, { ok: true });
    if (url.pathname === "/api/claude-accounts" && req.method === "GET") return send(res, 200, { accounts: accountsIn(readOpenCodeConfig(openCodeConfigFile())) });
    if (url.pathname === "/api/config" && req.method === "GET") {
      const targets = configTargets(), effective = locateConfig({ directory: process.cwd() });
      const scope = ["global", "project"].includes(url.searchParams.get("scope")) ? url.searchParams.get("scope") : effective?.scope || "global";
      let config = null, error; try { config = targets[scope] ? readConfig(targets[scope]) : null; } catch (e) { error = `${targets[scope]}: ${e.message}`; }
      return send(res, 200, { ok: !!config, config, error, scope, targets, effective: effective && { scope: effective.scope, file: effective.file } });
    }
    if (url.pathname === "/api/providers") return send(res, 200, { definitions: PROVIDER_DEFINITIONS, tasks: TASK_TYPES });
    if (url.pathname === "/api/discover" && req.method === "POST") {
      const { instance, mock, force } = await body(req);
      try { return send(res, 200, await discoverModels(instance, { mock: !!mock, force: !!force, cache })); }
      catch (e) { return send(res, e.status || 502, { ok: false, error: e.message, hint: "Check provider login/endpoint, or enable Mock demo explicitly." }); }
    }
    if (url.pathname === "/api/claude-code/status" && req.method === "GET") {
      const mock = url.searchParams.get("mock") === "1";
      const scenario = url.searchParams.get("scenario") || (mockProviderPresent ? (mockClaudeInstalled ? "ready" : "prerequisite-missing") : "provider-missing");
      const provider = await detectClaudeAgentProvider({ mock, mockScenario: scenario });
      const status = provider.claudeCode || await detectClaudeCode({ mock, mockMissing: mock && !mockClaudeInstalled });
      return send(res, 200, { ok: true, ...status, provider, authGuidance: claudeAgentConnectGuidance(), uninstallInstructions: uninstallInstructions() });
    }
    if (url.pathname === "/api/opencode/upgrade" && req.method === "POST") {
      const { consent, mock, opencodeVersion } = await body(req);
      if (consent !== true) return send(res, 400, { ok: false, error: "consent-required", message: "Aggiornamento OpenCode solo con consenso esplicito." });
      const result = await upgradeOpenCode({ consent: true, mock: !!mock, opencodeVersion: opencodeVersion || "" });
      if (mock && result.ok) mockProviderPresent = true;
      return send(res, result.ok ? 200 : 502, { ...result, authGuidance: claudeAgentConnectGuidance() });
    }
    if (url.pathname === "/api/claude-code/install" && req.method === "POST") {
      const { consent, mock } = await body(req);
      if (consent !== true) return send(res, 400, { ok: false, error: "consent-required", message: "Installazione solo con consenso esplicito." });
      const result = await installClaudeCode({ consent: true, mock: !!mock });
      if (mock && result.ok) mockClaudeInstalled = true;
      return send(res, result.ok ? 200 : 502, { ...result, authGuidance: claudeAgentConnectGuidance() });
    }
    if (url.pathname === "/api/update-check" && req.method === "GET") return send(res, 200, await checkForUpdate({ force: url.searchParams.get("force") === "1" }));
    if (url.pathname === "/api/usage" && req.method === "GET") return send(res, 200, await readUsage());
    if (url.pathname === "/api/opencode-auth" && req.method === "GET") {
      const mock = url.searchParams.get("mock") === "1";
      const connected = mock ? new Set(["github-copilot", "openrouter"]) : await detectOpenCodeConnectedProviders({ command: opencodeCommand() });
      return send(res, 200, { ok: true, connected: [...connected] });
    }
    if (url.pathname === "/api/api-key" && req.method === "POST") {
      const { envVar, value, mock } = await body(req);
      const allowed = new Set(PROVIDER_DEFINITIONS.flatMap(d => [d.envVar, ...(d.accessMethods || []).map(a => a.envVar)]).filter(Boolean));
      if (!allowed.has(envVar)) return send(res, 400, { ok: false, error: "Variabile API key non riconosciuta" });
      if (mock) return send(res, 200, { ok: true, envVar, storage: apiKeyStorageDescription(), mock: true });
      try { return send(res, 200, await saveApiKey(envVar, String(value || "").trim())); }
      catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    }
    if (url.pathname === "/api/save" && req.method === "POST") {
      const cfg = await body(req); const v = validateConfig(cfg);
      if (!v.ok) return send(res, 400, v);
      const checks = await checkModels(cfg, { mock: url.searchParams.get("mock") === "1", fresh: true });
      if (checks.unrecognized.length && url.searchParams.get("force") !== "1") return send(res, 409, { ok: false, error: "models-unrecognized", ...checks });
      const scope = url.searchParams.get("scope") === "project" ? "project" : "global";
      const outFile = configTargets()[scope];
      if (!outFile) return send(res, 400, { ok: false, error: "La cartella utente contiene solo la configurazione globale: apri mpo config dalla cartella del progetto." });
      const written = writeConfigWithBackup(cfg, outFile, { pack: scope === "project" });
      // Global agents are registered by the plugin at runtime: agent files belong to projects only.
      const pack = scope === "project" ? ensureAgentPack(process.cwd()) : { installed: [] };
      if (scope === "global") retireAgentFiles(dirname(outFile));
      const reloaded = await reload();
      return send(res, 200, { ok: true, scope, reload: reloaded, file: outFile, backup: written.backup || null, agentPackInstalled: pack.installed, models: checks.models, warnings: v.warnings });
    }
    if (url.pathname === "/api/suggest" && req.method === "POST") {
      const { config, tasks, count, weight = 50, mock } = await body(req);
      if (!Number.isInteger(count) || count < 1 || count > 10) return send(res, 400, { ok: false, error: "Indica da 1 a 10 modelli" });
      if (!Number.isFinite(weight) || weight < 0 || weight > 100) return send(res, 400, { ok: false, error: "Il peso della qualità va da 0 a 100" });
      const list = mock ? null : await openCodeModels(false), notes = [], providers = [];
      if (list && !list.ok) notes.push("OpenCode non ha risposto: non so se riconosce tutti questi modelli");
      for (const p of config.providers || []) {
        const name = p.label || p.instanceId;
        try {
          const found = (await discoverModels(p, { mock: !!mock, cache })).models.filter(m => m.id !== "current-session");
          // A model OpenCode does not list would only give errors.
          const models = list?.ok ? found.filter(m => { const ref = modelRefFor(config, { providerInstanceId: p.instanceId, modelId: m.id }); return ref && list.refs.has(`${ref.providerID}/${ref.id}`); }) : found;
          if (models.length) providers.push({ instanceId: p.instanceId, priority: p.priority, models });
          else notes.push(`${name}: escluso, nessun modello riconosciuto da OpenCode`);
        } catch (e) { notes.push(`${name}: escluso, modelli non leggibili (${e.message})`); }
      }
      const s = suggestTasks({ providers, tasks, count, weight, reviewerDifferentFromCoder: config.policy?.reviewerDifferentFromCoder !== false, coderProvider: config.tasks?.implementation?.[0]?.providerInstanceId });
      if (tasks.includes("autocomplete")) notes.push("Autocompletamento: proposti solo i modelli di cui è stata misurata la velocità, perché mentre scrivi conta rispondere entro circa un secondo");
      if (s.leftOut.length) notes.push(`Hai più provider (${providers.length}) che modelli richiesti (${count}): in alcune catene resta fuori ${s.leftOut.join(", ")}. Per usarli tutti indica almeno ${providers.length}`);
      const chosen = Object.values(s.tasks).flat().map(e => providers.find(p => p.instanceId === e.providerInstanceId).models.find(m => m.id === e.modelId));
      if (chosen.some(m => !m.quality) && !mock) notes.push("Punteggi di qualità non raggiungibili ora: ordine stimato dal nome dei modelli");
      else if (chosen.some(m => m.quality?.basis === "none")) notes.push("Dove leggi \"qualità n/d\" non esiste un punteggio pubblicato: quei modelli valgono come uno di fascia bassa");
      if (chosen.some(m => m.quality?.basis === "estimated")) notes.push("Con ~ la qualità è stimata dai voti di Design Arena, perché manca l'indice Artificial Analysis");
      const least = Math.min(...Object.values(s.tasks).map(t => t.length));
      if (least < count && !tasks.includes("autocomplete")) notes.push(`Disponibili solo ${least} modelli adatti invece di ${count}`);
      return send(res, 200, { ok: Object.keys(s.tasks).length > 0, tasks: s.tasks, notes });
    }
    if (url.pathname === "/api/check-models" && req.method === "POST") { const { config, mock } = await body(req); return send(res, 200, { ok: true, ...await checkModels(config, { mock: !!mock }) }); }
    if (url.pathname === "/api/test-model" && req.method === "POST") { const { config, entry, mock } = await body(req); return send(res, 200, await testModel(config, entry, { mock: !!mock })); }
    if (url.pathname === "/api/validate" && req.method === "POST") return send(res, 200, validateConfig(await body(req)));
    if (url.pathname === "/api/agent-pack" && req.method === "POST") {
      const cfg = await body(req); const v = validateConfig(cfg);
      return send(res, v.ok ? 200 : 400, v.ok ? { ok: true, files: generateAgentPack(cfg) } : v);
    }
    if (url.pathname === "/api/simulate" && req.method === "POST") {
      const { config, request, failFirst } = await body(req);
      const v = validateConfig(config); if (!v.ok) return send(res, 400, v);
      const report = await runOrchestration({ request: request || "Implementa una feature", config, agentRunner: mockAgentRunner({ failFirst: failFirst || { implementation: true } }), policy: { repairOnce: true } });
      return send(res, 200, report);
    }
    const path = url.pathname === "/" ? "/public/index.html" : url.pathname;
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) return send(res, 403, { error: "forbidden" });
    return send(res, 200, await readFile(file, "utf8"), types[extname(file)] || "text/plain");
  } catch (e) { return send(res, 500, { ok: false, error: e.message }); }
});
}

export async function startConfigServer(port = Number(process.env.PORT || 4317)) {
  const server = createConfigServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return { server, url: `http://127.0.0.1:${actualPort}` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startConfigServer();
  console.log(`MultiProvider Orchestrator prototype: ${url} (local only)`);
}
