// More than one Claude account in OpenCode: each has its own Claude Code folder, named in OpenCode's configuration.
// The user signs in with Claude Code itself; MPO never sees or copies the credentials.
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { backupFile } from "./setup.mjs";

const FAMILIES = ["opus", "sonnet", "haiku", "fable"];
const title = (id) => id.replace(/^claude-/, "").replace(/-\d{8}$/, "").replace(/-(\d+)(?:-(\d+))?$/, (_, a, b) => ` ${a}${b ? `.${b}` : ""}`).replace(/^./, (c) => c.toUpperCase());
export const MAIN = "~/.claude";
export const validName = (name) => /^[a-z0-9][a-z0-9-]{0,19}$/.test(name || "");
export const folderOf = (name) => `~/.mpo-claude-${name}`;
/** "01", "02"…: the first number no account and no other folder uses. */
export function nextName(accounts, taken = (dir) => existsSync(absolute(dir))) {
  for (let n = 1; ; n++) { const name = String(n).padStart(2, "0"); if (!accounts.some((a) => a.dir === folderOf(name)) && !taken(folderOf(name))) return name; }
}
export const absolute = (dir, home = homedir()) => dir.replace(/^~(?=[\\/]|$)/, home);

export function openCodeConfigFile({ home = homedir(), env = process.env } = {}) {
  const dir = join(env.XDG_CONFIG_HOME || join(home, ".config"), "opencode");
  return ["opencode.jsonc", "opencode.json"].map((f) => join(dir, f)).find((f) => existsSync(f)) || join(dir, "opencode.json");
}
/** null when the file has comments or other JSONC syntax: rewriting it would lose them. */
export function readOpenCodeConfig(file) {
  if (!existsSync(file)) return {};
  try { return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "") || "{}"); } catch { return null; }
}

const list = (v) => v === undefined ? [] : [v].flat();
/** The accounts named in the configuration, the main one first: [{ name, dir, models, rotates }]. */
export function accountsIn(config) {
  const provider = config?.providers?.["claude-agent"], shared = list(provider?.settings?.configDir), found = new Map();
  const add = (dir) => found.get(dir) || found.set(dir, { name: /[\\/]\.(?:mpo-)?claude-([^\\/]+)[\\/]?$/.exec(dir)?.[1] || (/[\\/]\.claude[\\/]?$/.test(dir) ? "principale" : dir.split(/[\\/]/).filter(Boolean).at(-1)), dir, models: [], rotates: false }).get(dir);
  if (!shared.length) add(MAIN);
  for (const dir of shared) add(dir).rotates = shared.length > 1;
  for (const [id, m] of Object.entries(provider?.models || {})) for (const dir of list(m?.settings?.configDir)) add(dir).models.push(id);
  return [...found.values()];
}

/** ids: the main account's models. rotate: OpenCode goes to the next account at the limit. Otherwise the account gets its own models, to be placed by hand. */
export function addAccount(config, name, { rotate = false, ids = FAMILIES, labels = {} } = {}) {
  if (!validName(name)) throw new Error("Nome non valido: usa lettere minuscole, numeri e trattini, al massimo 20 caratteri");
  const dir = folderOf(name), provider = config.providers?.["claude-agent"] || {}, next = { ...provider };
  if (rotate) next.settings = { ...provider.settings, configDir: [...new Set([...(list(provider.settings?.configDir).length ? list(provider.settings.configDir) : [MAIN]), dir])] };
  else {
    const models = Object.fromEntries((ids.length ? ids : FAMILIES).map((id) => [`${id}-${name}`, { modelID: id, name: `${labels[id] || `Claude ${title(id)}`} (${name})`, settings: { configDir: dir } }]));
    const taken = Object.keys(models).find((id) => provider.models?.[id] && provider.models[id].settings?.configDir !== dir);
    if (taken) throw new Error(`Il modello ${taken} esiste già nella configurazione di OpenCode: scegli un altro nome`);
    next.models = { ...provider.models, ...models };
  }
  return { ...config, providers: { ...config.providers, "claude-agent": next } };
}
/** Takes the account out of the configuration. Its folder and its sign-in stay. */
export function removeAccount(config, name) {
  const dir = folderOf(name), provider = config.providers?.["claude-agent"], account = accountsIn(config).find((a) => a.dir === dir);
  if (!provider || !account) throw new Error(`Account ${name} non trovato: vedi mpo claude list`);
  const { settings = {}, models = {}, ...rest } = provider, dirs = list(settings.configDir).filter((d) => d !== dir), { configDir, ...others } = settings;
  const kept = Object.fromEntries(Object.entries(models).filter(([id]) => !account.models.includes(id)));
  const nextSettings = dirs.length && !(dirs.length === 1 && dirs[0] === MAIN) ? { ...others, configDir: Array.isArray(configDir) ? dirs : dirs[0] } : others;
  const next = { ...rest, ...(Object.keys(nextSettings).length ? { settings: nextSettings } : {}), ...(Object.keys(kept).length ? { models: kept } : {}) };
  const { "claude-agent": _, ...providers } = config.providers, all = Object.keys(next).length ? { ...providers, "claude-agent": next } : providers, { providers: __, ...root } = config;
  return { config: Object.keys(all).length ? { ...root, providers: all } : root, models: account.models };
}
export function saveOpenCodeConfig(config, file) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const backup = backupFile(file, join(dirname(file), ".mpo-backups"));
  writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
  return backup;
}

