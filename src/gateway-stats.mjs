// Daily totals of the API, for `mpo api stats`: token counts and tool names only, never messages or answers.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { compact, rateOf } from "./gateway-size.mjs";

const KEEP_DAYS = 90, MAX_NAMES = 500;
export const statsFile = (home = homedir()) => join(home, ".mpo", "api-stats.json");
const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const add = (group, name, values) => {
  if (name === "__proto__" || !Object.hasOwn(group, name) && Object.keys(group).length >= MAX_NAMES) return;
  const row = group[name] ??= {}; for (const [k, v] of Object.entries(values)) row[k] = (row[k] || 0) + v;
};

export function readStats(file = statsFile()) {
  try { const s = JSON.parse(readFileSync(file, "utf8")); return s && typeof s.days === "object" && s.days ? s : { days: {} }; } catch { return { days: {} }; }
}

/** Adds one answered request. Read again each time: another `mpo api` may be writing too. */
export function recordStats({ target, size, usage, called = [], cost = 0 }, { file = statsFile(), now = Date.now() } = {}) {
  const stats = readStats(file), day = stats.days[dayOf(now)] ??= { models: {}, parts: {}, tools: {} }, rate = rateOf(size, usage.prompt_tokens);
  add(day.models, target, { requests: 1, input: usage.prompt_tokens, cached: usage.prompt_tokens_details?.cached_tokens || 0, output: usage.completion_tokens, ...(cost ? { cost } : {}) });
  for (const [name, chars] of Object.entries(size.parts)) add(day.parts, name, { tokens: Math.round(chars * rate) });
  for (const t of size.heavy) add(day.tools, t.name, { sent: 1, tokens: Math.round(t.size * rate), called: 0 });
  for (const name of called) if (Object.hasOwn(day.tools, name)) day.tools[name].called += 1;
  for (const d of Object.keys(stats.days).sort().slice(0, -KEEP_DAYS)) delete stats.days[d];
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`; writeFileSync(temp, JSON.stringify(stats), { mode: 0o600 });
  // Windows refuses the exchange while another program (an antivirus, a backup) has the file open.
  try { renameSync(temp, file); } catch { try { writeFileSync(file, JSON.stringify(stats), { mode: 0o600 }); } finally { rmSync(temp, { force: true }); } }
}

export function sumStats(stats, days = 30, now = Date.now()) {
  const d = new Date(now); d.setDate(d.getDate() - days + 1);
  const from = dayOf(d), out = { days: 0, models: {}, parts: {}, tools: {} };
  for (const [day, groups] of Object.entries(stats.days)) if (day >= from) { out.days += 1; for (const g of ["models", "parts", "tools"]) for (const [name, row] of Object.entries(groups[g] || {})) add(out[g], name, row); }
  return out;
}

const pct = (a, b) => `${b ? Math.round(a / b * 100) : 0}%`;
/** Too few requests say nothing about a tool that is never used. */
export function formatStats(total, days, { minSent = 20 } = {}) {
  const models = Object.entries(total.models), sum = (k) => models.reduce((a, [, m]) => a + (m[k] || 0), 0), input = sum("input"), requests = sum("requests");
  if (!requests) return ["Nessuna richiesta registrata: le statistiche partono dalla prossima risposta di `mpo api`."];
  const lines = [`API MPO, ultimi ${days} giorni: ${requests} richieste`, `Ingresso ${compact(input)} token (${pct(sum("cached"), input)} da cache) · uscita ${compact(sum("output"))}`, "", "Per gruppo"];
  for (const [name, m] of models.sort((a, b) => b[1].input - a[1].input)) lines.push(`  ${name.padEnd(22)} ${String(m.requests).padStart(5)} richieste  ${compact(m.input).padStart(6)} token  ${pct(m.input, input).padStart(4)}`);
  const parts = Object.entries(total.parts).filter(([, p]) => p.tokens), all = parts.reduce((a, [, p]) => a + p.tokens, 0);
  lines.push("", "Da cosa è composto l'ingresso (stima)");
  for (const [name, p] of parts.sort((a, b) => b[1].tokens - a[1].tokens)) lines.push(`  ${name.padEnd(22)} ${compact(p.tokens).padStart(6)} token  ${pct(p.tokens, all).padStart(4)}`);
  const tools = Object.entries(total.tools).map(([name, t]) => ({ name, ...t, each: t.tokens / t.sent })).sort((a, b) => b.tokens - a.tokens);
  if (tools.length) {
    lines.push("", "Strumenti più pesanti                 per richiesta  chiamate");
    for (const t of tools.slice(0, 15)) lines.push(`  ${t.name.slice(0, 36).padEnd(36)} ${compact(t.each).padStart(6)} token  ${String(t.called).padStart(6)}`);
    const idle = tools.filter((t) => !t.called && t.sent >= minSent);
    if (idle.length) lines.push("", `Mai usati in almeno ${minSent} richieste: ${idle.length} strumenti, circa ${compact(idle.reduce((a, t) => a + t.each, 0))} token a richiesta.`, `  ${idle.map((t) => t.name).join(", ")}`, "  Puoi disattivarli nell'editor, se non ti servono.");
    else if (tools.every((t) => t.sent < minSent)) lines.push("", `Gli strumenti mai usati compaiono dopo ${minSent} richieste.`);
  }
  return lines;
}
