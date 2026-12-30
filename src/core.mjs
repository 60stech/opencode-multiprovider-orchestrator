// MultiProvider Orchestrator by 60s Tech — core (no credentials, no prompt/code logging)

export const PROVIDER_DEFINITIONS = [
  { id: "opencode", label: "OpenCode (modello sessione corrente)", authType: "opencode-session", opencodeProviderId: "opencode", discovery: "opencode-session", plan: "default OpenCode", note: "Orchestratore di default: usa modello corrente selezionato in OpenCode. Fallback finale sempre OpenCode." },
  { id: "github-copilot", label: "Github Copilot (Free/Pro/Pro+/Max/Business)", authType: "oauth-subscription", opencodeProviderId: "github-copilot", discovery: "opencode-cli", plan: "Copilot Free/Pro/Pro+/Max/Business", note: "Device OAuth in OpenCode /connect. Models depend on account/plan/policy." },
  { id: "muse-api", label: "Muse API (Meta Model API)", authType: "api-key", opencodeProviderId: "meta", discovery: "openai-compatible", baseURL: "https://api.meta.ai/v1", envVar: "MODEL_API_KEY", plan: "Meta Model API pay-as-you-go/preview", note: "Muse Spark/Wonder via Meta Model API. Separate from Muse app credits and from Muse; requires MODEL_API_KEY from dev.meta.ai." },
  { id: "chatgpt", label: "ChatGPT Plus/Pro", authType: "oauth-subscription", opencodeProviderId: "openai", discovery: "opencode-cli", plan: "ChatGPT Plus/Pro", note: "OpenCode: connect OpenAI, choose Sign in with ChatGPT. Usage counts against plan." },
  { id: "claude-agent", label: "Claude Agent (provider integrato OpenCode)", authType: "official-client", opencodeProviderId: "claude-agent", discovery: "opencode-cli", plan: "Claude Pro/Max", note: "Integrated OpenCode provider, not a separate Anthropic plugin. Requires Claude Code prerequisite + claude auth login, then opencode auth login claude-agent." },
  { id: "ollama-cloud", label: "Ollama piano mensile (Pro/Max/Team)", authType: "monthly-plan", opencodeProviderId: "ollama", discovery: "ollama-monthly-plan", baseURL: "http://127.0.0.1:11434", plan: "Ollama Pro/Max/Team", planOptions: ["pro","max","team"], defaultPlan: "pro", defaultAccessMethod: "local-signin", accessMethods: [
      { id: "local-signin", label: "Consigliato: ollama signin + server locale + modelli :cloud", authType: "monthly-plan-signin", baseURL: "http://127.0.0.1:11434", opencodeProviderId: "ollama", requiresApiKey: false },
      { id: "api-key", label: "Diretto API key verso ollama.com/api (stesso piano/crediti)", authType: "monthly-plan-api-key", baseURL: "https://ollama.com/api", envVar: "OLLAMA_API_KEY", opencodeProviderId: "ollama-cloud", requiresApiKey: true },
    ], note: "Piano mensile con crediti inclusi. Percorso principale: ollama signin, server Ollama locale, modelli :cloud, nessuna API key creata/inviata. API key solo accesso diretto opzionale allo stesso account/piano/crediti, non pay-as-you-go separato." },
  { id: "opencode-go", label: "OpenCode Go", authType: "plan-api-key", opencodeProviderId: "opencode-go", discovery: "opencode-cli", envVar: "OPENCODE_API_KEY", plan: "OpenCode Go", note: "Connect OpenCode account in OpenCode." },
  { id: "openrouter", label: "OpenRouter API", authType: "api-key", opencodeProviderId: "openrouter", discovery: "openai-compatible", baseURL: "https://openrouter.ai/api/v1", envVar: "OPENROUTER_API_KEY", plan: "pay-as-you-go" },
  { id: "anthropic", label: "Anthropic API", authType: "api-key", opencodeProviderId: "anthropic", discovery: "opencode-cli", envVar: "ANTHROPIC_API_KEY", plan: "pay-as-you-go" },
  { id: "openai-api", label: "OpenAI API", authType: "api-key", opencodeProviderId: "openai", discovery: "opencode-cli", envVar: "OPENAI_API_KEY", plan: "pay-as-you-go" },
  { id: "gemini", label: "Google Gemini API", authType: "api-key", opencodeProviderId: "google", discovery: "opencode-cli", envVar: "GEMINI_API_KEY", plan: "pay-as-you-go / AI Ultra pilot" },
  { id: "custom-openai-compatible", label: "Custom OpenAI-compatible API", authType: "api-key", opencodeProviderId: "custom", discovery: "openai-compatible", baseURL: "https://example.invalid/v1", envVar: "CUSTOM_LLM_API_KEY", plan: "pay-as-you-go" },
  { id: "ollama", label: "Ollama locale", authType: "none-local", opencodeProviderId: "ollama", discovery: "ollama-local", baseURL: "http://127.0.0.1:11434", plan: "local, no key" },
  { id: "lmstudio", label: "LM Studio locale", authType: "none-local", opencodeProviderId: "lmstudio", discovery: "openai-compatible", baseURL: "http://127.0.0.1:1234/v1", plan: "local, no key" },
  { id: "vllm", label: "vLLM locale", authType: "none-local", opencodeProviderId: "vllm", discovery: "openai-compatible", baseURL: "http://127.0.0.1:8000/v1", plan: "local, no key" },
  { id: "mock", label: "Mock provider (demo/test)", authType: "mock", opencodeProviderId: "mock", discovery: "mock", plan: "demo only" },
];

