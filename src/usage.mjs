// Used/total limits of the accounts connected in OpenCode. Credentials are only
// read through OpenCode's plugin API and sent to their own provider; what leaves
// this module is numbers. A missing total stays missing: no percentage is made up.
import { GATEWAY_METHODS } from "./gateway-bridge.mjs";

export const DEFAULT_THRESHOLDS = { warn: 70, high: 90 };
export const USAGE_COLORS = { ok: "#22c55e", warn: "#facc15", high: "#fb923c", full: "#f87171", none: "#94a3b8" };
const TTL_MS = 5 * 60_000, FORCED_TTL_MS = 30_000;

/** Contract between the server plugin and its two readers, the TUI and the Web page. */
export const UsageRpc = {
  id: "60stech.mpo",
  methods: { usage: { input: {}, output: { type: "object" } }, fallbacks: { input: {}, output: { type: "object" } }, advice: { input: {}, output: { type: "object" } }, ...GATEWAY_METHODS },
  events: { fallback: { schema: { type: "object" } }, advice: { schema: { type: "object" } }, showUsage: { schema: { type: "object", properties: { sessionID: { type: "string" }, view: { type: "string", enum: ["session", "all", "days", "costs", "models", "tips", "version"] }, version: { type: "string" }, days: { type: "number" }, candidates: { type: "array" } }, required: ["sessionID"] } } },
};

const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
const meter = (label, used, limit, unit, resetsAt = null) => ({ label, used, limit, unit, percent: limit > 0 ? Math.max(0, used / limit * 100) : null, limited: limit > 0 && used >= limit, resetsAt });
const nextUtcMidnight = (now) => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); };

const DAY_MS = 86400e3;
const nextMonth = (now) => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };
/** End of the cap's current window: UTC days, Monday-Sunday weeks, calendar months; null when it never resets. */
const openRouterReset = (reset, now) => reset === "daily" ? nextUtcMidnight(now) : reset === "weekly" ? nextUtcMidnight(now) + DAY_MS * (6 - (new Date(now).getUTCDay() + 6) % 7) : reset === "monthly" ? nextMonth(now) : null;

export function parseOpenRouter(data, now = Date.now()) {
  const meters = [], limit = num(data.limit), left = num(data.limit_remaining), free = data.free_model_daily_requests;
  if (limit !== null && left !== null) meters.push(meter("Limite di spesa", Math.max(0, limit - left), limit, "usd", openRouterReset(data.limit_reset, now)));
  else meters.push({ ...meter("Spesa del mese", num(data.usage_monthly) ?? 0, null, "usd"), note: "nessun limite sulla chiave" });
  if (num(free?.limit) > 0) meters.push(meter("Modelli gratuiti, oggi", num(free.used) ?? free.limit - free.remaining, free.limit, "richieste", nextUtcMidnight(now)));
  return meters;
}

export function parseCopilot(data) {
  const reset = Date.parse(data.quota_reset_date_utc || data.quota_reset_date || "") || null;
  // "completions" is the editor autocomplete: OpenCode does not use it.
  return [["chat", "Chat"], ["premium_interactions", "Premium"]].flatMap(([key, label]) => {
    const q = data.quota_snapshots?.[key];
    if (!q || q.has_quota === false && !q.unlimited) return [];
    if (q.unlimited) return [{ ...meter(label, num(q.credits_used) ?? 0, null, "crediti", reset), note: "illimitato" }];
    const limit = num(q.entitlement), left = num(q.quota_remaining) ?? num(q.remaining);
    return limit > 0 && left !== null ? [meter(label, Math.max(0, limit - left), limit, "crediti", reset)] : [];
  });
}

