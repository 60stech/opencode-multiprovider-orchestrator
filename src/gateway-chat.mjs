// `mpo stats|costs|usage` written in the chat of any client: MPO answers by itself, no model is called.
import { writtenTexts } from "./gateway-route.mjs";
import { formatStats, readStats, sumStats } from "./gateway-stats.mjs";
import { allSessionIDs, formatPercent, formatTokens, readMessages, tokensByTask } from "./token-stats.mjs";
import { GROUPS, limitRows, tokenRows } from "./usage-report.mjs";
import { formatTips, tips } from "./gateway-tips.mjs";
import { checkForUpdate, versionLines } from "./update-check.mjs";
import { formatModelReport, modelReport } from "./model-report.mjs";

const NAMES = { stats: "stats", statistiche: "stats", costs: "costs", cost: "costs", costi: "costs", usage: "usage", uso: "usage", crediti: "usage", models: "models", modelli: "models", tips: "tips", consigli: "tips", version: "version", versione: "version", help: "help", aiuto: "help" };
const COMMAND = new RegExp(`^/?mpo (${Object.keys(NAMES).join("|")})(?: (\\d{1,2}))?[.!?]?$`, "i");
export const HELP = "Comandi MPO, senza chiamare modelli:\n\n- `mpo stats`: token inviati dai client, composizione e strumenti mai usati\n- `mpo costs`: costi per gruppo e per modello\n- `mpo usage`: limiti di ogni account e token usati per gruppo, con le percentuali\n- `mpo models`: fallback suggeriti per gruppo, con i punteggi\n- `mpo tips`: token e strumenti sprecati in questa chat, e come ridurli\n- `mpo version`: versione di MPO e aggiornamenti\n\n`stats`, `costs`, `usage` e `models` coprono 30 giorni; per cambiarli aggiungi il numero, per esempio `mpo costs 7`.";

