// `mpo tips`: what this very chat sends for nothing, and how to avoid it. The client sends its whole request
// with the command too: it is measured here and forgotten, no model is called and nothing is stored.
import { compact, measure } from "./gateway-size.mjs";

const TOKENS = 0.25; // per character, without a provider's count
const LIMITS = { instructions: 10_000, tools: 8_000, chat: 30_000, result: 4_000 };
const MIN_SENT = 20;
const TAG = /<([A-Za-z][\w-]*)\b([^>]*)>([\s\S]*?)<\/\1>/g;
const LABELS = { attachment: "file", file: "file", instruction: "istruzioni", skill: "skill", skills: "elenco delle skill", agents: "elenco degli agenti", instructions: "istruzioni", attachments: "allegati", context: "contesto dell'editor" };
const base = (path) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

/** The biggest marked blocks of the instructions, with the file they come from when the client says it. */
export function blocksOf(text, depth = 0) {
  return [...text.matchAll(TAG)].flatMap(([all, tag, attributes, inner]) => {
    const file = /(?:file[Pp]ath|path|file|name|id)="([^"]{1,300})"/.exec(attributes)?.[1] ?? /<(?:file|filePath|path)>([^<]{1,300})<\//.exec(inner.slice(0, 600))?.[1];
    const nested = depth < 3 ? blocksOf(inner, depth + 1) : [];
    // A container says less than what is inside it.
    if (nested.length > 1 && !file && nested.reduce((n, b) => n + b.size, 0) > all.length * 0.6 && nested[0].size > all.length * 0.3) return nested;
    return [{ label: file ? `${LABELS[tag] ?? tag}: ${base(file)}` : LABELS[tag] ?? tag, size: all.length }];
  }).sort((a, b) => b.size - a.size);
}

/** Results of tools in the conversation, and calls repeated with the same input. */
function toolUse(messages, textOf) {
  const calls = new Map(), done = [], used = new Set();
  for (const m of messages) {
    for (const c of m.tool_calls || []) { calls.set(c.id, c.function); used.add(c.function.name); }
    if (m.role !== "tool") continue;
    const call = calls.get(m.tool_call_id);
    done.push({ name: call?.name ?? "strumento", size: textOf(m.content).length, key: call && `${call.name} ${call.arguments}` });
  }
  return { used, ...weigh(done) };
}

/** done: [{ name, size, key }], key = the tool with its input. */
function weigh(done) {
  const times = new Map(), results = done.map(({ name, size }) => ({ name, size }));
  for (const { name, size, key } of done) {
    if (!key) continue;
    const t = times.get(key) || { name, times: 0, size: 0 }; t.times += 1; if (t.times > 1) t.size += size; times.set(key, t);
  }
  return { results: results.sort((a, b) => b.size - a.size), repeated: [...times.values()].filter((t) => t.times > 1).sort((a, b) => b.size - a.size) };
}

const tokensOf = (chars) => Math.round(chars * TOKENS);
function toolTips({ repeated, results }) {
  const again = new Map(); for (const r of repeated) again.set(r.name, (again.get(r.name) || 0) + r.times - 1);
  const found = [], saves = tokensOf(repeated.reduce((n, r) => n + r.size, 0)), large = results.filter((r) => tokensOf(r.size) >= LIMITS.result);
  if (saves >= 200) found.push({ saves, text: `**Letture ripetute: ${compact(saves)} token.** Richieste uguali fatte più volte: ${[...again].slice(0, 4).map(([name, n]) => `\`${name}\` ${n}`).join(", ")}. Può essere normale dopo una modifica; altrimenti indica tu il file e la parte che interessa.` });
  if (large.length) found.push({ saves: 0, text: `**Risultati molto lunghi:** ${large.slice(0, 4).map((r) => `\`${r.name}\` ${compact(tokensOf(r.size))} token`).join(", ")}. Restano nella chat e vengono rispediti a ogni passaggio: chiedi una cartella o un file preciso, ed escludi log e file generati.` });
  return found;
}

/** total: sumStats of the last days, from every client. */
export function tips({ messages, tools = [] }, textOf, total) {
  const size = measure(messages, tools, textOf), t = (chars) => Math.round(chars * TOKENS), { parts } = size;
  const instructions = t(parts.istruzioni), toolTokens = t(parts.strumenti), chat = t(parts.conversazione), results = t(parts["risultati strumenti"]);
  const all = instructions + toolTokens + chat + results, found = [], use = toolUse(messages, textOf);
  if (instructions > LIMITS.instructions) {
    const blocks = blocksOf(messages.filter((m) => m.role === "system" || m.role === "developer").map((m) => textOf(m.content)).join("\n")).filter((b) => t(b.size) >= 500).slice(0, 5);
    found.push({ saves: instructions - LIMITS.instructions, text: `**Istruzioni lunghe: ${compact(instructions)} token a ogni richiesta.**${blocks.length ? ` Le parti più pesanti: ${blocks.map((b) => `${b.label} (${compact(t(b.size))})`).join(", ")}.` : ""} Accorcia \`AGENTS.md\`, \`CLAUDE.md\` e \`copilot-instructions.md\`: sposta i dettagli in file da leggere solo quando servono, e togli le skill che non usi.` });
  }
  const idle = size.heavy.filter((x) => !use.used.has(x.name)), never = idle.filter((x) => { const s = total.tools[x.name]; return s && s.sent >= MIN_SENT && !s.called; });
  if (never.length && t(never.reduce((n, x) => n + x.size, 0)) >= 500) {
    const saves = t(never.reduce((n, x) => n + x.size, 0));
    found.push({ saves, text: `**${never.length} strumenti mai usati** in almeno ${MIN_SENT} richieste: ${compact(saves)} token a richiesta. Se non ti servono, disattivali dall'icona degli strumenti nella chat: ${never.slice(0, 12).map((x) => `\`${x.name}\``).join(", ")}${never.length > 12 ? ` e altri ${never.length - 12}` : ""}.` });
  } else if (toolTokens > LIMITS.tools) {
    found.push({ saves: 0, text: `**${tools.length} strumenti attivi: ${compact(toolTokens)} token a ogni richiesta.** I più pesanti non usati in questa chat: ${idle.slice(0, 6).map((x) => `\`${x.name}\` (${compact(t(x.size))})`).join(", ")}. Disattiva quelli che non ti servono, dall'icona degli strumenti.` });
  }
  found.push(...toolTips(use));
  if (chat + results > LIMITS.chat) found.push({ saves: chat + results, text: `**Chat lunga: ${compact(chat + results)} token di conversazione.** Se cambi argomento aprine una nuova.` });
  const models = Object.values(total.models), sum = (k) => models.reduce((n, m) => n + (m[k] || 0), 0);
  if (sum("requests") >= MIN_SENT && sum("input") && sum("cached") / sum("input") < 0.3) found.push({ saves: 0, text: `**Poca cache: ${Math.round(sum("cached") / sum("input") * 100)}% dei token** negli ultimi giorni, da tutti i client. La cache costa meno: resta nella stessa chat per lo stesso lavoro. Dipende anche dal modello e dal provider.` });
  return { all, instructions, toolTokens, chat, results, count: tools.length, found: found.sort((a, b) => b.saves - a.saves) };
}

