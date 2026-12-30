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
  gis: { inputTokens: 40000, outputTokens: 5000, quality: 0.75, cost: 0.25 },
};
const norm = s => String(s || "").toLowerCase().replace(/[._]/g, "-");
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
    let pricing = null, capabilities = {};
    if (["ollama", "lmstudio", "vllm"].includes(definition.id)) {
      pricing = { input: 0, output: 0, currency: "USD", unit: "1M tokens", source: "locale", note: "costo marginale locale" };
    } else if (definition.id === "github-copilot" && norm(model.id) === "auto") {
      pricing = { input: null, output: null, currency: "USD", unit: "1M tokens", source: "Github Copilot", note: "modello scelto da GitHub; consuma crediti del piano" };
    } else if (KNOWN_PRICES[model.id]) {
      pricing = { ...KNOWN_PRICES[model.id], currency: "USD", unit: "1M tokens" };
    } else {
      const cm = catalogModel(catalog, definition.id, model.id);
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
function qualityScore(model) {
  const id = norm(model.id); let q = 50;
  if (/(opus|wonder|astra|fable|sol)/.test(id)) q = 95;
  else if (/(sonnet|gpt-5|gpt-6|kimi-k3|glm-5|deepseek-v4|qwen3.*coder|codex)/.test(id)) q = 85;
  else if (/(spark|versatile|large|pro|32b|30b|27b)/.test(id)) q = 75;
  else if (/(haiku|flash|mini|ember|light|small|8b|7b|3b|1\.5b)/.test(id)) q = 45;
  if (model.capabilities?.reasoning) q += 5;
  if (model.capabilities?.toolCall) q += 3;
  if ((model.capabilities?.context || 0) >= 200000) q += 3;
  return Math.min(q, 100);
}
export function recommendModel(models, task = "implementation", preset = "bilanciato") {
  if (!models?.length) return null;
  const profile = TASK_PROFILES[task] || TASK_PROFILES.implementation;
  let qw = profile.quality, cw = profile.cost;
  if (preset === "risparmio" || preset === "locale") { qw -= 0.2; cw += 0.2; }
  if (preset === "qualita") { qw += 0.15; cw -= 0.15; }
  const scored = models.map(model => {
    const cost = estimateTaskCostUsd(model, task);
    const costScore = cost == null ? 35 : Math.max(0, 100 - Math.log10(cost * 1000 + 1) * 35);
    return { model, score: qualityScore(model) * qw + costScore * cw, cost };
  }).sort((a, b) => b.score - a.score);
  return scored[0].model;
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
  return `${model.id}${recommended ? " (*)" : ""} — ${formatPrice(model)}${costText}`;
}
