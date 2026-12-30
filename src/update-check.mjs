// Update check against npm registry. Triggered on every session open, but
// network check at most once per hour: persistent cache file + memory cache.
// Opt-out MPO_NO_UPDATE_CHECK=1.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
const cacheFile = () => join(homedir(), ".cache", "opencode-multiprovider-orchestrator", "update-check.json");
export const PACKAGE_NAME = "@60stech/opencode-multiprovider-orchestrator";
export const CURRENT_VERSION = "0.1.26";
let cache = null;
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i]||0) !== (pb[i]||0)) return (pa[i]||0) - (pb[i]||0); }
  return 0;
}
export async function checkForUpdate({ fetchImpl = fetch, current = CURRENT_VERSION, env = process.env, now = Date.now(), force = false } = {}) {
  if (env.MPO_NO_UPDATE_CHECK === "1") return { ok: true, current, latest: current, updateAvailable: false, skipped: true };
  if (!force && cache && now - cache.at < 60*60*1000) return { ...cache.result, current, updateAvailable: !!cache.result.latest && compareVersions(cache.result.latest, current) > 0 };
  if (!force) {
    try {
      const saved = JSON.parse(await readFile(cacheFile(), "utf8"));
      if (saved?.result && now - saved.at < 60*60*1000) { cache = saved; return { ...saved.result, current, updateAvailable: !!saved.result.latest && compareVersions(saved.result.latest, current) > 0 }; }
    } catch {}
  }
  try {
    const r = await fetchImpl(`https://registry.npmjs.org/${encodeURIComponent(PACKAGE_NAME)}`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`npm HTTP ${r.status}`);
    const latest = (await r.json())?.["dist-tags"]?.latest;
    const result = { ok: true, current, latest, updateAvailable: !!latest && compareVersions(latest, current) > 0,
      updateCommand: `opencode plugin update ${PACKAGE_NAME}`, reloadCommand: "opencode reload" };
    cache = { at: now, result };
    try { await mkdir(dirname(cacheFile()), { recursive: true }); await writeFile(cacheFile(), JSON.stringify(cache), "utf8"); } catch {}
    return result;
  } catch (e) { return { ok: false, current, latest: null, updateAvailable: false, error: e.message }; }
}
export function updateMessage(u) {
  return u?.updateAvailable ? `Nuova versione MultiProvider Orchestrator ${u.latest} disponibile (hai ${u.current}). Aggiorna con: ${u.updateCommand} && ${u.reloadCommand}` : "";
}