/** A folder that exists but was not made by Claude Code belongs to something else. */
export function foreignFolder(dir) {
  const path = absolute(dir);
  if (!existsSync(path)) return false;
  const files = readdirSync(path);
  return files.length > 0 && !files.some((f) => [".credentials.json", ".claude.json"].includes(f));
}

/** Runs Claude Code on one account. Keys in the environment would win over the account's own sign-in. */
export function claudeCommand(args, dir = MAIN, { platform = process.platform, home = homedir() } = {}) {
  const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, CLAUDE_CODE_OAUTH_TOKEN, ...env } = process.env, path = process.env.OPENCODE_CLAUDE_PATH;
  // The main folder is Claude Code's default: naming it would make it look for its settings elsewhere.
  if (dir !== MAIN) env.CLAUDE_CONFIG_DIR = absolute(dir);
  // The official installer puts it here, a folder that services on Linux often do not have in their PATH.
  if (platform !== "win32") env.PATH = [env.PATH, `${home}/.local/bin`].filter(Boolean).join(":");
  // On Windows `claude` may be a .cmd, which needs the shell: every argument here is fixed.
  const shell = platform === "win32" && !path;
  return shell ? { file: ["claude", ...args].join(" "), args: [], options: { shell, env, windowsHide: true } } : { file: path || "claude", args, options: { env, windowsHide: true } };
}
export function login(dir) {
  const c = claudeCommand(["auth", "login"], dir);
  return new Promise((resolve, reject) => spawn(c.file, c.args, { ...c.options, windowsHide: false, stdio: "inherit" }).on("error", reject).on("close", resolve));
}
export function status(dir) {
  const c = claudeCommand(["auth", "status"], dir);
  // Not signed in is an answer too, given with a non-zero exit code.
  return new Promise((resolve) => execFile(c.file, c.args, { ...c.options, timeout: 20_000 }, (error, stdout) => { try { resolve(JSON.parse(stdout)); } catch { resolve({ loggedIn: false, missing: Boolean(error) }); } }));
}
/** A server reached over SSH, or Linux without a desktop: the link has to be opened elsewhere. */
export const noBrowser = (env = process.env, platform = process.platform) => Boolean(env.SSH_CONNECTION || env.SSH_TTY || platform === "linux" && !env.DISPLAY && !env.WAYLAND_DISPLAY);
/** "" when Claude Code does not say. expired: the sign-in has to be repeated. */
export function expiry(status, now = Date.now()) {
  const v = status?.loginExpiresAt, at = typeof v === "number" ? (v < 1e12 ? v * 1000 : v) : Date.parse(v || "");
  return Number.isFinite(at) ? { at, expired: at <= now, soon: at > now && at - now < 3 * 86_400_000, text: new Date(at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) } : "";
}
export const sameAccount = (a, b) => Boolean(a?.loggedIn && b?.loggedIn && a.email && a.email === b.email && a.orgId === b.orgId);
