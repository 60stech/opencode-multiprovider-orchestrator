// Token use per task type of one session and its subagents, for `/mpo usage`.
import { AGENT_TASK } from "./core.mjs";

const sum = (t) => (t?.input || 0) + (t?.output || 0) + (t?.reasoning || 0) + (t?.cache?.read || 0) + (t?.cache?.write || 0);

/** messages: replies of the whole session family. Agents that are not MPO's keep their own name. */
export function tokensByTask(messages) {
  const rows = new Map();
  for (const m of messages) {
    if (m.type !== "assistant" || !m.tokens) continue;
    const agent = m.agent || "n/d", task = AGENT_TASK[agent] || agent;
    const r = rows.get(task) || { task, mpo: agent in AGENT_TASK, replies: 0, input: 0, cacheWrite: 0, tokens: 0, cached: 0, output: 0, costUsd: 0, percent: 0, models: new Map() };
    r.replies += 1;
    r.input += m.tokens.input || 0;
    r.cacheWrite += m.tokens.cache?.write || 0;
    r.tokens += sum(m.tokens);
    r.cached += m.tokens.cache?.read || 0;
    r.output += (m.tokens.output || 0) + (m.tokens.reasoning || 0);
    r.costUsd += m.cost || 0;
    const model = m.model ? `${m.model.providerID}/${m.model.id}` : "n/d";
    r.models.set(model, (r.models.get(model) || 0) + sum(m.tokens));
    rows.set(task, r);
  }
  const list = [...rows.values()].filter((r) => r.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  const total = { tokens: 0, input: 0, cacheWrite: 0, cached: 0, output: 0, costUsd: 0 };
  for (const r of list) for (const k of Object.keys(total)) total[k] += r[k];
  for (const r of list) r.models = [...r.models].sort((a, b) => b[1] - a[1]).map(([model]) => model);
  for (const r of list) r.percent = r.tokens / total.tokens * 100;
  return { rows: list, total };
}

/** price: an entry of OpenCode's model list, USD per million tokens. null when the provider publishes none. */
export function costWith(row, price) {
  if (typeof price?.input !== "number" || typeof price?.output !== "number") return null;
  // Without a cache price those tokens are billed as plain input.
  const read = price.cache?.read || price.input, write = price.cache?.write || price.input;
  return (row.input * price.input + row.cached * read + row.cacheWrite * write + row.output * price.output) / 1e6;
}

/**
 * What each task would have cost on each candidate, cheapest first, with the same tokens.
 * candidates: [{ providerID, id }] from the MPO configuration; models: OpenCode's model list.
 */
export function compareCosts(rows, candidates, models) {
  const refs = [...new Set(candidates.map((c) => `${c.providerID}/${c.id}`))];
  const prices = new Map(models.map((m) => [`${m.providerID}/${m.id}`, m.cost?.find((c) => !c.tier) ?? m.cost?.[0]]));
  const unpriced = refs.filter((ref) => costWith({ input: 0, cached: 0, cacheWrite: 0, output: 0 }, prices.get(ref)) === null);
  return { unpriced, rows: rows.map((r) => ({ ...r, options: refs.filter((ref) => !unpriced.includes(ref))
    .map((ref) => ({ model: ref, costUsd: costWith(r, prices.get(ref)), free: prices.get(ref).input === 0 && prices.get(ref).output === 0 }))
    .sort((a, b) => a.costUsd - b.costUsd) })) };
}

export const formatTokens = (n) => n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(1).replace(".", ",")}K` : `${(n / 1e6).toFixed(2).replace(".", ",")}M`;
/** The three kinds of token have different prices. Tokens written to the cache are input too. */
export const formatSplit = (r) => `ingresso ${formatTokens(r.input + r.cacheWrite)} · cache ${formatTokens(r.cached)} · uscita ${formatTokens(r.output)}`;
export const formatPercent = (p) => p > 0 && p < 0.1 ? "<0,1%" : `${p.toFixed(1).replace(".", ",")}%`;

/** list: one of OpenCode's paged lists. */
async function readAll(list, input) {
  const all = [];
  let cursor, previous;
  do {
    const page = await list({ ...input, limit: 100, ...(cursor ? { cursor } : {}) });
    all.push(...page.data);
    // The last page may still carry a cursor: the end is an empty page.
    previous = cursor;
    cursor = page.data.length ? page.cursor?.next : undefined;
  } while (cursor && cursor !== previous);
  return all;
}

/** tagged: each message also carries its sessionID. */
export async function readMessages(client, sessionIDs, tagged = false) {
  const queue = [...sessionIDs], all = [];
  // A few at a time: "all sessions" can mean hundreds of requests.
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const sessionID = queue.shift(), list = await readAll((i) => client.message.list(i), { sessionID });
      for (const m of list) all.push(tagged ? { ...m, sessionID } : m);
    }
  }));
  return all;
}

// Sessions made by "Prova modello" are not work: they would distort the statistics.
const isModelTest = (s) => /[\\/]opencode-multiprovider-orchestrator[\\/]model-test$/.test(s.location?.directory || "");
/** Every session of every project, archived ones and subagents included. */
export async function allSessionIDs(client, keep = () => true) {
  const lists = await Promise.all([false, true].map((archived) => readAll((i) => client.session.list(i), { archived })));
  return [...new Set(lists.flat().filter((s) => !isModelTest(s) && keep(s)).map((s) => s.id))];
}