/** info: `data` of OpenCode's experimental usage limits. Only Go subscribers and capped workspaces have any. */
export function parseOpenCode(info) {
  const go = [["rolling", "Go, finestra breve"], ["weekly", "Go, settimana"], ["monthly", "Go, mese"]]
    .filter(([k]) => num(info?.go?.[k]?.percent) !== null)
    .map(([k, label]) => ({ label, used: null, limit: null, unit: "%", percent: info.go[k].percent, limited: !!info.go[k].limited, resetsAt: num(info.go[k].resetsAt) }));
  return [...go, ...(info?.budgets || []).filter((b) => num(b.limit) > 0).map((b) => meter("Budget del mese", num(b.spent) ?? 0, b.limit, "usd", num(b.resetsAt)))];
}
export const openCodeProvider = (info) => { const meters = parseOpenCode(info); return { id: "opencode", label: "OpenCode", meters, ...(meters.length ? {} : { note: "nessun limite comunicato" }) }; };

const SOURCES = [
  { id: "openrouter", label: "OpenRouter", url: "https://openrouter.ai/api/v1/key", token: (c) => c.key, parse: (j, now) => parseOpenRouter(j.data || {}, now) },
  // Same address and token OpenCode itself uses at sign-in; GitHub does not document it.
  { id: "github-copilot", label: "GitHub Copilot", url: "https://api.github.com/copilot_internal/user", token: (c) => c.refresh, parse: parseCopilot },
];