export const TASK_TYPES = ["orchestration","planning","implementation","debugging","review","research","testing","documentation"];

const FORBIDDEN_KEYS = /^(api[_-]?key|apikey|token|access[_-]?token|refresh[_-]?token|secret|password|authorization|cookie)$/i;
const ENV_NAME = /^[A-Z][A-Z0-9_]{1,63}$/;

export function definitionById(id) { return PROVIDER_DEFINITIONS.find(d => d.id === id) || null; }

export function findCredentialFields(value, path = "$", hits = []) {
  if (Array.isArray(value)) value.forEach((v, i) => findCredentialFields(v, `${path}[${i}]`, hits));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.test(k) && typeof v === "string" && v.length > 0 && !/^\{env:[A-Z0-9_]+\}$/.test(v)) hits.push(`${path}.${k}`);
      findCredentialFields(v, `${path}.${k}`, hits);
    }
  }
  return hits;
}

export function validateConfig(config) {
  const errors = [], warnings = [];
  if (!config || typeof config !== "object") return { ok: false, errors: ["config must be an object"], warnings };
  if (config.version !== 1) errors.push("version must be 1");
  const creds = findCredentialFields(config);
  if (creds.length) errors.push(`credential fields forbidden in config: ${creds.join(", ")}`);
  const providers = Array.isArray(config.providers) ? config.providers : [];
  if (!providers.length) errors.push("configure at least one provider");
  const ids = new Set();
  for (const p of providers) {
    if (!p.instanceId || ids.has(p.instanceId)) errors.push(`provider instanceId missing/duplicate: ${p.instanceId}`);
    ids.add(p.instanceId);
    if (!definitionById(p.definitionId)) errors.push(`unknown provider definition: ${p.definitionId}`);
    if (p.accountLabel != null && (typeof p.accountLabel !== "string" || !p.accountLabel.trim() || p.accountLabel.length > 80)) errors.push(`accountLabel must be a short label: ${p.instanceId}`);
    if (p.envVar && !ENV_NAME.test(p.envVar)) errors.push(`envVar must be a NAME only, not a value: ${p.instanceId}`);
    if (p.baseURL && !/^https?:\/\//.test(p.baseURL)) errors.push(`baseURL must be http(s): ${p.instanceId}`);
    if (p.definitionId === "ollama-cloud") {
      if (p.plan && !["pro","max","team"].includes(p.plan)) errors.push(`ollama plan must be pro|max|team: ${p.instanceId}`);
      if (p.accessMethod && !["local-signin","api-key"].includes(p.accessMethod)) errors.push(`ollama accessMethod must be local-signin|api-key: ${p.instanceId}`);
      if ((p.accessMethod || "local-signin") === "local-signin" && p.envVar) errors.push(`ollama local-signin must not configure an API key envVar: ${p.instanceId}`);
    }
  }
  const tasks = config.tasks || {};
  for (const [task, cascade] of Object.entries(tasks)) {
    if (!Array.isArray(cascade) || !cascade.length) { errors.push(`task ${task}: cascade empty`); continue; }
    cascade.forEach((e, i) => {
      if (!ids.has(e.providerInstanceId)) errors.push(`task ${task}[${i}]: unknown providerInstanceId ${e.providerInstanceId}`);
      if (!e.modelId) errors.push(`task ${task}[${i}]: modelId required (choose from dynamic dropdown)`);
      if (e.maxAttempts != null && (!Number.isInteger(e.maxAttempts) || e.maxAttempts < 1 || e.maxAttempts > 5)) errors.push(`task ${task}[${i}]: maxAttempts 1..5`);
      if (e.budgetUsd != null && e.budgetUsd < 0) errors.push(`task ${task}[${i}]: budgetUsd >= 0`);
    });
  }
  if (config.policy?.reviewerDifferentFromCoder) {
    const coder = tasks.implementation?.[0]?.providerInstanceId;
    const review = tasks.review || [];
    if (coder && review.length && review.every(e => e.providerInstanceId === coder))
      errors.push("reviewer must differ from coder provider (all review entries use coder provider)");
    if (coder && review[0]?.providerInstanceId === coder)
      warnings.push("review primary uses same provider as coder primary; fallback differs");
  }
  if (config.policy?.maxFallbacks != null && config.policy.maxFallbacks > 5) warnings.push("maxFallbacks > 5 risks loops/cost");
  return { ok: errors.length === 0, errors, warnings };
}

export function classifyError(err = {}) {
  const status = err.status ?? err.statusCode ?? err.code;
  const msg = String(err.message || err.type || "").toLowerCase();
  if (status === 429 || /rate.?limit|too many requests/.test(msg)) return { kind: "rate_limit", retryable: true, fallback: true, cooldownSec: 300 };
  if (status === 402 || /credit|quota|insufficient|billing|payment required|usage limit|limit reached/.test(msg)) return { kind: "quota_or_credits", retryable: false, fallback: true, cooldownSec: 3600 };
  if (status === 401 || status === 403 || /unauthor|forbidden|invalid api key|not entitled/.test(msg)) return { kind: "auth_or_entitlement", retryable: false, fallback: true, cooldownSec: 3600 };
  if (/concurren|queue|too many.*parallel|capacity/.test(msg)) return { kind: "concurrency", retryable: true, fallback: true, cooldownSec: 120 };
  if (/timeout|timed out|etimedout|econnreset|network/.test(msg) || status === 408 || status === 504) return { kind: "timeout_or_network", retryable: true, fallback: true, cooldownSec: 120 };
  if (status >= 500 || /overload|unavailable|server error/.test(msg)) return { kind: "provider_overload", retryable: true, fallback: true, cooldownSec: 180 };
  if (status === 404 || /model.*not found|unknown model|not available/.test(msg)) return { kind: "model_unavailable", retryable: false, fallback: true, cooldownSec: 86400 };
  if (/context.*(length|overflow|too long)|too many tokens/.test(msg)) return { kind: "context_overflow", retryable: false, fallback: true, cooldownSec: 0, needsCompactionOrLargerContext: true };
  return { kind: "unknown", retryable: false, fallback: false, cooldownSec: 0 };
}

export class CooldownStore {
  constructor() { this.until = new Map(); }
  key(providerInstanceId, modelId) { return `${providerInstanceId}/${modelId}`; }
  set(providerInstanceId, modelId, seconds, now = Date.now()) { if (seconds > 0) this.until.set(this.key(providerInstanceId, modelId), now + seconds * 1000); }
  isCooling(providerInstanceId, modelId, now = Date.now()) { const t = this.until.get(this.key(providerInstanceId, modelId)); return !!t && t > now; }
  remainingSec(providerInstanceId, modelId, now = Date.now()) { const t = this.until.get(this.key(providerInstanceId, modelId)); return t ? Math.max(0, Math.ceil((t - now) / 1000)) : 0; }
}

export function sanitizeEvent(event) {
  const { prompt, code, content, apiKey, token, secret, authorization, ...rest } = event || {};
  return rest;
}

/**
 * Execute a cascade. runner(entry, attempt) -> {costUsd?, result?} or throws {status,message,retryAfterMs?}
 * Budget: policy.budgetUsd total; entry.estimatedCostUsd checked before attempt; entry.budgetUsd caps that entry.
 */
export async function executeCascade({ task, cascade, runner, policy = {}, cooldown = new CooldownStore(), now = () => Date.now(), log = [] }) {
  const maxFallbacks = policy.maxFallbacks ?? 2;
  const entries = cascade.slice(0, 1 + maxFallbacks);
  let spent = 0;
  const budget = policy.budgetUsd ?? Infinity;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (cooldown.isCooling(entry.providerInstanceId, entry.modelId, now())) {
      log.push(sanitizeEvent({ type: "skip_cooldown", task, provider: entry.providerInstanceId, model: entry.modelId, remainingSec: cooldown.remainingSec(entry.providerInstanceId, entry.modelId, now()) }));
      continue;
    }
    const est = entry.estimatedCostUsd ?? 0;
    if (spent + est > budget || (entry.budgetUsd != null && est > entry.budgetUsd)) {
      log.push(sanitizeEvent({ type: "skip_budget", task, provider: entry.providerInstanceId, model: entry.modelId, estimatedCostUsd: est, spentUsd: spent, budgetUsd: budget === Infinity ? null : budget }));
      continue;
    }
    const attempts = entry.maxAttempts ?? 1;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const out = await runner(entry, attempt);
        const cost = out?.costUsd ?? est;
        spent += cost;
        log.push(sanitizeEvent({ type: "success", task, provider: entry.providerInstanceId, model: entry.modelId, attempt, costUsd: cost, spentUsd: spent, fallbackIndex: i }));
        return { ok: true, entry, result: out?.result ?? null, spentUsd: spent, log };
      } catch (err) {
        const c = classifyError(err);
        const cooldownSec = Math.max(300, err.retryAfterMs ? Math.ceil(err.retryAfterMs / 1000) : (entry.cooldownSec ?? c.cooldownSec));
        log.push(sanitizeEvent({ type: "error", task, provider: entry.providerInstanceId, model: entry.modelId, attempt, kind: c.kind, status: err.status ?? null, cooldownSec }));
        if (attempt < attempts && c.retryable) continue;
        cooldown.set(entry.providerInstanceId, entry.modelId, cooldownSec, now());
        if (!c.fallback) return { ok: false, reason: c.kind, spentUsd: spent, log };
        break;
      }
    }
  }
  log.push(sanitizeEvent({ type: "stop", task, reason: "cascade_exhausted", spentUsd: spent }));
  return { ok: false, reason: "cascade_exhausted", spentUsd: spent, log };
}

