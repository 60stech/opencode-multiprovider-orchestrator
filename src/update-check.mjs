// Update check against npm registry. Cached 24h in memory; opt-out MPO_NO_UPDATE_CHECK=1.
export const PACKAGE_NAME = "@60stech/opencode-multiprovider-orchestrator";
export const CURRENT_VERSION = "0.1.6";
let cache = null;
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i]||0) !== (pb[i]||0)) return (pa[i]||0) - (pb[i]||0); }
  return 0;
}
export async function checkForUpdate({ fetchImpl = fetch, current = CURRENT_VERSION, env = process.env, now = Date.now(), force = false } = {}) {
  if (env.MPO_NO_UPDATE_CHECK === "1") return { ok: true, current, latest: current, updateAvailable: false, skipped: true };
  if (!force && cache && now - cache.at < 24*60*60*1000) return cache.result;
  try {
    const r = await fetchImpl(`https://registry.npmjs.org/${encodeURIComponent(PACKAGE_NAME)}`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`npm HTTP ${r.status}`);
    const latest = (await r.json())?.["dist-tags"]?.latest;
    const result = { ok: true, current, latest, updateAvailable: !!latest && compareVersions(latest, current) > 0,
      updateCommand: `opencode plugin update ${PACKAGE_NAME}`, reloadCommand: "opencode reload" };
    cache = { at: now, result }; return result;
  } catch (e) { return { ok: false, current, latest: null, updateAvailable: false, error: e.message }; }
}
export function updateMessage(u) {
  return u?.updateAvailable ? `Nuova versione MultiProvider Orchestrator ${u.latest} disponibile (hai ${u.current}). Aggiorna con: ${u.updateCommand} && ${u.reloadCommand}` : "";
}