export function formatTips(r) {
  return [`**Questa chat invia circa ${compact(r.all)} token a ogni richiesta:** istruzioni ${compact(r.instructions)}, strumenti ${compact(r.toolTokens)} (${r.count}), conversazione ${compact(r.chat)}, risultati degli strumenti ${compact(r.results)}.`,
    r.found.length ? r.found.map((f, i) => `${i + 1}. ${f.text}`).join("\n") : "Non vedo sprechi evidenti.",
    "In modalità Agent ogni passaggio è una richiesta: lo stesso peso si paga più volte per una sola domanda. Stima: 4 caratteri per token."].join("\n\n");
}

const FIXED = 20_000, CONTEXT = 60_000;
const inputOf = (m) => (m.tokens.input || 0) + (m.tokens.cache?.read || 0) + (m.tokens.cache?.write || 0);
/**
 * The same for an OpenCode session. sessions: the messages of the session and of each of its subagents, the session first.
 * files: instruction files that apply to the folder, [{ name, size }]. Tokens are the provider's own count, results are estimated.
 */
export function sessionTips(sessions, files = []) {
  const steps = sessions.map((list) => list.filter((m) => m.type === "assistant" && m.tokens && inputOf(m) > 0).sort((a, b) => a.time.created - b.time.created)).map((l) => l.map((m) => ({ input: inputOf(m), cached: m.tokens.cache?.read || 0 })));
  const all = steps.flat(), total = all.reduce((n, s) => n + s.input, 0), cached = all.reduce((n, s) => n + s.cached, 0), first = steps.find((s) => s.length)?.[0].input ?? 0, last = steps[0]?.at(-1)?.input ?? 0;
  const done = sessions.flat().flatMap((m) => m.type === "assistant" ? (m.content || []).filter((p) => p.type === "tool") : []).map((p) => ({ name: p.name, key: `${p.name} ${JSON.stringify(p.state?.input ?? {})}`, size: (p.state?.content || []).reduce((n, c) => n + (c.text?.length || 0), 0) }));
  const found = toolTips(weigh(done)), heavy = files.filter((f) => tokensOf(f.size) >= 2_000).sort((a, b) => b.size - a.size);
  if (first > FIXED || heavy.length) found.push({ saves: Math.max(first - FIXED, tokensOf(heavy.reduce((n, f) => n + f.size, 0))), text: `**Peso fisso: ${compact(first)} token già al primo passaggio**, tra istruzioni e strumenti. ${heavy.length ? `Accorcia ${heavy.map((f) => `\`${f.name}\` (${compact(tokensOf(f.size))})`).join(", ")}: sposta i dettagli in file da leggere solo quando servono.` : "Togli da `opencode.json` i server MCP e le skill che non usi."}` });
  if (last > CONTEXT) found.push({ saves: last - first, text: `**Sessione lunga: ${compact(last)} token a ogni passaggio.** Se cambi argomento aprine una nuova; per continuare, compattala.` });
  if (all.length >= 5 && cached / total < 0.3) found.push({ saves: 0, text: `**Poca cache: ${Math.round(cached / total * 100)}% dei token.** Ogni cambio di modello la azzera: controlla con /mpo models se il primo modello fallisce spesso.` });
  return { steps: all.length, sessions: steps.filter((s) => s.length).length, total, cached, first, last, found: found.sort((a, b) => b.saves - a.saves) };
}