export function resolveCascade(config, task, { cooldown = new CooldownStore(), now = Date.now(), spentUsd = 0 } = {}) {
  const cascade = config.tasks?.[task] || [];
  const maxEntries = 1 + (config.policy?.maxFallbacks ?? 2);
  return cascade.slice(0, maxEntries).map(entry => ({
    ...entry,
    cooling: cooldown.isCooling(entry.providerInstanceId, entry.modelId, now),
    overBudget: spentUsd + (entry.estimatedCostUsd ?? 0) > (config.policy?.budgetUsd ?? Infinity),
  }));
}

const AGENTS = [
  ["orchestrator", "primary", "orchestration", "Classifica il task, delega ai subagenti secondo le cascate, controlla budget/fallback, sintetizza. Se un subagente/modello fallisce per quota, credito, indisponibilità o timeout: non fermarti, riprova subito con il fallback successivo della cascata; ultimo fallback sempre agente fallback-opencode con modello sessione OpenCode. Non modificare file direttamente.", [["edit","*","deny"],["shell","*","ask"]]],
  ["planner", "subagent", "planning", "Piano, alternative, rischi. Sola lettura.", [["edit","*","deny"],["shell","*","deny"]]],
  ["coder", "subagent", "implementation", "Implementazione minima, diff piccolo, test mirati. Se limite/quota: fermati e riporta, l'orchestratore passa al fallback.", [["edit","*","allow"],["shell","*","ask"]]],
  ["debugger", "subagent", "debugging", "Riproduci, causa radice, fix minimo, test di regressione.", [["edit","*","allow"],["shell","*","ask"]]],
  ["reviewer", "subagent", "review", "Review indipendente: correttezza, sicurezza, regressioni. Sola lettura, findings per severità con file/linea.", [["edit","*","deny"],["shell","*","deny"]]],
  ["researcher", "subagent", "research", "Documentazione e fonti ufficiali, versioni verificate. Niente modifiche.", [["edit","*","deny"],["shell","*","deny"]]],
  ["tester", "subagent", "testing", "Esegui test mirati e regressione, riporta esiti esatti. Niente modifiche salvo richiesta.", [["edit","*","deny"],["shell","*","ask"]]],
  ["fallback-opencode", "subagent", "orchestration", "Fallback finale OpenCode: esegui il task con modello sessione corrente quando provider precedenti falliscono.", [["edit","*","ask"],["shell","*","ask"]]],
  ["docs", "subagent", "documentation", "README/guide/changelog. Modifica solo documentazione.", [["edit","*.md","allow"],["shell","*","deny"]]],
];

