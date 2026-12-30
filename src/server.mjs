// Local-only config server. Binds 127.0.0.1. API keys posted here are saved
// only to the OS user environment/credentials file, never config or logs.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { PROVIDER_DEFINITIONS, TASK_TYPES, validateConfig, generateAgentPack } from "./core.mjs";
import { writeConfigWithBackup } from "./setup.mjs";
import { ensureAgentPack } from "./agent-pack-install.mjs";
import { discoverModels, ModelCache } from "./discovery.mjs";
import { runOrchestration, mockAgentRunner } from "./orchestrator.mjs";
import { checkForUpdate } from "./update-check.mjs";
import { saveApiKey, apiKeyStorageDescription, detectOpenCodeConnectedProviders } from "./credentials.mjs";
import { opencodeCommand } from "./opencode-command.mjs";
import { detectClaudeCode, installClaudeCode, claudeAuthGuidance, uninstallInstructions, detectClaudeAgentProvider, upgradeOpenCode, claudeAgentConnectGuidance } from "./claude-code.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const cache = new ModelCache();
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".md": "text/markdown" };

async function body(req) { let s = ""; for await (const c of req) { s += c; if (s.length > 1e6) throw new Error("body too large"); } return s ? JSON.parse(s) : {}; }
function send(res, code, data, type = "application/json") { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(typeof data === "string" ? data : JSON.stringify(data)); }

export function createConfigServer() {
let mockClaudeInstalled = false; let mockProviderPresent = false;
return createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/api/config" && req.method === "GET") { try { return send(res, 200, { ok:true, config: JSON.parse(await readFile(join(process.cwd(),"multiprovider-orchestrator.json"),"utf8")) }); } catch { return send(res, 200, { ok:false, config:null }); } }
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
      const outFile = join(process.cwd(), "multiprovider-orchestrator.json");
      const written = writeConfigWithBackup(cfg, outFile); const pack = ensureAgentPack(process.cwd());
      return send(res, 200, { ok: true, file: outFile, backup: written.backup || null, agentPackInstalled: pack.installed });
    }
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
