// MultiProvider Orchestrator by 60s Tech — core (no credentials, no prompt/code logging)

export const PROVIDER_DEFINITIONS = [
  { id: "opencode", label: "OpenCode (sessione corrente o modelli OpenCode)", authType: "opencode-session", opencodeProviderId: "opencode", discovery: "opencode-session", plan: "default OpenCode", note: "current-session = modello selezionato in OpenCode; oppure un modello OpenCode fisso. Fallback finale sempre current-session." },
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
/** Tasks that share one cascade and one agent. The id is the task whose cascade the group uses. */
export const TASK_GROUPS = [
  { id: "orchestration", label: "Coordinamento", about: "capire e delegare", tasks: ["orchestration"] },
  { id: "research", label: "Analisi", about: "ricerca e piani", tasks: ["research", "planning"] },
  { id: "implementation", label: "Sviluppo", about: "codice, errori, test, documentazione", tasks: ["implementation", "debugging", "testing", "documentation"] },
  { id: "review", label: "Revisione", about: "controllo indipendente", tasks: ["review"] },
];
/** Suggestions while typing, only through the API. Optional and apart: without models it has no agent, and it is never delegated to. */
export const COMPLETION_GROUP = { id: "autocomplete", label: "Autocompletamento", about: "suggerimenti mentre scrivi, via API (facoltativo)", tasks: ["autocomplete"] };
const ALL_GROUPS = [...TASK_GROUPS, COMPLETION_GROUP];
const TASK_NAMES = { planning: "Piani", debugging: "Errori", testing: "Test", documentation: "Documentazione" };
export const groupOf = (task) => ALL_GROUPS.find((g) => g.tasks.includes(task)) || null;
export const taskLabel = (task) => TASK_NAMES[task] || ALL_GROUPS.find((g) => g.id === task)?.label || task;
const chainKey = (cascade) => (cascade || []).filter((e) => !e.automaticFinalFallback).map((e) => `${e.providerInstanceId}/${e.modelId}`).join(" > ");
/** A task has its own agent only when its cascade differs from the one of its group. */
export function isCustomTask(config, task) {
  const group = groupOf(task), own = config?.tasks?.[task];
  return !!group && group.id !== task && !!own?.length && chainKey(own) !== chainKey(config.tasks[group.id]);
}
export function cascadeFor(config, task) {
  const own = config?.tasks?.[task];
  return own?.length ? own : config?.tasks?.[groupOf(task)?.id] || [];
}
/** Drops tasks that repeat their group's cascade; `conflicts` lists the groups whose tasks still differ. */
export function unifyTasks(tasks) {
  const next = { ...tasks }, conflicts = [];
  for (const group of TASK_GROUPS) {
    const present = group.tasks.filter((t) => next[t]?.length);
    if (!present.length) continue;
    if (!next[group.id]?.length) next[group.id] = next[present[0]];
    const options = new Map();
    for (const task of group.tasks) {
      if (!next[task]?.length) { delete next[task]; continue; }
      const key = chainKey(next[task]);
      if (!options.has(key)) options.set(key, { tasks: [], cascade: next[task] });
      options.get(key).tasks.push(task);
      if (task !== group.id && key === chainKey(next[group.id])) delete next[task];
    }
    if (options.size > 1) conflicts.push({ group: group.id, options: [...options.values()] });
  }
  return { tasks: next, conflicts };
}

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
  if (config.version !== 1) errors.push("Versione della configurazione non supportata (deve essere 1)");
  const creds = findCredentialFields(config);
  if (creds.length) errors.push(`La configurazione non può contenere credenziali: ${creds.join(", ")}`);
  const providers = Array.isArray(config.providers) ? config.providers : [];
  if (!providers.length) errors.push("Aggiungi almeno un provider");
  const ids = new Set();
  for (const p of providers) {
    if (!p.instanceId || ids.has(p.instanceId)) errors.push(`Provider senza identificativo o duplicato: ${p.instanceId}`);
    ids.add(p.instanceId);
    if (!definitionById(p.definitionId)) errors.push(`Tipo di provider sconosciuto: ${p.definitionId}`);
    if (p.accountLabel != null && (typeof p.accountLabel !== "string" || !p.accountLabel.trim() || p.accountLabel.length > 80)) errors.push(`Etichetta account vuota o troppo lunga: ${p.instanceId}`);
    if (p.accountAuto != null && typeof p.accountAuto !== "boolean") errors.push(`accountAuto deve essere true o false: ${p.instanceId}`);
    if (p.envVar && !ENV_NAME.test(p.envVar)) errors.push(`Per la API key indica solo il NOME della variabile, non il valore: ${p.instanceId}`);
    if (p.baseURL && !/^https?:\/\//.test(p.baseURL)) errors.push(`L'indirizzo deve iniziare con http:// o https://: ${p.instanceId}`);
    if (p.definitionId === "ollama-cloud") {
      if (p.plan && !["pro","max","team"].includes(p.plan)) errors.push(`Il piano Ollama deve essere pro, max o team: ${p.instanceId}`);
      if (p.accessMethod && !["local-signin","api-key"].includes(p.accessMethod)) errors.push(`Il metodo di accesso Ollama deve essere local-signin o api-key: ${p.instanceId}`);
      if ((p.accessMethod || "local-signin") === "local-signin" && p.envVar) errors.push(`Con ollama signin locale non va indicata una API key: ${p.instanceId}`);
    }
  }
  const tasks = config.tasks || {};
  for (const [task, cascade] of Object.entries(tasks)) {
    if (!Array.isArray(cascade) || !cascade.length) { errors.push(`${taskLabel(task)}: nessun modello, aggiungi almeno una riga`); continue; }
    cascade.forEach((e, i) => {
      if (!ids.has(e.providerInstanceId)) errors.push(`${taskLabel(task)}, riga ${i + 1}: provider inesistente ${e.providerInstanceId}`);
      if (e.account != null && (typeof e.account !== "string" || !e.account.trim() || e.account.length > 80)) errors.push(`${taskLabel(task)}, riga ${i + 1}: account non valido`);
      if (!e.modelId) errors.push(`${taskLabel(task)}, riga ${i + 1}: scegli un modello`);
      if (e.maxAttempts != null && (!Number.isInteger(e.maxAttempts) || e.maxAttempts < 1 || e.maxAttempts > 5)) errors.push(`${taskLabel(task)}, riga ${i + 1}: i tentativi devono essere da 1 a 5`);
    });
  }
  if (Array.isArray(tasks.autocomplete) && tasks.autocomplete.some(isSessionModel)) errors.push("Autocompletamento: scegli un modello preciso, non quello della sessione");
  if (config.policy?.reviewerDifferentFromCoder) {
    const coder = tasks.implementation?.[0]?.providerInstanceId;
    const review = tasks.review || [];
    if (coder && review.length && review.every(e => e.providerInstanceId === coder))
      errors.push("Il reviewer deve usare un provider diverso dal coder: in Revisione tutte le righe usano lo stesso provider della prima riga di Sviluppo");
    if (coder && review[0]?.providerInstanceId === coder)
      warnings.push("Reviewer e coder usano lo stesso provider al primo posto: per una revisione indipendente cambia la prima riga di Revisione");
  }
  const usage = config.policy?.usageThresholds;
  if (usage != null) {
    const { warn = 70, high = 90 } = usage;
    if (![warn, high].every(Number.isFinite) || warn <= 0 || warn >= high || high > 100) errors.push("Soglie dei crediti non valide: servono due numeri crescenti tra 1 e 100 (warn, high)");
  }
  const accounts = config.policy?.accountFallback;
  if (accounts != null && typeof accounts !== "boolean") errors.push("accountFallback deve essere true o false");
  for (const [task, cascade] of Object.entries(tasks)) {
    const seen = new Map();
    (Array.isArray(cascade) ? cascade : []).forEach((e, i) => {
      const ref = modelRefFor(config, e); if (!ref) return;
      const key = `${ref.providerID}/${ref.id}/${allowedAccount(config, e) ?? ""}`;
      if (seen.has(key)) warnings.push(`${taskLabel(task)}: le righe ${seen.get(key)} e ${i + 1} usano lo stesso modello con lo stesso account, la seconda viene ignorata${accountFor(config, e) && !allowedAccount(config, e) ? " (il passaggio tra account non è attivo)" : ""}`);
      else seen.set(key, i + 1);
    });
  }
  const wanted = config.policy?.modelsPerTask;
  if (wanted != null && (!Number.isInteger(wanted) || wanted < 1 || wanted > 10)) errors.push("I modelli da suggerire devono essere da 1 a 10");
  const weight = config.policy?.qualityWeight;
  if (weight != null && (!Number.isFinite(weight) || weight < 0 || weight > 100)) errors.push("Il peso della qualità deve essere da 0 a 100");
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
 * Every row is tried, in order, until one answers.
 */
export async function executeCascade({ task, cascade, runner, cooldown = new CooldownStore(), now = () => Date.now(), log = [] }) {
  const entries = cascade;
  let spent = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (cooldown.isCooling(entry.providerInstanceId, entry.modelId, now())) {
      log.push(sanitizeEvent({ type: "skip_cooldown", task, provider: entry.providerInstanceId, model: entry.modelId, remainingSec: cooldown.remainingSec(entry.providerInstanceId, entry.modelId, now()) }));
      continue;
    }
    const est = entry.estimatedCostUsd ?? 0;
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

export function resolveCascade(config, task, { cooldown = new CooldownStore(), now = Date.now() } = {}) {
  return cascadeFor(config, task).map(entry => ({
    ...entry,
    cooling: cooldown.isCooling(entry.providerInstanceId, entry.modelId, now),
  }));
}

// The last matching rule wins. OpenCode's own agents would ignore the configured models,
// so only MPO agents are allowed; short readings do not need a subagent and its context.
const orchestratorPermissions = (names) => [
  ...["edit", "shell", "webfetch", "websearch", "subagent"].map((action) => [action, "*", "deny"]),
  ...names.map((name) => ["subagent", name, "allow"]),
];
const READ_ONLY = [["edit","*","deny"],["shell","*","deny"]];
// name, mode, task, when to use it, instructions, permissions
const AGENTS = [
  ["orchestrator", "primary", "orchestration", "coordina gli agenti MPO", "", []],
  ["researcher", "subagent", "research", "cercare e leggere file, codice e documentazione", "Cerca e legge file e codice del progetto, documentazione e fonti ufficiali, versioni verificate. Niente modifiche.", READ_ONLY],
  ["planner", "subagent", "planning", "piani e alternative", "Piano, alternative, rischi. Sola lettura.", READ_ONLY],
  ["coder", "subagent", "implementation", "scrivere o modificare codice", "Implementazione minima, diff piccolo, test mirati.", [["edit","*","allow"],["shell","*","ask"]]],
  ["debugger", "subagent", "debugging", "trovare e correggere errori", "Riproduci, causa radice, fix minimo, test di regressione.", [["edit","*","allow"],["shell","*","ask"]]],
  ["tester", "subagent", "testing", "eseguire test", "Esegui test mirati e regressione, riporta esiti esatti. Non modificare il codice se non è richiesto.", [["edit","*","deny"],["shell","*","ask"]]],
  ["docs", "subagent", "documentation", "scrivere documentazione", "README/guide/changelog. Modifica solo documentazione.", [["edit","*.md","allow"],["shell","*","deny"]]],
  ["reviewer", "subagent", "review", "revisione indipendente", "Review indipendente: correttezza, sicurezza, regressioni. Sola lettura, findings per severità con file/linea.", READ_ONLY],
  ["completer", "subagent", "autocomplete", "completare il codice mentre si scrive", "Completa il codice nel punto indicato, senza spiegazioni.", READ_ONLY],
  ["fallback-opencode", "subagent", "orchestration", "solo se gli altri agenti falliscono", "Fallback finale OpenCode: esegui il task con modello sessione corrente quando provider precedenti falliscono.", [["edit","*","ask"],["shell","*","ask"]]],
];
const ORCHESTRATOR_PROMPT = (delegations) => `Capisci la richiesta, delega ai subagenti, controlla i risultati, sintetizza. Per una lettura semplice (pochi file già noti o una sola ricerca) fai da solo con read, glob e grep: delegare costa un contesto nuovo. Tutto il resto va delegato: ogni agente usa il modello scelto dall'utente per quel lavoro. Deleghe:
${delegations}
Affida un lavoro intero a un solo agente (per esempio codice, test e correzioni insieme) invece di dividerlo, e passagli file, vincoli e risultati già noti. Usa solo questi agenti, mai explore o general. Il passaggio al modello successivo è automatico: se un subagente fallisce comunque, affida il compito una sola volta a fallback-opencode, poi riferisci l'errore. Non modificare file direttamente.`;
/** The agent that does a task: its own when customised, otherwise the one of its group. */
export function agentFor(config, task) {
  const wanted = isCustomTask(config, task) ? task : groupOf(task)?.id;
  return AGENTS.find(([, , t]) => t === wanted)?.[0] ?? null;
}
/** Agent name -> task type it is configured by. */
export const AGENT_TASK = Object.fromEntries(AGENTS.map(([name, , task]) => [name, task]));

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
const providerOf = (config, entry) => (config?.providers || []).find((p) => p.instanceId === entry?.providerInstanceId);
const openCodeId = (p) => definitionById(p?.definitionId)?.opencodeProviderId;
/** Automatic choice among the accounts connected in OpenCode: the default. Otherwise each row names its own. */
export const isAutoAccount = (p) => !!openCodeId(p) && p.accountAuto !== false && !p.accountLabel;
/** Account a row names, or null = automatic, or the one active in OpenCode. Two copies of a provider with a label each are the older way to say it. */
export function accountFor(config, entry) {
  const own = providerOf(config, entry), id = openCodeId(own);
  if (!id) return null;
  if (own.accountAuto === false) return entry.account || null;
  if (!own.accountLabel) return null;
  return config.providers.some((p) => p !== own && openCodeId(p) === id && p.accountLabel && p.accountLabel !== own.accountLabel) ? own.accountLabel : null;
}
/** Short name of a provider with its account: what tells two rows of a menu apart. */
export function accountTitle(definitionId, account) {
  const full = definitionById(definitionId)?.label || definitionId;
  if (!account) return full;
  const short = full.replace(/ *\(.*$/, "").replace(/ API$/, "");
  return account.toLowerCase().startsWith(short.toLowerCase()) ? account : `${short} · ${account}`;
}
const mapTasks = (tasks, fn) => Object.fromEntries(Object.entries(tasks || {}).map(([t, rows]) => [t, fn(rows || [])]));
const collapse = (rows, instanceId) => rows.map((e) => { if (e.providerInstanceId !== instanceId) return e; const { account, ...rest } = e; return rest; })
  .filter((e, i, all) => e.providerInstanceId !== instanceId || all.findIndex((x) => x.providerInstanceId === instanceId && x.modelId === e.modelId) === i);
/** Turns the automatic choice on (rows differing only by account become one) or off (rows take the active account, first of `accounts`). */
export function setAccountAuto(config, instanceId, auto, accounts = []) {
  const providers = config.providers.map((p) => { if (p.instanceId !== instanceId) return p; const { accountAuto, ...rest } = p; return auto ? rest : { ...rest, accountAuto: false }; });
  const next = { ...config, providers };
  return auto ? { ...next, tasks: mapTasks(config.tasks, (rows) => collapse(rows, instanceId)) } : settleAccounts(next, () => accounts);
}
/** Rows of providers without the automatic choice always name an account: new ones take the active one. */
export function settleAccounts(config, accountsOf) {
  const explicit = new Map(config.providers.filter((p) => p.accountAuto === false).map((p) => [p.instanceId, accountsOf(p.definitionId)[0]]));
  return { ...config, tasks: mapTasks(config.tasks, (rows) => rows.map((e) => explicit.get(e.providerInstanceId) && !e.account ? { ...e, account: explicit.get(e.providerInstanceId) } : e)) };
}
/** One provider for all its accounts: joins the copies older configurations kept, one per account. */
export function mergeAccounts(config) {
  let next = { ...config, providers: config.providers || [], tasks: config.tasks || {} };
  const inFallback = new Set(accountFallbacks(next).map((a) => a.provider));
  for (const id of new Set(next.providers.filter((p) => p.accountLabel).map(openCodeId).filter(Boolean))) {
    const copies = next.providers.filter((p) => openCodeId(p) === id && p.definitionId === next.providers.find((x) => openCodeId(x) === id && x.accountLabel).definitionId);
    const labels = new Map(copies.map((p) => [p.instanceId, p.accountLabel])), { accountLabel, ...first } = copies[0];
    const providers = next.providers.filter((p) => !labels.has(p.instanceId) || p === copies[0]).map((p) => p === copies[0] ? { ...first, label: accountTitle(first.definitionId), accountAuto: false } : p);
    const tasks = mapTasks(next.tasks, (rows) => rows.map((e) => !labels.has(e.providerInstanceId) ? e : { ...e, providerInstanceId: first.instanceId, ...(labels.get(e.providerInstanceId) ? { account: labels.get(e.providerInstanceId) } : {}) }));
    next = { ...next, providers, tasks };
    // Copies stacked in one cascade were there for the fallback: that is what the automatic choice does.
    if (inFallback.has(id)) next = setAccountAuto(next, first.instanceId, true);
  }
  return next;
}
/** Providers a cascade may use with more than one account: [{ provider, label, accounts }]. `connected`: accounts by OpenCode provider. */
export function accountFallbacks(config, connected = {}) {
  const found = new Map();
  for (const cascade of Object.values(config?.tasks || {})) {
    const byProvider = new Map();
    for (const e of Array.isArray(cascade) ? cascade : []) {
      const own = providerOf(config, e), account = accountFor(config, e);
      const accounts = account ? [account] : own && !isSessionModel(e) && isAutoAccount(own) ? connected[openCodeId(own)] || [] : [];
      if (accounts.length) byProvider.set(own.definitionId, new Set([...(byProvider.get(own.definitionId) || []), ...accounts]));
    }
    for (const [id, accounts] of byProvider) if (accounts.size > 1) found.set(id, new Set([...(found.get(id) || []), ...accounts]));
  }
  return [...found].map(([id, accounts]) => ({ provider: definitionById(id).opencodeProviderId, label: definitionById(id).label, accounts: [...accounts] }));
}
/** The account a row may really use: going from one to another in a cascade needs the user's consent. */
export function allowedAccount(config, entry) {
  const account = accountFor(config, entry);
  return account && (config.policy?.accountFallback === true || !accountFallbacks(config).some((a) => a.provider === openCodeId(providerOf(config, entry)))) ? account : null;
}
/** Primary model of the cascade; null = the agent uses the OpenCode session model. */
export function resolveTaskModel(config, task) {
  for (const entry of cascadeFor(config, task)) { if (isSessionModel(entry)) return null; const ref = modelRefFor(config, entry); if (ref) return ref; }
  return null;
}

/** Single source for both the agent files and the agents the plugin registers at runtime. */
export function buildAgentDefinitions(config) {
  const active = AGENTS.filter(([, , task]) => task === COMPLETION_GROUP.id ? cascadeFor(config, task).length : groupOf(task).id === task || isCustomTask(config, task));
  const helpers = active.filter(([, mode, task]) => mode === "subagent" && task !== COMPLETION_GROUP.id);
  // Work of the group that has no agent of its own.
  const sharedBy = ([name, , task]) => name === "fallback-opencode" ? [] : AGENTS.filter(([, , t]) => t !== task && groupOf(t).id === task && !isCustomTask(config, t));
  const useOf = (agent) => [agent[3], ...sharedBy(agent).map((a) => a[3])].join(", ");
  return active.map((agent) => {
    const [name, mode, task, , prompt, perms] = agent, use = useOf(agent);
    const text = name === "orchestrator"
      ? ORCHESTRATOR_PROMPT(helpers.map((a) => `- ${a[0]}: ${useOf(a)}`).join("\n"))
      : [prompt, ...sharedBy(agent).map((a) => `Se il compito è ${a[3]}: ${a[4]}`)].join("\n");
    const rules = name === "orchestrator" ? orchestratorPermissions(helpers.map(([n]) => n)) : perms;
    const cascadeNote = cascadeFor(config, task).map((e, i) => `${i + 1}. ${e.providerInstanceId}/${e.modelId}`).join("\n");
    return {
      name, mode, task, ...(task === COMPLETION_GROUP.id ? { hidden: true } : {}), description: `${name} — ${use} — ${AGENT_MARKER} (${task})`,
      // fallback-opencode is the way out when configured models fail: never pin it to one of them.
      model: name === "fallback-opencode" ? null : resolveTaskModel(config, task),
      permissions: rules.map(([action, resource, effect]) => ({ action, resource, effect })),
      system: `${text}\n\nCascata configurata per ${task} (fallback gestito da MultiProvider Orchestrator, non dal prompt):\n${cascadeNote || "(nessuna: configura nella UI)"}`,
    };
  });
}

export function generateAgentPack(config) {
  const files = {};
  for (const a of buildAgentDefinitions(config)) {
    const modelLine = a.model ? `model: ${a.model.providerID}/${a.model.id}\n` : "";
    files[`.opencode/agents/${a.name}.md`] =
`---\ndescription: ${a.description}\nmode: ${a.mode}\n${a.hidden ? "hidden: true\n" : ""}${modelLine}permissions:\n${a.permissions.map(p => `  - action: ${p.action}\n    resource: "${p.resource}"\n    effect: ${p.effect}`).join("\n")}\n---\n\n${a.system}\n`;
  }
  files["opencode.jsonc"] = JSON.stringify({ $schema: "https://opencode.ai/config.json", experimental: { subagent_depth: 1 } }, null, 2) + "\n";
  return files;
}

// Claude accounts are extra models in OpenCode ("sonnet-01" is sonnet with account 01): the page shows them as accounts.
/** accounts: [{ name, models }], the main one with no models of its own. "" is the main account. */
export const claudeAccountOf = (accounts, modelId) => accounts.find((a) => a.models.includes(modelId))?.name || "";
export function claudeModels(accounts, models, account) {
  const own = accounts.find((a) => a.name === account && a.models.length)?.models;
  return models.filter((m) => own ? own.includes(m.id) : !claudeAccountOf(accounts, m.id));
}
/** The same model with another account; the first one of that account when it has no such model. */
export function claudeSwitch(accounts, models, modelId, account) {
  const from = claudeAccountOf(accounts, modelId), base = from ? modelId.slice(0, -from.length - 1) : modelId, wanted = account ? `${base}-${account}` : base, list = claudeModels(accounts, models, account);
  return (list.find((m) => m.id === wanted) || list[0])?.id || modelId;
}
