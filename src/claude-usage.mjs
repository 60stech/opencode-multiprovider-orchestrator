// Limits of the Claude plan, asked to Claude Code itself with its `/usage` command: no model is called and
// its credentials are never read. The answer is text, so anything not recognised is simply not shown.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { accountsIn, claudeCommand, openCodeConfigFile, readOpenCodeConfig } from "./claude-accounts.mjs";

const TTL_MS = 5 * 60_000, RETRY_MS = 60_000;
const ARGS = ["-p", "/usage", "--output-format", "json", "--no-session-persistence", "--safe-mode"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "Dec 31, 2pm" or "Jan 1, 2027, 9:30am" in a time zone → ms, or null. */
export function parseReset(text, zone, now = Date.now()) {
  const m = /^([a-z]{3})[a-z]* (\d{1,2})(?:, (\d{4}))?(?:,| at)? (\d{1,2})(?::(\d{2}))?\s*([ap]m)$/i.exec((text || "").trim()), month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (month < 0) return null;
  const at = (year) => {
    const wall = Date.UTC(year, month, +m[2], +m[4] % 12 + (/pm/i.test(m[6]) ? 12 : 0), +(m[5] || 0));
    const format = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
    const offset = (t) => { const p = Object.fromEntries(format.formatToParts(t).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; };
    return wall - offset(wall - offset(wall));
  };
  try {
    const year = new Date(now).getUTCFullYear(), first = at(m[3] ? +m[3] : year);
    return !m[3] && first < now - 86_400_000 ? at(year + 1) : first;
  } catch { return null; }
}

export function parseClaudeUsage(text, now = Date.now()) {
  return [...String(text || "").matchAll(/^Current (session|week)(?: \(([^)]+)\))?: (\d+(?:\.\d+)?)% used(?:.*?\bresets (.+?) \(([^)]+)\))?/gm)].map(([, kind, model, percent, reset, zone]) => ({
    label: kind === "session" ? "Sessione di 5 ore" : !model || model === "all models" ? "Settimana" : `Settimana, solo ${model}`,
    used: null, limit: null, unit: "%", percent: +percent, limited: +percent >= 100, resetsAt: parseReset(reset, zone, now),
  }));
}

function ask(dir) {
  const c = claudeCommand(ARGS, dir);
  return new Promise((resolve, reject) => {
    const child = execFile(c.file, c.args, { ...c.options, timeout: 20_000, cwd: homedir(), maxBuffer: 2e6 }, (error, stdout) => error ? reject(error) : resolve(stdout));
    child.stdin?.end();
  });
}

/** Returns the meters, [] when unknown. A failed reading keeps the last good one until its limits are reset. */
export function createClaudeUsage({ run = ask, now = Date.now } = {}) {
  let last = [], next = 0, pending = null, off = false;
  const fresh = () => last.filter((m) => !m.resetsAt || m.resetsAt > now());
  return async () => {
    if (off || now() < next) return fresh();
    return pending ??= (async () => {
      try {
        const out = JSON.parse(await run()), r = Array.isArray(out) ? out.at(-1) : out;
        // A version that sends the command to a model would spend tokens at every reading: never ask again.
        if (r.num_turns > 0 || r.total_cost_usd > 0) { off = true; return fresh(); }
        const meters = parseClaudeUsage(r.result, now());
        if (meters.length) last = meters;
        next = now() + (meters.length ? TTL_MS : RETRY_MS);
      } catch { next = now() + RETRY_MS; }
      return fresh();
    })().finally(() => { pending = null; });
  };
}
const readers = new Map();
/** One entry per account in OpenCode's configuration; the readers are shared by every open folder. */
export async function claudeUsage({ accounts = accountsIn(readOpenCodeConfig(openCodeConfigFile())), create = (dir) => createClaudeUsage({ run: () => ask(dir) }) } = {}) {
  return Promise.all(accounts.map(async ({ name, dir }) => {
    if (!readers.has(dir)) readers.set(dir, create(dir));
    return { account: accounts.length > 1 ? name : "", meters: await readers.get(dir)() };
  }));
}
