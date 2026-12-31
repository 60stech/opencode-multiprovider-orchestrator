// `mpo models`: for each group the suggested cascade, with the score of every model and what it is made of.
// Published quality and list prices, as in the page, plus how the models really behaved here. It never changes the configuration.
import { AGENT_TASK, TASK_GROUPS, cascadeFor, isSessionModel, modelRefFor } from "./core.mjs";
import { fromOpenCode } from "./advice.mjs";
import { qualityShare, rankModels } from "./pricing.mjs";
import { suggestCascade } from "./suggest.mjs";

/** Share of the score that comes from the user's own data; quality and price share the rest, as chosen in the page. */
export const RELIABILITY = 0.2, SPEED = 0.1;
// Few answers say little: these count as as many average ones, so the data weighs more as it grows.
const PRIOR = 10, PRIOR_FAILURES = 0.5, FEW = 20;
const name = (ref) => `${ref.providerID}/${ref.id}`;
const clamp = (n) => Math.max(0, Math.min(100, n));
const median = (list) => list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : null;
// Stopped by the user or by a client, or an option MPO now removes by itself: not the model's fault.
const notItsFault = (e) => e.type === "aborted" || /interrupted|aborted|unsupported parameter/i.test(e.message || "");

/** messages: OpenCode's replies; fallbacks: the changes of model MPO made. Copilot's `auto` adds up the models GitHub picked. */
export function behaviour(messages, fallbacks = []) {
  const models = new Map();
  const of = (ref) => { if (!models.has(ref)) models.set(ref, { replies: 0, failures: 0, seconds: [], picked: new Map() }); return models.get(ref); };
  const both = (ref, change) => { change(of(ref)); if (ref.startsWith("github-copilot/") && ref !== "github-copilot/auto") change(of("github-copilot/auto")); };
  for (const m of messages) {
    if (m.type !== "assistant" || !m.model || !(m.agent in AGENT_TASK) || m.error && notItsFault(m.error)) continue;
    if (!m.error && !m.time?.completed) continue;
    both(name(m.model), (s) => {
      if (m.error) { s.failures += 1; return; }
      s.replies += 1; s.seconds.push((m.time.completed - m.time.created) / 1000);
      s.picked.set(m.model.id, (s.picked.get(m.model.id) || 0) + 1);
    });
  }
  for (const f of fallbacks) {
    // "in pausa": the model was skipped, not tried.
    if (!f.from || /^in pausa/.test(f.reason || "")) continue;
    of(f.from.replace(/ \(.*\)$/, "")).failures += 1;
  }
  return new Map([...models].map(([ref, s]) => [ref, { replies: s.replies, failures: s.failures, seconds: median(s.seconds), picked: s.picked }]));
}

/** A provider that picks the model by itself, such as Copilot's `auto`, has no price and no quality of its own. */
const isRouter = (model) => model.id === "auto";

function parts({ model, quality, costScore }, seen, share) {
  const tried = (seen?.replies || 0) + (seen?.failures || 0), replies = seen?.replies || 0;
  const failureRate = ((seen?.failures || 0) + PRIOR_FAILURES) / (tried + PRIOR);
  const speed = seen?.seconds == null ? 50 : clamp(110 - seen.seconds * 10);
  const p = { quality, price: costScore, reliability: clamp(100 - failureRate * 300), speed: (speed * replies + 50 * PRIOR) / (replies + PRIOR) };
  if (isRouter(model)) {
    const use = share.reliability + share.speed, results = p.reliability * share.reliability + p.speed * share.speed;
    if (model.quality?.basis === "estimated") return { ...p, score: (quality * share.quality + results) / (share.quality + use) };
    return { ...p, score: (results / use * tried + 50 * PRIOR) / (tried + PRIOR) };
  }
  return { ...p, score: p.quality * share.quality + p.price * share.price + p.reliability * share.reliability + p.speed * share.speed };
}

/** Quality of `auto`: the average of the models the provider picked, weighted by the answers each one gave. */
function routerQuality(models, seen, benchmarks) {
  return models.map((m) => {
    if (!isRouter(m)) return m;
    const picked = [...(seen.get(name(m))?.picked || [])].filter(([id]) => id !== m.id);
    const known = fromOpenCode(picked.map(([id]) => ({ id, providerID: m.providerID })), benchmarks).map((x, i) => ({ quality: x.quality, n: picked[i][1] })).filter((x) => x.quality && x.quality.basis !== "none");
    const n = known.reduce((sum, x) => sum + x.n, 0), mean = (key) => known.reduce((sum, x) => sum + x.quality[key] * x.n, 0) / n;
    return { ...m, quality: n ? { code: mean("code"), general: mean("general"), basis: "estimated" } : { ...(m.quality || { code: 0, general: 0 }), basis: "none" } };
  });
}

