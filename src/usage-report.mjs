// `mpo usage`, the same in OpenCode and in the chat of API clients: how much of each account's limit is used,
// and which groups used the tokens. Limits come from the providers, tokens from OpenCode.
import { tokensByTask } from "./token-stats.mjs";
import { formatReset } from "./usage.mjs";

export const GROUPS = { orchestration: "Coordinamento", research: "Analisi", implementation: "Sviluppo", review: "Revisione", autocomplete: "Autocompletamento" };
const amount = (v, unit) => unit === "usd" ? `${v.toFixed(2).replace(".", ",")} $` : String(Math.round(v * 10) / 10).replace(".", ",");
const total = (m) => `${amount(m.limit, m.unit)}${m.unit === "usd" ? "" : ` ${m.unit}`}`;

/** One row per limit. percent is null when there is no limit to compare with. */
export function limitRows(providers = [], now = Date.now()) {
  return providers.flatMap((p) => {
    const name = `${p.label}${p.account && !p.label.includes(p.account) ? ` (${p.account})` : ""}`;
    if (!p.meters?.length) return [{ name, label: "", used: p.error || p.note || "limite non comunicato", percent: null, reset: "", meter: null }];
    return p.meters.map((m) => ({ name, label: m.label, percent: m.percent, reset: formatReset(m.resetsAt, now).replace("si azzera ", ""), meter: m,
      used: m.used === null ? m.percent === null ? "n/d" : `${amount(m.percent)} / 100%` : m.limit > 0 ? `${amount(m.used, m.unit)} / ${total(m)}` : `${amount(m.used, m.unit)} (${m.note || "senza limite"})` }));
  });
}

/** completion: totals of the suggestions while typing, which leave no message behind. */
export function tokenRows(messages, completion = null) {
  const { rows, total } = tokensByTask(messages), list = rows.map((r) => ({ ...r, name: GROUPS[r.task] || r.task }));
  if (completion?.requests) {
    const input = completion.input - (completion.cached || 0), tokens = completion.input + completion.output;
    list.push({ task: "autocomplete", name: GROUPS.autocomplete, mpo: true, replies: completion.requests, input, cached: completion.cached || 0, cacheWrite: 0, output: completion.output, tokens, costUsd: completion.cost || 0, models: [] });
    for (const [k, v] of Object.entries({ tokens, input, cached: completion.cached || 0, output: completion.output, costUsd: completion.cost || 0 })) total[k] += v;
  }
  for (const r of list) r.percent = total.tokens ? r.tokens / total.tokens * 100 : 0;
  return { rows: list.sort((a, b) => b.tokens - a.tokens), total };
}
