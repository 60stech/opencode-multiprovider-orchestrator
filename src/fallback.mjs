// Runtime fallback: when a model of an MPO agent fails, the same request goes on with the
// next model of the cascade. Works from OpenCode's `retry` hook, which runs on every failed
// request and reads the session's model again before trying once more.
import { cascadeFor, CooldownStore, isSessionModel, modelRefFor } from "./core.mjs";

const reference = (m) => m?.providerID && m?.id ? { providerID: m.providerID, id: m.id } : null;
const same = (a, b) => !!a && !!b && a.providerID === b.providerID && a.id === b.id;
const name = (m) => `${m.providerID}/${m.id}`;
const LOG_LIMIT = 20;

/** Why another model can help, or null when it cannot: refused content or a malformed request fail everywhere. */
export function fallbackReason(error) {
  const type = String(error?.type || ""), status = error?.status;
  if (/content-filter|invalid-output|unsupported-operation/.test(type)) return null;
  if (status === 402 || /quota|budget|limit$/.test(type) && !/rate-limit/.test(type)) return "crediti o quota esauriti";
  if (status === 429 || /rate-limit/.test(type)) return "troppe richieste";
  if (status === 401 || status === 403 || /auth|access/.test(type)) return "accesso non valido";
  if (status === 404 || /no-route/.test(type)) return "modello non disponibile";
  if (status === 408 || /timeout|transport|connect/.test(type)) return "nessuna risposta";
  if (status >= 500 || /internal/.test(type)) return "errore del provider";
  return null;
}
const isTransient = (error) => [408, 429].includes(error?.status) || error?.status >= 500 || /rate-limit|timeout|transport|internal/.test(error?.type || "");

export function createFallback({ ctx, config, definitions, onSwitch = () => {}, now = Date.now }) {
  const cooldown = new CooldownStore(), runs = new Map();
  const agents = new Map(definitions.filter((d) => d.name !== "fallback-opencode").map((d) => [d.name, d]));
  const maxFallbacks = config.policy?.maxFallbacks ?? 2;
  const cooling = (ref) => cooldown.isCooling(ref.providerID, ref.id, now());

  /** The model the user had selected in OpenCode: what `current-session` stands for. */
  async function sessionModel(info) {
    let root = info;
    while (root.parentID) root = await ctx.session.get({ sessionID: root.parentID });
    const before = reference((await ctx.storage.get(`restore/${root.id}`))?.model);
    const own = agents.get("orchestrator")?.model ? null : reference(await ctx.storage.get(`fallback-from/${root.id}`)) ?? reference(root.model);
    return own ?? before ?? reference((await ctx.model.default())?.data);
  }
  async function cascade(agent, info) {
    const list = [];
    for (const entry of cascadeFor(config, agent.task)) {
      const session = isSessionModel(entry), ref = session ? await sessionModel(info) : modelRefFor(config, entry);
      if (ref && !list.some((e) => same(e.ref, ref))) list.push({ ref, session, maxAttempts: entry.maxAttempts ?? 1, cooldownSec: entry.cooldownSec ?? 300 });
    }
    return list;
  }

  async function record(item) {
    const log = await ctx.storage.get(`fallback-log/${item.sessionID}`) || [];
    await ctx.storage.set(`fallback-log/${item.sessionID}`, [...log, item].slice(-LOG_LIMIT));
    await onSwitch(item);
    return item;
  }

  return {
    /** Before a prompt: back to the first model once it has rested; not through one known to be failing. */
    async onPrompt(sessionID) {
      const info = await ctx.session.get({ sessionID }), agent = agents.get(info.agent);
      if (!agent) return;
      const list = await cascade(agent, info), current = reference(info.model) ?? agent.model;
      const wanted = list.find((e) => !cooling(e.ref)) ?? list[0];
      if (!wanted) return;
      // `current-session` first: the user's own selection stands, unless a fallback replaced it.
      const replaced = await ctx.storage.get(`fallback-from/${sessionID}`);
      if (list[0].session && wanted === list[0] && !replaced) return;
      // A subagent keeps the model it was started with, unless that one is resting.
      if (info.parentID && !replaced && !(current && cooling(current))) return;
      if (wanted === list[0]) await ctx.storage.remove(`fallback-from/${sessionID}`);
      else if (!replaced) await ctx.storage.set(`fallback-from/${sessionID}`, current ?? list[0].ref);
      if (!same(current, wanted.ref)) await ctx.session.switchModel({ sessionID, model: { ...wanted.ref } });
      // Said once per session: otherwise the configured model would seem to be ignored.
      if (wanted !== list[0] && !replaced) {
        const minutes = Math.ceil(cooldown.remainingSec(list[0].ref.providerID, list[0].ref.id, now()) / 60);
        await record({ sessionID, agent: agent.name, from: name(list[0].ref), to: name(wanted.ref), reason: `in pausa ${minutes} min dopo un errore`, at: now() });
      }
    },

    /** event: OpenCode's `retry` hook. Changes its decision only when there is a model to go on with. */
    async onRetry(event) {
      const agent = agents.get(event.agent), reason = fallbackReason(event.error);
      if (!agent || !reason) return null;
      const { sessionID } = event, info = await ctx.session.get({ sessionID });
      // Routers such as Copilot's `auto` report the model they picked, not the selected one.
      const selected = reference(info.model) ?? agent.model;
      const failing = selected?.providerID === event.model.providerID ? selected : reference(event.model);
      const run = event.attempt <= 2 || !runs.has(sessionID) ? { switches: 0, failures: 0 } : runs.get(sessionID);
      runs.set(sessionID, run);
      run.failures += 1;
      const list = await cascade(agent, info), entry = list.find((e) => same(e.ref, failing));
      if (isTransient(event.error) && event.decision.retry && run.failures < (entry?.maxAttempts ?? 1)) return null;
      cooldown.set(failing.providerID, failing.id, Math.max(entry?.cooldownSec ?? 300, Math.ceil((event.error.retryAfterMs || 0) / 1000)), now());
      const next = run.switches < maxFallbacks && list.find((e) => !same(e.ref, failing) && !cooling(e.ref));
      if (!next) return null;
      await ctx.session.switchModel({ sessionID, model: { ...next.ref } });
      event.decision = { retry: true, delay: 0 };
      run.switches += 1; run.failures = 0;
      if (!await ctx.storage.get(`fallback-from/${sessionID}`)) await ctx.storage.set(`fallback-from/${sessionID}`, failing);
      return record({ sessionID, agent: agent.name, from: name(failing), to: name(next.ref), reason, at: now() });
    },
  };
}

export async function readFallbacks(storage, sessionIDs) {
  const lists = await Promise.all(sessionIDs.map((id) => storage.get(`fallback-log/${id}`)));
  return lists.flatMap((l) => l || []).sort((a, b) => a.at - b.at);
}
