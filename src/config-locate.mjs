// Finds the configuration that applies to an OpenCode location.
// OpenCode V2 runs as one background service, so process.cwd() is the folder the
// service was started from, NOT the open project: always use ctx.location.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const CONFIG_FILE = "multiprovider-orchestrator.json";

const same = (a, b) => process.platform === "win32" ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);

/** The global configuration lives in the user home; a project one in the project folder. */
export function configTargets(directory = process.cwd(), { home = homedir() } = {}) {
  const global = join(resolve(home), CONFIG_FILE);
  return { global, project: same(directory, home) ? null : join(resolve(directory), CONFIG_FILE) };
}

/** Order: open folder, project root, then the global config inherited by projects without their own. */
export function locateConfig(location, { home = homedir() } = {}) {
  const local = [location?.directory, location?.project?.directory].filter(Boolean).map(d => resolve(d)).filter(d => !same(d, home));
  for (const directory of [...new Set([...local, resolve(home)])]) {
    const file = join(directory, CONFIG_FILE);
    if (!existsSync(file)) continue;
    const scope = local.includes(directory) ? "project" : "global";
    try { return { directory, file, scope, config: JSON.parse(readFileSync(file, "utf8")) }; }
    // A broken file is reported, never silently replaced by another configuration.
    catch (e) { return { directory, file, scope, config: null, error: e.message }; }
  }
  return null;
}