export const AGENT_MARKER = "MultiProvider Orchestrator by 60s Tech";
export function isSessionModel(entry) { return entry?.modelId === "current-session"; }

/** Cascade entry -> OpenCode model reference; null when it means "session model" or is not resolvable. */
export function modelRefFor(config, entry) {
  if (!entry?.modelId || isSessionModel(entry)) return null;
  const provider = (config?.providers || []).find(p => p.instanceId === entry.providerInstanceId);
  const def = provider && definitionById(provider.definitionId);
  if (!def) return null;
  const access = def.accessMethods?.find(a => a.id === provider.accessMethod);
  return { providerID: access?.opencodeProviderId || def.opencodeProviderId, id: entry.modelId };
}
/** Primary model of the cascade; null = the agent uses the OpenCode session model. */
export function resolveTaskModel(config, task) {
  for (const entry of config?.tasks?.[task] || []) { if (isSessionModel(entry)) return null; const ref = modelRefFor(config, entry); if (ref) return ref; }
  return null;
}

/** Single source for both the agent files and the agents the plugin registers at runtime. */
export function buildAgentDefinitions(config) {
  return AGENTS.map(([name, mode, task, prompt, perms]) => {
    const cascadeNote = (config?.tasks?.[task] || []).map((e, i) => `${i + 1}. ${e.providerInstanceId}/${e.modelId}`).join("\n");
    return {
      name, mode, task, description: `${name} — ${AGENT_MARKER} (${task})`,
      // fallback-opencode is the way out when configured models fail: never pin it to one of them.
      model: name === "fallback-opencode" ? null : resolveTaskModel(config, task),
      permissions: perms.map(([action, resource, effect]) => ({ action, resource, effect })),
      system: `${prompt}\n\nCascata configurata per ${task} (fallback gestito da MultiProvider Orchestrator, non dal prompt):\n${cascadeNote || "(nessuna: configura nella UI)"}`,
    };
  });
}

export function generateAgentPack(config) {
  const files = {};
  for (const a of buildAgentDefinitions(config)) {
    const modelLine = a.model ? `model: ${a.model.providerID}/${a.model.id}\n` : "";
    files[`.opencode/agents/${a.name}.md`] =
`---\ndescription: ${a.description}\nmode: ${a.mode}\n${modelLine}permissions:\n${a.permissions.map(p => `  - action: ${p.action}\n    resource: "${p.resource}"\n    effect: ${p.effect}`).join("\n")}\n---\n\n${a.system}\n`;
  }
  files["opencode.jsonc"] = JSON.stringify({ $schema: "https://opencode.ai/config.json", default_agent: "orchestrator", experimental: { subagent_depth: 1 } }, null, 2) + "\n";
  return files;
}
