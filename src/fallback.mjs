// Runtime fallback: when a model of an MPO agent fails, the same request goes on with the
// next model of the cascade. Works from OpenCode's `retry` hook, which runs on every failed
// request and reads the session's model again before trying once more.
import { allowedAccount, cascadeFor, CooldownStore, isSessionModel, isAutoAccount, modelRefFor } from "./core.mjs";

const reference = (m) => m?.providerID && m?.id ? { providerID: m.providerID, id: m.id } : null;
const same = (a, b) => !!a && !!b && a.providerID === b.providerID && a.id === b.id;
const name = (m) => `${m.providerID}/${m.id}`;
const LOG_LIMIT = 20, MAX_RETRY_WAIT_MS = 30_000;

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

export function createFallback({ ctx, config, definitions, onSwitch = () => {}, exhausted = () => [], now = Date.now }) {
  const cooldown = new CooldownStore(), runs = new Map();
  const agents = new Map(definitions.filter((d) => d.name !== "fallback-opencode").map((d) => [d.name, d]));
  // Cooldowns belong to a model of one account: the same model may still answer with another.
  const place = (e) => e.account ? `${e.ref.providerID}@${e.account}` : e.ref.providerID;
  const cooling = (e) => cooldown.isCooling(place(e), e.ref.id, now());
  const title = (e) => e.account ? `${name(e.ref)} (${e.account})` : name(e.ref);

  // Switching accounts is opt-in (policy.accountFallback). OpenCode has one active account per
  // provider, listed first: switching it applies to every session.
  const used = new Map();
  const consent = config.policy?.accountFallback === true;
  const tracksAccounts = consent || Object.values(config.tasks || {}).flat().some((e) => allowedAccount(config, e));
  /** Accounts of a row, in the order to try them: the active one first, those known to be out of credit last. */
  async function accountsFor(entry, providerID) {
    const named = allowedAccount(config, entry);
    if (!named && !(consent && isAutoAccount((config.providers || []).find((p) => p.instanceId === entry.providerInstanceId)))) return [null];
    const labels = (await connections(providerID)).filter((c) => c.id).map((c) => c.label);
    // An account no longer connected cannot be used; its row is skipped.
    if (named) return labels.includes(named) ? [named] : [];
    if (labels.length < 2) return [null];
    const out = new Set(exhausted(providerID));
    return [...labels.filter((l) => !out.has(l)), ...labels.filter((l) => out.has(l))];
  }
  const connections = async (providerID) => (await ctx.integration.get({ integrationID: providerID })).data?.connections || [];
  const activeAccount = async (providerID) => (await connections(providerID))[0]?.label;
  async function activate(entry) {
    if (!entry.account) return;
    const list = await connections(entry.ref.providerID), wanted = list.find((c) => c.label === entry.account);
    if (wanted && wanted !== list[0]) await ctx.credential.activate({ credentialID: wanted.id });
  }

  /** While typing there is no time for reasoning: the shortest variant the model offers. */
  const quick = new Map();
  async function quickVariant(ref) {
    if (!quick.has(name(ref))) {
      const ids = ((await ctx.model.list())?.data || []).find((m) => same(m, ref))?.variants?.map((v) => v.id) || [];
      quick.set(name(ref), ["none", "off", "minimal", "low"].find((v) => ids.includes(v)));
    }
    return quick.get(name(ref));
  }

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
      if (!ref) continue;
      if (agent.task === "autocomplete") { const variant = await quickVariant(ref); if (variant) ref.variant = variant; }
      for (const account of session ? [null] : await accountsFor(entry, ref.providerID)) if (!list.some((e) => same(e.ref, ref) && e.account === account)) list.push({ ref, account, session, maxAttempts: entry.maxAttempts ?? 1, cooldownSec: entry.cooldownSec ?? 300 });
    }
    return list;
  }

  async function record(item) {
    const log = await ctx.storage.get(`fallback-log/${item.sessionID}`) || [];
    await ctx.storage.set(`fallback-log/${item.sessionID}`, [...log, item].slice(-LOG_LIMIT));
    await onSwitch(item);
    return item;
  }

  /** The row of the cascade a model and an account stand for; a model outside of it stands alone. */
  const find = (list, ref, account) => list.find((e) => same(e.ref, ref) && (!e.account || e.account === account));

  return {
    tracksAccounts,
    /** Before each request: which account it leaves with. Another session may switch it before the answer. */
    async onRequest({ sessionID, agent, model }) {
      if (tracksAccounts && agents.has(agent)) used.set(sessionID, { providerID: model.providerID, account: await activeAccount(model.providerID) });
    },

    /** Before a prompt: back to the first model once it has rested; not through one known to be failing. */
    async onPrompt(sessionID) {
      const info = await ctx.session.get({ sessionID }), agent = agents.get(info.agent);
      if (!agent) return;
      const list = await cascade(agent, info), current = reference(info.model) ?? agent.model;
      const wanted = list.find((e) => !cooling(e)) ?? list[0];
      if (!wanted) return;
      // One session per suggestion, removed right after: nothing to restore, and no notice at every key.
      if (agent.task === "autocomplete") {
        await activate(wanted);
        if (!same(current, wanted.ref) || wanted.ref.variant !== info.model?.variant) await ctx.session.switchModel({ sessionID, model: { ...wanted.ref } });
        return;
      }
      const row = current && (list.some((e) => e.account && same(e.ref, current)) ? find(list, current, await activeAccount(current.providerID)) : find(list, current));
      // `current-session` first: the user's own selection stands, unless a fallback replaced it.
      const replaced = await ctx.storage.get(`fallback-from/${sessionID}`);
      if (list[0].session && wanted === list[0] && !replaced) return;
      // A subagent keeps the model it was started with, unless that one is resting.
      if (info.parentID && !replaced && !(current && cooling(row ?? { ref: current })) && !(wanted.account && same(wanted.ref, current))) return;
      if (wanted === list[0]) await ctx.storage.remove(`fallback-from/${sessionID}`);
      else if (!replaced) await ctx.storage.set(`fallback-from/${sessionID}`, current ?? list[0].ref);
      await activate(wanted);
      if (!same(current, wanted.ref)) await ctx.session.switchModel({ sessionID, model: { ...wanted.ref } });
      // Said once per session: otherwise the configured model would seem to be ignored.
      if (wanted !== list[0] && !replaced) {
        const minutes = Math.ceil(cooldown.remainingSec(place(list[0]), list[0].ref.id, now()) / 60);
        await record({ sessionID, agent: agent.name, from: title(list[0]), to: title(wanted), reason: `in pausa ${minutes} min dopo un errore`, at: now() });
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
      const run = event.attempt <= 2 || !runs.has(sessionID) ? { failures: 0 } : runs.get(sessionID);
      runs.set(sessionID, run);
      run.failures += 1;
      const list = await cascade(agent, info), last = used.get(sessionID);
      const account = list.some((e) => e.account && same(e.ref, failing)) ? last?.providerID === failing.providerID ? last.account : await activeAccount(failing.providerID) : null;
      const entry = find(list, failing, account), failed = entry ?? { ref: failing, account };
      // Trying again only helps with passing errors, and not when the provider asks for a long wait.
      const wait = Math.max(event.decision.delay || 0, event.error.retryAfterMs || 0);
      if (isTransient(event.error) && event.decision.retry && wait <= MAX_RETRY_WAIT_MS && run.failures < (entry?.maxAttempts ?? 1)) return null;
      cooldown.set(place(failed), failing.id, Math.max(entry?.cooldownSec ?? 300, Math.ceil((event.error.retryAfterMs || 0) / 1000)), now());
      const next = list.find((e) => e !== entry && !(same(e.ref, failing) && e.account === failed.account) && !cooling(e));
      if (!next) return null;
      await activate(next);
      if (!same(next.ref, selected)) await ctx.session.switchModel({ sessionID, model: { ...next.ref } });
      event.decision = { retry: true, delay: 0 };
      run.failures = 0;
      if (!await ctx.storage.get(`fallback-from/${sessionID}`)) await ctx.storage.set(`fallback-from/${sessionID}`, failing);
      return record({ sessionID, agent: agent.name, from: title(failed), to: title(next), reason, at: now() });
    },
  };
}

export async function readFallbacks(storage, sessionIDs) {
  const lists = await Promise.all(sessionIDs.map((id) => storage.get(`fallback-log/${id}`)));
  return lists.flatMap((l) => l || []).sort((a, b) => a.at - b.at);
}
