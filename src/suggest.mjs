// Suggested cascades: the best models of the configured providers, at least one from each.
import { modelFamily, rankModels } from "./pricing.mjs";

// While typing only speed makes a model usable, and nobody publishes it: these were measured through MPO
// (typical answer within about a second), in order of correct completions.
const COMPLETION_MODELS = [/claude-haiku-5[.-]5(?!\d)/, /mistral-5-flash/, /gpt-6-luna(?!-pro)/];
export function suggestCompletion({ providers, count }) {
  const found = COMPLETION_MODELS.flatMap((known) => providers.flatMap((p) => {
    const model = p.models.filter((m) => known.test(m.id) && !m.id.startsWith("~")).sort((a, b) => a.id.length - b.id.length)[0];
    return model ? [{ providerInstanceId: p.instanceId, modelId: model.id, maxAttempts: 1, cooldownSec: 300 }] : [];
  }));
  return { entries: found.slice(0, count), leftOut: [] };
}

/**
 * providers: [{ instanceId, priority?, models }]. Order: the best model of each provider first,
 * so a provider that is down costs one step only, then the best of the others up to `count`.
 * rank: another way to order the models of a provider, with the same result as rankModels.
 * avoidFirst: provider that must not lead (reviewer different from coder).
 */
export function suggestCascade({ providers, task, count, weight = 50, avoidFirst = null, rank = rankModels }) {
  const pools = providers.map((p) => {
    const seen = new Set();
    // Agents work through tools: a model known not to support them cannot be used.
    // "~name-latest" is an alias of a model already in the list.
    const ranked = rank(p.models.filter((m) => m.id !== "current-session" && !m.id.startsWith("~") && m.capabilities?.toolCall !== false), task, weight)
      .map((r) => { const { model, score } = r, key = modelFamily(model.id), variant = seen.has(key); seen.add(key); return { provider: p, model, score, variant, ranked: r }; });
    return ranked;
  }).filter((r) => r.length);
  const firsts = pools.map((r) => r[0]).sort((a, b) => !!b.provider.priority - !!a.provider.priority || b.score - a.score);
  const lead = firsts.findIndex((x) => x.provider.instanceId !== avoidFirst);
  if (avoidFirst && lead > 0) firsts.unshift(...firsts.splice(lead, 1));
  const others = pools.flatMap((r) => r.slice(1)).sort((a, b) => a.variant - b.variant || b.score - a.score);
  const chosen = [...firsts, ...others].slice(0, count);
  return {
    chosen,
    entries: chosen.map((x) => ({ providerInstanceId: x.provider.instanceId, modelId: x.model.id, maxAttempts: 1, cooldownSec: 300 })),
    leftOut: firsts.slice(count).map((x) => x.provider.instanceId),
  };
}

/** tasks: cascades to fill. Development is decided before review, which must lead with another provider. */
export function suggestTasks({ providers, tasks, count, weight = 50, reviewerDifferentFromCoder = true, coderProvider = null }) {
  const result = {}, leftOut = new Set();
  for (const task of [...tasks].sort((a, b) => (a === "review") - (b === "review"))) {
    const coder = result.implementation?.[0]?.providerInstanceId ?? coderProvider;
    const s = task === "autocomplete" ? suggestCompletion({ providers, count }) : suggestCascade({ providers, task, count, weight, avoidFirst: task === "review" && reviewerDifferentFromCoder ? coder : null });
    if (s.entries.length) result[task] = s.entries;
    s.leftOut.forEach((id) => leftOut.add(id));
  }
  return { tasks: result, leftOut: [...leftOut] };
}
