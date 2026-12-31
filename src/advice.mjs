// Once a day: is there a better or cheaper model than the first one of each group?
// It only warns. The configuration changes when the user saves it, never from here.
import { TASK_GROUPS, cascadeFor, isCustomTask, isSessionModel, modelRefFor, taskLabel } from "./core.mjs";
import { addQuality, claudeNames, estimateTaskCostUsd, rankModels } from "./pricing.mjs";

const DAY = 86400e3;
const name = (ref) => `${ref.providerID}/${ref.id}`;
const primaries = (config) => TASK_GROUPS.flatMap((g) => g.tasks).filter((t) => TASK_GROUPS.some((g) => g.id === t) || isCustomTask(config, t))
  .map((task) => ({ task, entry: cascadeFor(config, task)[0] })).filter((x) => x.entry);

/** OpenCode's own model list, in the shape the ranking uses. */
export function fromOpenCode(models, benchmarks) {
  const claude = claudeNames(models);
  return addQuality(models.map((m) => {
    const price = m.cost?.find((c) => !c.tier);
    return { id: m.id, ...(m.providerID === "claude-agent" && claude.has(m.id) ? { realId: claude.get(m.id).realId } : {}), providerID: m.providerID, usable: m.enabled !== false && m.status !== "deprecated" && m.capabilities?.tools !== false && !m.id.startsWith("~"),
      pricing: price ? { input: price.input, output: price.output } : null };
  }), benchmarks);
}

/** Only clear gains count: much better at no extra cost, or as good and at least 30% cheaper. */
export function findAdvice({ config, models, benchmarks }) {
  const all = fromOpenCode(models, benchmarks), weight = config.policy?.qualityWeight ?? 50;
  const mine = new Set((config.providers || []).map((p) => modelRefFor(config, { providerInstanceId: p.instanceId, modelId: "x" })?.providerID).filter(Boolean));
  const list = primaries(config), coder = modelRefFor(config, list.find((x) => x.task === "implementation")?.entry)?.providerID;
  return list.flatMap(({ task, entry }) => {
    const ref = isSessionModel(entry) ? null : modelRefFor(config, entry);
    const current = ref && all.find((m) => m.providerID === ref.providerID && m.id === ref.id);
    // Without a score and a price (e.g. Copilot auto) there is nothing to compare.
    if (!current?.quality || current.quality.basis === "none" || estimateTaskCostUsd(current, task) == null) return [];
    const [now] = rankModels([current], task, weight);
    const better = rankModels(all.filter((m) => m !== current && m.usable && mine.has(m.providerID) && m.quality.basis !== "none"
      && !(task === "review" && config.policy?.reviewerDifferentFromCoder && m.providerID === coder)), task, weight)
      .find((c) => c.cost != null && ((c.quality >= now.quality + 10 && c.cost <= now.cost) || (c.quality >= now.quality - 3 && c.cost <= now.cost * 0.7 && now.cost > 0)));
    if (!better) return [];
    return [{ task, from: name(ref), to: name({ providerID: better.model.providerID, id: better.model.id }), quality: [now.quality, better.quality], costUsd: [now.cost, better.cost] }];
  });
}

export function formatAdvice(items) {
  const line = (i) => {
    const saving = i.costUsd[0] > 0 ? Math.round((1 - i.costUsd[1] / i.costUsd[0]) * 100) : 0;
    return `${taskLabel(i.task)}: ${i.to} invece di ${i.from} (qualità ${i.quality[0]} → ${i.quality[1]}, ${saving === 100 ? "gratuito" : saving > 0 ? `costo stimato -${saving}%` : "stesso costo"})`;
  };
  return [...items.slice(0, 3).map(line), ...(items.length > 3 ? [`e altri ${items.length - 3}`] : []), "Nulla è cambiato: per valutarli apri mpo config --web"].join("\n");
}

/** file: the configuration in use; each one has its own daily check. */
export function createAdvisor({ storage, file, config, listModels, loadScores, onAdvice = () => {}, now = Date.now }) {
  const key = `advice/${file}`, chains = JSON.stringify(primaries(config).map((x) => [x.task, x.entry.providerInstanceId, x.entry.modelId]));
  let running = null;
  const read = async () => { const s = await storage.get(key); return s?.chains === chains ? s : { chains, checkedAt: 0, items: [], seen: "" }; };
  async function check() {
    const state = await read();
    if (now() - state.checkedAt < DAY) return;
    const benchmarks = await loadScores();
    // Old or missing scores: say nothing and try again later.
    if (!benchmarks || now() - benchmarks.readAt > 2 * DAY) return;
    const items = findAdvice({ config, models: await listModels(), benchmarks });
    await storage.set(key, { ...state, checkedAt: now(), items });
    if ((await pending()).items.length) await onAdvice();
  }
  /** The same advice is shown once. */
  async function pending() {
    const state = await read(), id = state.items.map((i) => `${i.task}:${i.to}`).join(" ");
    return id && id !== state.seen ? { id, items: state.items } : { id: "", items: [] };
  }
  return {
    pending,
    check: () => running ??= check().finally(() => { running = null; }),
    async seen(id) { const state = await read(); if (id) await storage.set(key, { ...state, seen: id }); },
  };
}
