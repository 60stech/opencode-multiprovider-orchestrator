// Model pricing + task recommendation.
// Prices are USD per 1M tokens. Unknown stays unknown (n/d), never invented.
export const MODELS_DEV_URL = "https://models.dev/api.json";
const DAY = 24 * 60 * 60 * 1000;
let catalogCache = null;

export const KNOWN_PRICES = {
  "muse-wonder-1.0": { input: 4, output: 20, cacheRead: 0.2, source: "Meta Model API", sourceUrl: "https://dev.meta.ai/docs/pricing-rate-limits" },
  "muse-spark-1.3": { input: 1.25, output: 4.25, cacheRead: 0.15, source: "Meta Model API", sourceUrl: "https://dev.meta.ai/docs/pricing-rate-limits" },
  "muse-spark-1.2": { input: 1.25, output: 4.25, cacheRead: 0.15, source: "Meta Model API", sourceUrl: "https://dev.meta.ai/docs/pricing-rate-limits" },
  "muse-spark-1.1": { input: 1.25, output: 4.25, cacheRead: 0.15, source: "Meta Model API", sourceUrl: "https://dev.meta.ai/docs/pricing-rate-limits" },
  "muse-ember-1.1": { input: 0.07, output: 0.35, cacheRead: 0.002, source: "Meta Model API", sourceUrl: "https://dev.meta.ai/docs/pricing-rate-limits" },
};
const PROVIDER_ALIASES = {
  "github-copilot": ["github-copilot"], "muse-api": ["meta", "meta-ai"], chatgpt: ["openai"],
  "claude-agent": ["anthropic"], "ollama-cloud": ["ollama-cloud", "ollama"], "opencode-go": ["opencode-go", "opencode"],
  openrouter: ["openrouter"], anthropic: ["anthropic"], "openai-api": ["openai"], gemini: ["google"],
};
export const TASK_PROFILES = {
  orchestration: { inputTokens: 30000, outputTokens: 3000, quality: 0.75, cost: 0.25 },
  planning: { inputTokens: 40000, outputTokens: 4000, quality: 0.85, cost: 0.15 },
  implementation: { inputTokens: 60000, outputTokens: 8000, quality: 0.7, cost: 0.3 },
  debugging: { inputTokens: 50000, outputTokens: 5000, quality: 0.85, cost: 0.15 },
  review: { inputTokens: 50000, outputTokens: 3000, quality: 0.85, cost: 0.15 },
  research: { inputTokens: 40000, outputTokens: 5000, quality: 0.65, cost: 0.35 },
  testing: { inputTokens: 30000, outputTokens: 4000, quality: 0.55, cost: 0.45 },
  documentation: { inputTokens: 20000, outputTokens: 5000, quality: 0.45, cost: 0.55 },
};
const norm = s => String(s || "").toLowerCase().replace(/[._]/g, "-");
/** Same model under another name: vendor prefix, free, dated or "latest" variants. */
export const modelFamily = id => String(id || "").toLowerCase().replace(/^.*\//, "").replace(/:.*$/, "").replace(/-(free|latest|preview)$/, "").replace(/-\d{4,8}$/, "").replace(/[._]/g, "-");

// Published quality scores: Artificial Analysis indexes, which OpenRouter lists without a key.
export const BENCHMARKS_URL = "https://openrouter.ai/api/v1/models";
export const BENCHMARK_SOURCE = "Artificial Analysis, via OpenRouter";
const CODE_TASKS = new Set(["implementation", "debugging", "testing", "review"]);
let benchmarkCache = null;
const mean = values => { const n = values.filter(Number.isFinite); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; };
const elo = m => mean((m.benchmarks?.design_arena || []).filter(x => x.arena === "models").map(x => x.elo));
/** Line through the models both sources score; null when they are too few or do not agree. */
function fitElo(pairs) {
  if (pairs.length < 15) return null;
  const mx = mean(pairs.map(p => p[0])), my = mean(pairs.map(p => p[1]));
  let xy = 0, xx = 0, yy = 0;
  for (const [x, y] of pairs) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; }
  return xx && yy && xy / Math.sqrt(xx * yy) >= 0.7 ? x => my + xy / xx * (x - mx) : null;
}
/** Scores 0-100, where 100 is the best model published today. */
export function parseBenchmarks(json, readAt = Date.now()) {
  const list = json?.data || [], raw = new Map(), byId = new Map(list.map(m => [m.id, m]));
  const indexes = m => { const a = m?.benchmarks?.artificial_analysis; return Number.isFinite(a?.intelligence_index) ? a : null; };
  // One pair per model: free, batch and similar variants repeat the same scores.
  const fromElo = fitElo([...new Map(list.filter(m => indexes(m) && elo(m)).map(m => [modelFamily(m.id), [elo(m), indexes(m).intelligence_index]])).values()]);
  const scoreOf = m => {
    const a = indexes(m);
    if (a) return { general: a.intelligence_index, code: mean([a.intelligence_index, a.engineering_index, a.coding_agent_index]), basis: "published" };
    const e = m && fromElo ? elo(m) : null, value = e == null ? null : Math.max(0, fromElo(e));
    return value == null ? null : { general: value, code: value, basis: "estimated" };
  };
  for (const m of list) {
    const value = scoreOf(m) || scoreOf(byId.get(m.alias_target?.slug));
    if (!value) continue;
    raw.set(norm(m.id), value);
    // For the bare name a published score wins, then the undated release.
    const family = modelFamily(m.id), old = raw.get(family), undated = norm(m.id).replace(/:.*$/, "").endsWith("/" + family);
    if (!old || (old.basis === value.basis ? undated : value.basis === "published")) raw.set(family, value);
  }
  if (!raw.size) return null;
  const top = k => Math.max(...[...raw.values()].map(v => v[k])), general = top("general"), code = top("code");
  const scores = new Map([...raw].map(([id, v]) => [id, { general: Math.round(v.general / general * 100), code: Math.round(v.code / code * 100), basis: v.basis }]));
  const quarter = k => [...scores.values()].map(v => v[k]).sort((a, b) => a - b)[Math.floor(scores.size / 4)];
  return { scores, unknown: { general: quarter("general"), code: quarter("code"), basis: "none" }, readAt };
}
/** Read again every 24 hours. `store` ({ read, write }) keeps the last answer for when OpenRouter is unreachable. */
export async function loadBenchmarks({ fetchImpl = fetch, now = Date.now(), store = null } = {}) {
  if (!benchmarkCache && store) { try { const saved = store.read(); if (saved?.scores) benchmarkCache = { ...saved, scores: new Map(saved.scores) }; } catch {} }
  if (benchmarkCache && now - benchmarkCache.readAt < DAY) return benchmarkCache;
  try {
    const r = await fetchImpl(BENCHMARKS_URL, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`OpenRouter HTTP ${r.status}`);
    const data = parseBenchmarks(await r.json(), now);
    if (data) { benchmarkCache = data; try { store?.write({ ...data, scores: [...data.scores] }); } catch {} }
  } catch {}
  return benchmarkCache;
}
/** Models without a published score get a low one (first quarter), never an invented rank. */
/**
 * Claude Agent calls its newest models just "opus" or "sonnet": the version is only in the name ("Claude Opus 5.6").
 * models: OpenCode's list. Returns id → { label, realId }, where realId is the name price lists and scores use.
 */
