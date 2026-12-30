// Dynamic model discovery adapters. Credentials are read only from server-side env by NAME; never stored/logged.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { definitionById } from "./core.mjs";
import { switchToAccount } from "./accounts.mjs";
import { opencodeExec } from "./opencode-command.mjs";
import { enrichModels, loadPricingCatalog } from "./pricing.mjs";
import { detectOpenCodeConnectedProviders } from "./credentials.mjs";
const execFileP = promisify(execFile);

export class ModelCache {
  constructor(ttlMs = 5 * 60 * 1000) { this.ttlMs = ttlMs; this.map = new Map(); }
  get(key, now = Date.now()) { const v = this.map.get(key); return v && now - v.fetchedAt < this.ttlMs ? v : null; }
  set(key, value, now = Date.now()) { const v = { ...value, fetchedAt: now, fetchedAtIso: new Date(now).toISOString() }; this.map.set(key, v); return v; }
}

export function parseOpenCodeModels(stdout, providerId) {
  return String(stdout).split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    .filter(line => !providerId || line.startsWith(providerId + "/"))
    .map(line => { const id = providerId ? line.slice(providerId.length + 1) : line.split("/").slice(1).join("/"); return { id, name: id, source: "opencode-cli" }; })
    .filter(m => m.id);
}
export function parseOpenAICompatibleModels(json) {
  const arr = json?.data || json?.models || [];
  return arr.map(m => typeof m === "string" ? { id: m, name: m } : { id: m.id || m.name, name: m.name || m.id, context: m.context_length || m.context || null })
    .filter(m => m.id).map(m => ({ ...m, source: "openai-compatible:/models" }));
}
export function parseOllamaTags(json) {
  return (json?.models || []).map(m => ({ id: m.name || m.model, name: m.name || m.model, size: m.size || null, source: "ollama:/api/tags" })).filter(m => m.id);
}

export const MOCK_MODELS = {
  "github-copilot": ["mock-sonnet", "mock-versatile", "mock-light"],
  "muse-api": ["muse-spark-1.3", "muse-wonder-1.0"],
  "chatgpt": ["mock-gpt-strong", "mock-gpt-fast"],
  "claude-agent": ["opus", "sonnet", "haiku"],
  "ollama-cloud": ["mock-glm:cloud", "mock-deepseek:cloud", "mock-kimi:cloud"],
  "opencode-go": ["mock-go-coder", "mock-go-fast"],
  "openrouter": ["mock/or-model-a", "mock/or-model-b"],
  "anthropic": ["mock-claude-api"], "openai-api": ["mock-openai-api"], "gemini": ["mock-gemini"],
  "custom-openai-compatible": ["mock-custom"], "ollama": ["mock-local-8b", "mock-local-32b"],
  "lmstudio": ["mock-lmstudio"], "vllm": ["mock-vllm"], "mock": ["mock-a", "mock-b", "mock-c"],
};

async function fetchJson(url, { envVar, timeoutMs = 8000 } = {}) {
  const headers = {};
  if (envVar && process.env[envVar]) headers.Authorization = `Bearer ${process.env[envVar]}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw Object.assign(new Error(`discovery HTTP ${res.status}`), { status: res.status });
  return res.json();
}

/** instance: {instanceId, definitionId, baseURL?, envVar?}; opts: {mock?:boolean, cache?, force?} */
export async function discoverModels(instance, opts = {}) {
  const def = definitionById(instance.definitionId);
  if (!def) throw new Error(`unknown provider definition ${instance.definitionId}`);
  const cacheKey = `${instance.instanceId}:${opts.mock ? "mock" : "real"}`;
  if (opts.cache && !opts.force) { const hit = opts.cache.get(cacheKey); if (hit) return { ...hit, cached: true }; }
  let models, source;
  if (opts.mock || def.discovery === "mock") {
    models = (MOCK_MODELS[def.id] || ["mock-model"]).map(id => ({ id, name: id, source: "mock" }));
    source = "mock (demo, not real account models)";
  } else if (def.discovery === "opencode-session") { models=[{id:"current-session",name:"current-session (modello selezionato in OpenCode)",source:"opencode-session"}]; source="OpenCode sessione corrente"; } else if (def.discovery === "opencode-cli") {
    try {
      if (instance.accountLabel) await switchToAccount(instance);
      const cmd = opencodeExec(["models", def.opencodeProviderId]); const { stdout } = await execFileP(cmd.file, cmd.args, { timeout: 20000, windowsHide: true });
      models = parseOpenCodeModels(stdout, def.opencodeProviderId); source = `opencode models ${def.opencodeProviderId}`;
    } catch (e) {
      if (def.id === "github-copilot") { models = [{ id: "auto", name: "auto (Github Copilot Free: modello scelto da GitHub)", source: "github-copilot-free-auto" }]; source = "Github Copilot: discovery modelli non disponibile, uso auto (verifica /connect se non connesso)"; }
      else throw Object.assign(new Error(`OpenCode CLI discovery failed (${e.code || e.message}). Install OpenCode, /connect ${def.label}, then retry. No silent mock substitution.`), { status: e.code === "ENOENT" ? 503 : 502 });
    }
  } else if (def.discovery === "ollama-monthly-plan") {
    const accessMethod = instance.accessMethod || def.defaultAccessMethod || "local-signin";
    if (accessMethod === "api-key") {
      const base = (instance.baseURL || "https://ollama.com/api").replace(/\/$/, "");
      models = parseOllamaTags(await fetchJson(`${base}/tags`, { envVar: instance.envVar || "OLLAMA_API_KEY" }))
        .filter(m => /(?::cloud|-cloud)$/.test(m.id));
      source = `${base}/tags (diretto API key, stesso piano mensile/crediti)`;
    } else {
      const base = (instance.baseURL || "http://127.0.0.1:11434").replace(/\/v1\/?$/, "").replace(/\/$/, "");
      models = parseOllamaTags(await fetchJson(`${base}/api/tags`)).filter(m => /(?::cloud|-cloud)$/.test(m.id));
      source = `${base}/api/tags (ollama signin locale, modelli :cloud, nessuna API key)`;
      if (!models.length) throw Object.assign(new Error("Nessun modello :cloud nel server Ollama locale. Esegui ollama signin con account piano mensile e ollama pull <modello>:cloud, poi riprova."), { status: 404 });
    }
  } else if (def.discovery === "ollama-local") {
    const base = (instance.baseURL || def.baseURL).replace(/\/v1\/?$/, "").replace(/\/$/, "");
    models = parseOllamaTags(await fetchJson(`${base}/api/tags`)); source = `${base}/api/tags`;
  } else { // openai-compatible incl. lmstudio, vllm, openrouter, custom
    const base = (instance.baseURL || def.baseURL || "").replace(/\/$/, "");
    models = parseOpenAICompatibleModels(await fetchJson(`${base}/models`, { envVar: instance.envVar || def.envVar }));
    source = `${base}/models`;
  }
  const catalog = opts.mock || opts.pricing === false ? null : await loadPricingCatalog({ fetchImpl: opts.pricingFetch });
  models = enrichModels(def, models, catalog).sort((a,b)=>a.id.localeCompare(b.id));
  const result = { ok: true, providerInstanceId: instance.instanceId, definitionId: def.id, source, models, pricingSource: catalog ? "Models.dev + prezzi noti provider" : "prezzi noti provider / n/d" };
  return opts.cache ? opts.cache.set(cacheKey, result) : { ...result, fetchedAt: Date.now(), fetchedAtIso: new Date().toISOString() };
}