/** local: { [provider]: async () => [{ account, meters }] }, for limits read from a program on this computer. integration: OpenCode's `ctx.integration`. One entry per connected account. Results are cached; `force` still waits 30s between requests. */
export function createUsageReader({ integration, fetchImpl = fetch, now = Date.now, local = {} }) {
  let cached = null, pending = null, accounts = "";
  const key = (id, connections) => (connections || []).map((c) => `${id}/${c.id ?? c.name}/${c.label ?? ""}`);
  const connected = () => Promise.all([others(), ...SOURCES.map(async (s) => key(s.id, (await integration.get({ integrationID: s.id })).data?.connections))])
    .then(([rest, ...l]) => [...l.flat(), ...rest.flatMap((i) => key(i.id, i.connections))].join("\n")).catch(() => accounts);
  // Accounts of providers whose limits MPO cannot read: they get a row anyway. OpenCode's own is read by the callers.
  const others = async () => (integration.list ? (await integration.list()).data || [] : []).filter((i) => i.id !== "opencode" && !SOURCES.some((s) => s.id === i.id))
    .map((i) => ({ ...i, connections: (i.connections || []).filter((c) => c.type === "credential") })).filter((i) => i.connections.length);
  const readOthers = async () => (await Promise.all((await others()).map(async (i) => {
    const own = await local[i.id]?.().catch(() => null), label = i.name || i.id, note = i.id === "claude-agent" ? "limiti visibili con /usage in Claude Code" : "limiti non leggibili da MPO";
    return (own || i.connections.map((c) => ({ account: i.connections.length > 1 ? c.label || "" : "", meters: [] })))
      .map(({ account, meters }) => ({ id: i.id, label: account ? `${label} (${account})` : label, account, meters, note: meters.length ? "" : note }));
  }))).flat();
  const readAll = async (source) => {
    const connections = (await integration.get({ integrationID: source.id })).data?.connections || [];
    return Promise.all(connections.map((c) => read(source, c, connections.length > 1 ? c.label || c.name : "")));
  };
  // Every provider's accounts, not only those with readable limits. The active one comes first.
  const readAccounts = async () => {
    const all = integration.list ? (await integration.list()).data || [] : [];
    return Object.fromEntries(all.map((i) => [i.id, (i.connections || []).filter((c) => c.type === "credential").map((c) => c.label)]).filter(([, l]) => l.length));
  };
  const read = async (source, connection, account) => {
    const base = { id: source.id, label: account ? `${source.label} (${account})` : source.label, account, meters: [] };
    try {
      const credential = await integration.connection.resolve(connection), token = credential && source.token(credential);
      if (!token) return { ...base, note: "limiti non leggibili con questo tipo di accesso" };
      const r = await fetchImpl(source.url, { headers: { authorization: `Bearer ${token}`, accept: "application/json", "user-agent": "multiprovider-orchestrator" }, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) return { ...base, note: `limiti non disponibili (HTTP ${r.status})` };
      const meters = source.parse(await r.json(), now());
      return meters.length ? { ...base, meters } : { ...base, note: "nessun limite comunicato" };
    } catch { return { ...base, note: "limiti non disponibili ora" }; }
  };
  /** Accounts whose every limit was used up at the last reading and has not been reset since. Never asks the provider. */
  const exhausted = (id) => (cached?.providers || []).filter((p) => p.id === id && p.account && p.meters.length && p.meters.every((m) => m.limited && !(m.resetsAt && m.resetsAt <= now()))).map((p) => p.account);
  return Object.assign(async ({ force = false } = {}) => {
    // An account connected or removed in the meantime makes the cached rows wrong, however recent.
    const current = await connected();
    if (current !== accounts) { accounts = current; cached = pending = null; }
    if (cached && now() - cached.fetchedAt < (force ? FORCED_TTL_MS : TTL_MS)) return cached;
    if (pending) return pending;
    const run = Promise.all([readAccounts().catch(() => ({})), ...SOURCES.map((s) => readAll(s).catch(() => [])), readOthers().catch(() => [])]).then(([names, ...list]) => {
      const result = { fetchedAt: now(), providers: list.flat(), accounts: names };
      if (pending === run) cached = result;
      return result;
    }).finally(() => { if (pending === run) pending = null; });
    return pending = run;
  }, { exhausted });
}

/** The meter closest to its limit: the one worth a single line. */
export const mainMeter = (provider) => provider.meters.reduce((a, b) => !a || (b.limited ? 101 : b.percent ?? -1) > (a.limited ? 101 : a.percent ?? -1) ? b : a, null);
export function usageLevel(m, { warn, high } = DEFAULT_THRESHOLDS) {
  if (m.limited || m.percent >= 100) return "full";
  if (m.percent === null) return "none";
  return m.percent >= high ? "high" : m.percent >= warn ? "warn" : "ok";
}
export const usageBar = (percent, width = 10) => { const n = Math.min(width, percent > 0 ? Math.max(1, Math.round(percent / 100 * width)) : 0); return "█".repeat(n) + "░".repeat(width - n); };
const amount = (v, unit) => unit === "usd" ? `$${v.toFixed(2).replace(".", ",")}` : String(Math.round(v * 10) / 10).replace(".", ",");
export function formatReset(at, now = Date.now()) {
  if (!at || at <= now) return "";
  const min = Math.ceil((at - now) / 60_000);
  return `si azzera tra ${min < 60 ? `${min}min` : min < 48 * 60 ? `${Math.round(min / 60)}h` : `${Math.round(min / 1440)}g`}`;
}
/** For the status bar, where each account has one narrow line: "14/200 ↻ 32h". */
export function formatUsageShort(m, now) {
  const value = m.used === null ? "" : m.limit ? m.unit === "usd" ? `${amount(m.used, "usd")}/${amount(m.limit, "usd")}` : `${Math.round(m.used)}/${Math.round(m.limit)}` : `${amount(m.used, m.unit)} ${m.note || "limite n/d"}`;
  return [value, formatReset(m.resetsAt, now).replace("si azzera tra ", "↻ ")].filter(Boolean).join(" ");
}
export function formatUsage(m, now) {
  const value = m.used === null ? "" : m.limit ? `${amount(m.used, m.unit)} / ${amount(m.limit, m.unit)}${m.unit === "usd" ? "" : " " + m.unit}` : `${amount(m.used, m.unit)}${m.unit === "usd" ? "" : " " + m.unit}`;
  return [value, m.note, formatReset(m.resetsAt, now)].filter(Boolean).join(" · ");
}