export function claudeNames(models) {
  const mine = models.filter((m) => m.providerID === "claude-agent"), names = new Map(mine.map((m) => [m.id, m.name]));
  return new Map(mine.flatMap((m) => {
    // A second account's model is named by the user's configuration: the version comes from the model it points to.
    const label = names.get(m.modelID) || m.name;
    return /^Claude \w+ \d/.test(label || "") ? [[m.id, { label, realId: label.toLowerCase().replace(/[ .]+/g, "-") }]] : [];
  }));
}
export function addQuality(models, benchmarks) {
  if (!benchmarks) return models;
  return models.map(m => { const id = m.realId || m.id, found = benchmarks.scores.get(norm(id)) || benchmarks.scores.get(modelFamily(id)); return { ...m, quality: { ...(found || benchmarks.unknown) } }; });
}
function catalogModel(catalog, definitionId, modelId) {
  if (!catalog) return null;
  const wanted = norm(modelId).replace(/:cloud$/, "");
  for (const pid of PROVIDER_ALIASES[definitionId] || [definitionId]) {
    const models = catalog[pid]?.models || {};
    for (const [id, m] of Object.entries(models)) if (norm(id) === wanted) return m;
  }
  // Cross-provider exact match only; no fuzzy price invention.
  for (const provider of Object.values(catalog)) {
    for (const [id, m] of Object.entries(provider?.models || {})) if (norm(id) === wanted) return m;
  }
  return null;
}
export async function loadPricingCatalog({ fetchImpl = fetch, force = false, now = Date.now() } = {}) {
  if (!force && catalogCache && now - catalogCache.fetchedAt < DAY) return catalogCache.data;
  try {
    const r = await fetchImpl(MODELS_DEV_URL, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`models.dev HTTP ${r.status}`);
    const data = await r.json();
    catalogCache = { fetchedAt: now, data };
    return data;
  } catch { return catalogCache?.data || null; }
}
export function enrichModels(definition, models, catalog = null, checkedAt = new Date().toISOString()) {
  return models.map(model => {
    const priced = model.realId || model.id; let pricing = null, capabilities = {};
    if (["ollama", "lmstudio", "vllm"].includes(definition.id)) {
      pricing = { input: 0, output: 0, currency: "USD", unit: "1M tokens", source: "locale", note: "costo marginale locale" };
    } else if (definition.id === "github-copilot" && norm(model.id) === "auto") {
      pricing = { input: null, output: null, currency: "USD", unit: "1M tokens", source: "Github Copilot", note: "modello scelto da GitHub; consuma crediti del piano" };
    } else if (KNOWN_PRICES[priced]) {
      pricing = { ...KNOWN_PRICES[priced], currency: "USD", unit: "1M tokens" };
    } else {
      const cm = catalogModel(catalog, definition.id, priced);
      if (cm?.cost && Number.isFinite(cm.cost.input) && Number.isFinite(cm.cost.output)) {
        pricing = { input: cm.cost.input, output: cm.cost.output, cacheRead: cm.cost.cache_read ?? null,
          currency: "USD", unit: "1M tokens", source: "Models.dev", sourceUrl: MODELS_DEV_URL };
        capabilities = { context: cm.limit?.context || null, reasoning: !!cm.reasoning, toolCall: !!cm.tool_call };
      }
    }
    if (!pricing) pricing = { input: null, output: null, currency: "USD", unit: "1M tokens", source: "n/d", note: "prezzo non verificato" };
    return { ...model, pricing: { ...pricing, checkedAt }, capabilities: { ...(model.capabilities || {}), ...capabilities } };
  });
}
export function estimateTaskCostUsd(model, task = "implementation") {
  const p = model?.pricing; if (!p || p.input == null || p.output == null) return null;
  const t = TASK_PROFILES[task] || TASK_PROFILES.implementation;
  return (t.inputTokens * p.input + t.outputTokens * p.output) / 1_000_000;
}
function qualityScore(model, task) {
  if (model.quality) return model.quality[CODE_TASKS.has(task) ? "code" : "general"];
  // Scores not reachable: rough guess from the name.
  const id = norm(model.id); let q = 50;
  if (/(opus|wonder|astra|fable|(^|[-/])sol(-|:|$))/.test(id)) q = 95;
  else if (/(sonnet|gpt-5|gpt-6|kimi-k3|glm-5|deepseek-v4|qwen3.*coder|codex)/.test(id)) q = 85;
  else if (/(spark|versatile|large|pro|32b|30b|27b)/.test(id)) q = 75;
  else if (/(haiku|flash|mini|ember|light|small|8b|7b|3b|1\.5b)/.test(id)) q = 45;
  // The small member of a strong family is not the strong one.
  if (q > 65 && /(^|[-/])(flash|mini|nano|lite|small|light|haiku)(-|:|$)/.test(id)) q = 65;
  if (model.capabilities?.reasoning) q += 5;
  if (model.capabilities?.toolCall) q += 3;
  if ((model.capabilities?.context || 0) >= 200000) q += 3;
  return Math.min(q, 100);
}
const PRESET_WEIGHT = { risparmio: 25, locale: 25, bilanciato: 50, qualita: 75 };
/** weight 0-100: 0 looks at price only, 100 at quality only, 50 is the balance suited to the task. */
export function qualityShare(task, weight) {
  // Half and half in the middle; plans and reviews lean a little towards quality, documentation towards price.
  const base = 0.5 + ((TASK_PROFILES[task] || TASK_PROFILES.implementation).quality - 0.7) * 0.3;
  return weight <= 50 ? base * weight / 50 : base + (1 - base) * (weight - 50) / 50;
}
/** Best first: [{ model, score, quality }]. `weight`: 0-100 or a preset name. */
export function rankModels(models, task = "implementation", weight = 50) {
  const share = qualityShare(task, PRESET_WEIGHT[weight] ?? (Number.isFinite(weight) ? weight : 50));
  return (models || []).map(model => {
    const cost = estimateTaskCostUsd(model, task), quality = qualityScore(model, task);
    const costScore = cost == null ? 35 : Math.max(0, 100 - Math.log10(cost * 1000 + 1) * 35);
    // The last term only settles ties, e.g. between free models when price alone counts.
    return { model, quality, cost, costScore, score: quality * share + costScore * (1 - share) + (quality + costScore) * 1e-4 };
  }).sort((a, b) => b.score - a.score);
}
export function recommendModel(models, task, weight) { return rankModels(models, task, weight)[0]?.model ?? null; }
export function formatQuality(model, task = "implementation") {
  if (!model?.quality) return "";
  const { basis } = model.quality;
  return basis === "none" ? " · qualità n/d" : ` · qualità ${basis === "estimated" ? "~" : ""}${qualityScore(model, task)}/100`;
}
export function formatPrice(model) {
  const p = model?.pricing;
  if (!p || p.input == null || p.output == null) return p?.note ? `prezzo n/d (${p.note})` : "prezzo n/d";
  const f = n => Number(n).toLocaleString("it-IT", { maximumFractionDigits: 3 });
  return `${f(p.input)}/${f(p.output)} $ per 1M token in/out`;
}
export function formatModelLabel(model, { recommended = false, task = "implementation" } = {}) {
  const cost = estimateTaskCostUsd(model, task);
  const costText = cost == null ? "" : ` · task stimato ${cost.toLocaleString("it-IT", { style: "currency", currency: "USD", maximumFractionDigits: 3 })}`;
  return `${model.label ? `${model.label} (${model.id})` : model.id}${recommended ? " (*)" : ""} — ${formatPrice(model)}${costText}${formatQuality(model, task)}`;
}
/** For the badge of the chosen model: text, and a colour from red (0) through green to blue (100), dark enough for white text. */
export function qualityBadge(model, task) {
  const { basis } = model?.quality || {};
  if (!basis || basis === "none") return { text: "n/d", color: "#52525b", title: "Qualità non disponibile" };
  const q = Math.min(100, Math.max(0, Math.round(qualityScore(model, task)))), text = `${basis === "estimated" ? "~" : ""}${q}`;
  return { text, color: `hsl(${Math.round(q * 2.2)} 80% ${q > 20 && q < 85 ? 27 : 42}%)`, title: `Qualità ${text} su 100${basis === "estimated" ? " (stima)" : ""}` };
}
