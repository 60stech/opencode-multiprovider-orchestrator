// `mpo stats|costs|usage` written in the chat of any client: MPO answers by itself, no model is called.
import { typedText } from "./gateway-route.mjs";
import { formatStats, readStats, sumStats } from "./gateway-stats.mjs";
import { allSessionIDs, formatTokens, readMessages, tokensByTask } from "./token-stats.mjs";
import { formatUsage } from "./usage.mjs";

const NAMES = { stats: "stats", statistiche: "stats", costs: "costs", cost: "costs", costi: "costs", usage: "usage", uso: "usage", crediti: "usage", help: "help", aiuto: "help" };
const GROUPS = { orchestration: "Coordinamento", research: "Analisi", implementation: "Sviluppo", review: "Revisione" };
const COMMAND = new RegExp(`^/?mpo (${Object.keys(NAMES).join("|")})(?: (\\d{1,2}))?[.!?]?$`, "i");
export const HELP = "Comandi MPO, senza chiamare modelli:\n\n- `mpo stats`: token inviati dai client, composizione e strumenti mai usati\n- `mpo costs`: costi per gruppo e per modello\n- `mpo usage`: crediti rimasti per account\n\n`stats` e `costs` coprono 30 giorni; per cambiarli aggiungi il numero, per esempio `mpo costs 7`.";

/** The command in the user's last message, or null: only when it is the whole message. */
export function chatCommand(messages, textOf) {
  const last = messages.at(-1); if (last?.role !== "user") return null;
  const m = COMMAND.exec(typedText(textOf(last.content)).text);
  return m ? { name: NAMES[m[1].toLowerCase()], days: Math.min(90, Math.max(1, Number(m[2] || 30))) } : null;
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

export function usageReport({ providers = [] }, now = Date.now()) {
  if (!providers.length) return "Nessun provider collegato comunica i propri limiti.";
  return `**Crediti e limiti**\n\n${providers.map((p) => `- **${p.label}${p.account && !p.label.includes(p.account) ? ` (${p.account})` : ""}**: ${p.meters?.length ? p.meters.map((m) => formatUsage(m, now)).join(" · ") : p.error || p.note || "nessun limite comunicato"}`).join("\n")}`;
}

/** source: { client, usage } of the live OpenCode. local: the request comes from this computer. */
export async function answerCommand({ name, days }, { source, local, stats = readStats, now = Date.now() }) {
  if (name === "help") return HELP;
  if (name === "stats") return "```text\n" + formatStats(sumStats(stats(), days, now), days).join("\n") + "\n```";
  if (!local) return "Costi e crediti si vedono solo dal PC su cui gira MPO. Da qui puoi usare `mpo stats`.";
  const { client, usage } = await source();
  if (name === "usage") return usageReport(await usage(), now);
  const from = now - days * 86_400_000, api = new Set();
  const ids = await allSessionIDs(client, (s) => { if ((s.title || "").startsWith("API · ")) api.add(s.id); return (s.time?.updated ?? s.time?.created ?? now) >= from; });
  const lists = await readMessages(client, ids, true);
  // Suggestions leave no session behind: their cost is in the API totals.
  return costReport(lists.filter((m) => (m.time?.created ?? now) >= from), api, days, sumStats(stats(), days, now).models["mpo/autocomplete"]);
}