export function modelReport({ config, models, benchmarks, messages, fallbacks = [], days = 30 }) {
  const seen = behaviour(messages, fallbacks), weight = config.policy?.qualityWeight ?? 50, count = config.policy?.modelsPerTask ?? 4;
  const all = routerQuality(fromOpenCode(models, benchmarks), seen, benchmarks).filter((m) => m.usable);
  // Two rows of the same provider, one per account, offer the same models.
  const providers = [], byProvider = new Map();
  for (const p of config.providers || []) {
    const id = modelRefFor(config, { providerInstanceId: p.instanceId, modelId: "x" })?.providerID;
    if (!id || byProvider.has(id)) continue;
    const own = all.filter((m) => m.providerID === id);
    byProvider.set(id, p.instanceId);
    if (own.length) providers.push({ instanceId: p.instanceId, priority: p.priority, models: own });
  }
  let coder = null;
  const groups = [...TASK_GROUPS].sort((a, b) => (a.id === "review") - (b.id === "review")).map((g) => {
    const quality = qualityShare(g.id, weight), rest = 1 - RELIABILITY - SPEED;
    const share = { quality: quality * rest, price: (1 - quality) * rest, reliability: RELIABILITY, speed: SPEED };
    const rank = (list) => rankModels(list, g.id, weight).map((r) => ({ ...r, ...parts(r, seen.get(name(r.model)), share) })).sort((a, b) => b.score - a.score);
    const avoidFirst = g.id === "review" && config.policy?.reviewerDifferentFromCoder !== false ? coder : null;
    const { chosen } = suggestCascade({ providers, task: g.id, count, weight, avoidFirst, rank });
    if (g.id === "implementation") coder = chosen[0]?.provider.instanceId ?? null;
    const now = cascadeFor(config, g.id).filter((e) => !isSessionModel(e)).map((e) => modelRefFor(config, e)).filter(Boolean).map(name);
    const row = (r) => { const ref = name(r.model), s = seen.get(ref); return { ref, score: Math.round(r.score), quality: Math.round(r.quality), basis: r.model.quality?.basis ?? "name", costUsd: isRouter(r.model) ? null : r.cost, router: isRouter(r.model), picked: [...(s?.picked || [])].sort((a, b) => b[1] - a[1]).map(([id]) => id), replies: s?.replies || 0, failures: s?.failures || 0, seconds: s?.seconds ?? null, now: now.indexOf(ref) + 1 }; };
    const suggested = chosen.map((c) => row(c.ranked)), names = new Set(suggested.map((s) => s.ref));
    const others = [...new Set(now)].filter((ref) => !names.has(ref)).map((ref) => { const m = all.find((x) => name(x) === ref); return m ? row(rank([m])[0]) : { ref, missing: true, now: now.indexOf(ref) + 1 }; });
    return { id: g.id, label: g.label, share, suggested, others, same: !others.length && suggested.every((s, i) => s.now === i + 1) };
  });
  return { days, groups: TASK_GROUPS.map((g) => groups.find((x) => x.id === g.id)), scores: !!benchmarks };
}

const decimal = (n, digits) => n.toFixed(digits).replace(".", ",");
export const percent = (n) => `${Math.round(n * 100)}%`;
export const formatWeights = (s) => `qualità ${percent(s.quality)} · prezzo ${percent(s.price)} · affidabilità ${percent(s.reliability)} · velocità ${percent(s.speed)}`;
export const formatPrice = (r) => r.costUsd == null ? "n/d" : r.costUsd === 0 ? "gratis" : `${decimal(r.costUsd, 3)} $`;
export const formatScore = (r) => r.basis === "none" ? "n/d" : `${r.basis === "published" ? "" : "~"}${r.quality}`;
export const formatFailures = (r) => r.replies + r.failures ? `${r.failures} su ${r.replies + r.failures}` : "mai usato";
export const formatSeconds = (r) => r.seconds == null ? "–" : `${decimal(r.seconds, 1)} s`;
export const formatNow = (r) => r.now ? `${r.now}°` : "–";
/** What GitHub or another router really used behind `auto`. */
export const pickedNote = (report) => { const r = report.groups.flatMap((g) => [...g.suggested, ...g.others]).find((x) => x.router); return r ? `${r.ref}: il modello lo sceglie il provider. Il punteggio usa successi e tempi medi${r.basis === "estimated" ? ", più la qualità media stimata dei modelli usati finora" : "; la qualità non è stimabile"}${r.picked.length ? ` (${r.picked.slice(0, 4).join(", ")})` : ""}, senza prezzo.` : ""; };
export const NOTE = `Punteggi da 0 a 100. Affidabilità e velocità contano poco finché un modello ha meno di ${FEW} risposte. Non dicono se le risposte erano giuste.`;

export function formatModelReport(report) {
  const cells = (r) => [r.score, formatScore(r), formatPrice(r), formatFailures(r), formatSeconds(r), formatNow(r)];
  const head = "| | Modello | Punteggio | Qualità | Prezzo per lavoro | Errori | Tempo | Ora |\n|---:|---|---:|---:|---:|---:|---:|---:|";
  return [`**Fallback suggeriti per gruppo** (dati d'uso: ultimi ${report.days} giorni)`,
    ...report.groups.map((g) => [`**${g.label}** · ${formatWeights(g.share)}${g.same ? " · ✓ già configurato così" : ""}`, "",
      head, ...g.suggested.map((r, i) => `| ${i + 1} | ${r.ref} | ${cells(r).join(" | ")} |`),
      ...g.others.map((r) => r.missing ? `| – | ${r.ref} (non più disponibile) | – | – | – | – | – | ${formatNow(r)} |` : `| – | ${r.ref} (non suggerito) | ${cells(r).join(" | ")} |`)].join("\n")),
    ...(pickedNote(report) ? [pickedNote(report)] : []),
    ...(report.scores ? [] : ["Punteggi pubblici non raggiungibili ora: qualità stimata dal nome dei modelli."]),
    `${NOTE} Il primo di ogni provider viene prima degli altri, così un provider fermo costa un solo passaggio. In fondo resta il modello scelto in OpenCode. Nulla è cambiato: per applicarli usa \`mpo config --web\`.`].join("\n\n");
}