const QUOTES = /["'`*“”‘’«»]/g;
/** What the user just sent. Clients may add their own messages after it, as context or instructions. */
function lastTexts(messages, textOf) {
  const texts = [];
  for (const m of [...messages].reverse()) {
    if (m.role === "user") texts.push(...writtenTexts(textOf(m.content)));
    else if (m.role !== "system" && m.role !== "developer") break;
  }
  return texts;
}
/** The command in the user's last message, or null: only when it is the whole message, quoted or not. */
export function chatCommand(messages, textOf) {
  for (const text of lastTexts(messages, textOf)) {
    const m = COMMAND.exec(text.replace(QUOTES, "").trim());
    if (m) return { name: NAMES[m[1].toLowerCase()], days: Math.min(90, Math.max(1, Number(m[2] || 30))) };
  }
  return null;
}
/** For the log, when a command is written but not recognised: how the message is made, never its text. */
export function missedCommand(messages, textOf) {
  const tail = messages.slice(messages.findLastIndex((m) => m.role === "assistant" || m.role === "tool") + 1), known = /\bmpo (?:stats|costs?|usage|models|tips|costi|crediti|modelli|consigli|versione?)\b/i;
  if (!lastTexts(messages, textOf).some((t) => known.test(t)) && !tail.some((m) => m.role === "user" && textOf(m.content).length < 400 && known.test(textOf(m.content)))) return null;
  const shape = tail.map((m) => { const t = textOf(m.content); return `${m.role} ${t.length} caratteri${[...new Set([...t.matchAll(/<([A-Za-z][\w-]*)\b/g)].map((x) => x[1]))].slice(0, 12).map((n) => ` <${n}>`).join("")}`; });
  return `comando MPO non riconosciuto, struttura del messaggio: ${shape.join(" | ")}`;
}

export const usd = (n) => n > 0 && n < 0.0001 ? "< 0,0001 $" : `${n.toFixed(n < 1 ? 4 : 2).replace(".", ",")} $`;
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map((_, i) => i ? "---:" : "---").join("|")}|`, ...rows.map((r) => `| ${r.map((c) => String(c).replaceAll("|", "\\|")).join(" | ")} |`)].join("\n");

export function costReport(messages, apiIDs, days, completion = null) {
  const own = tokensByTask(messages), models = new Map();
  if (!own.rows.length) return `Nessuna risposta registrata da OpenCode negli ultimi ${days} giorni.`;
  let api = 0;
  for (const m of messages) {
    if (m.type !== "assistant" || !m.tokens) continue;
    const name = m.model ? `${m.model.providerID}/${m.model.id}` : "n/d", r = models.get(name) || { name, replies: 0, tokens: 0, cost: 0 }, t = m.tokens;
    r.replies += 1; r.cost += m.cost || 0; r.tokens += (t.input || 0) + (t.output || 0) + (t.reasoning || 0) + (t.cache?.read || 0) + (t.cache?.write || 0);
    if (apiIDs.has(m.sessionID)) api += m.cost || 0;
    models.set(name, r);
  }
  const list = [...models.values()].filter((m) => m.tokens).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
  return [`**Costi MPO, ultimi ${days} giorni: ${usd(own.total.costUsd)}** (di cui ${usd(api)} dalle richieste API, come quelle di VS Code)`,
    table(["Gruppo", "Risposte", "Token", "Costo"], own.rows.map((r) => [GROUPS[r.task] || r.task, r.replies, formatTokens(r.tokens), usd(r.costUsd)])),
    table(["Modello", "Risposte", "Token", "Costo"], list.slice(0, 12).map((m) => [m.name, m.replies, formatTokens(m.tokens), usd(m.cost)])),
    ...(completion ? [`**Autocompletamento, a parte: ${usd(completion.cost || 0)}** per ${completion.requests} suggerimenti. Quelli annullati mentre scrivevi non sono contati.`] : []),
    "Valori calcolati da OpenCode con i prezzi di listino, per tutte le cartelle. Con un abbonamento, come Copilot, indicano il valore e non un addebito: lì contano i crediti (`mpo usage`)."].join("\n\n");
}

export function usageReport({ providers = [] }, messages, days, completion = null, now = Date.now()) {
  const limits = limitRows(providers, now), { rows, total } = tokenRows(messages, completion);
  return [`**Limiti per account**`,
    limits.length ? table(["Account", "Limite", "Usati / totale", "%", "Si azzera"], limits.map((l) => [l.name, l.label, l.used, l.percent === null ? "n/d" : formatPercent(l.percent), l.reset || "–"])) : "Nessun provider collegato comunica i propri limiti.",
    `**Token usati, ultimi ${days} giorni: ${formatTokens(total.tokens)}**`,
    rows.length ? table(["Gruppo", "Usati / totale", "%", "Costo"], rows.map((r) => [r.name, `${formatTokens(r.tokens)} / ${formatTokens(total.tokens)}`, formatPercent(r.percent), usd(r.costUsd)])) : "Nessun token usato in questo periodo.",
    "I limiti li comunicano i provider. I token sono di tutte le cartelle, comprese quelle usate senza MPO."].join("\n\n");
}

/** source: { client, usage } of the live OpenCode. Whoever has the API key sees costs and credits, from any computer. */
export async function answerCommand({ name, days }, { source, request, textOf, stats = readStats, check = checkForUpdate, now = Date.now() }) {
  if (name === "help") return HELP;
  if (name === "version") {
    // The version must be readable even when OpenCode is down: that is when it is needed.
    const [update, plugin] = await Promise.all([check({ force: true }), Promise.race([Promise.resolve().then(source).then((s) => s.version()).then((version) => ({ version })), new Promise((done) => setTimeout(done, 4000, null))]).catch(() => null)]);
    const [first, ...rest] = versionLines(update, { name: "MPO", other: plugin && { name: "Plugin in OpenCode", version: plugin.version, fix: "riavvia `mpo api` e OpenCode" } });
    return [`**${first}**`, ...rest].join("\n\n");
  }
  if (name === "stats") return "```text\n" + formatStats(sumStats(stats(), days, now), days).join("\n") + "\n```";
  if (name === "tips") return formatTips(tips(request, textOf, sumStats(stats(), days, now)));
  const { client, usage, context } = await source();
  const from = now - days * 86_400_000, api = new Set();
  const ids = await allSessionIDs(client, (s) => { if ((s.title || "").startsWith("API · ")) api.add(s.id); return (s.time?.updated ?? s.time?.created ?? now) >= from; });
  const lists = await readMessages(client, ids, true);
  const recent = lists.filter((m) => (m.time?.created ?? now) >= from);
  if (name === "models") {
    const { config, benchmarks, fallbacks } = await context(ids);
    if (!config) return "Configurazione MPO non trovata: creala con `mpo config --web`.";
    return formatModelReport(modelReport({ config, benchmarks, models: (await client.model.list()).data, messages: recent, fallbacks: fallbacks.filter((f) => f.at >= from), days }));
  }
  // Suggestions leave no session behind: they are in the API totals.
  const completion = sumStats(stats(), days, now).models["mpo/autocomplete"];
  if (name === "usage") return usageReport(await usage(), recent, days, completion, now);
  return costReport(recent, api, days, completion);
}
