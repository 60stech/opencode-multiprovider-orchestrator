// API-key storage. Values never enter config, logs or return objects.
// Windows: user environment variable (registry via setx).
// Linux/macOS: ~/.config/opencode-multiprovider-orchestrator/credentials.env (0600),
// sourced once from ~/.profile (and ~/.zshrc on macOS). Current process env updated too.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { appendFile, chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
const execFileP = promisify(execFile);
import { opencodeExec } from "./opencode-command.mjs";
const ENV_RE = /^[A-Z][A-Z0-9_]*$/;
export function apiKeyStorageDescription(platform = process.platform) {
  if (platform === "win32") return "variabile ambiente utente Windows";
  if (platform === "darwin") return "~/.config/opencode-multiprovider-orchestrator/credentials.env (0600), caricata da ~/.profile e ~/.zshrc";
  return "~/.config/opencode-multiprovider-orchestrator/credentials.env (0600), caricata da ~/.profile";
}
function shellQuote(v) { return `'${String(v).replace(/'/g, `'\\''`)}'`; }
export async function saveApiKey(envVar, value, { platform = process.platform, home = homedir(), execImpl = execFileP, env = process.env } = {}) {
  if (!ENV_RE.test(envVar || "")) throw new Error("Nome variabile ambiente non valido");
  if (!value || /[\r\n\0]/.test(value)) throw new Error("API key vuota o non valida");
  env[envVar] = value;
  if (platform === "win32") {
    await execImpl("setx", [envVar, value], { timeout: 15000 });
    return { ok: true, envVar, storage: apiKeyStorageDescription(platform), restartTerminal: true };
  }
  const dir = join(home, ".config", "opencode-multiprovider-orchestrator");
  const file = join(dir, "credentials.env");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  let lines = [];
  try { lines = (await readFile(file, "utf8")).split(/\r?\n/).filter(l => l && !l.startsWith(`export ${envVar}=`)); } catch {}
  lines.push(`export ${envVar}=${shellQuote(value)}`);
  await writeFile(file, lines.join("\n") + "\n", { mode: 0o600 });
  await chmod(file, 0o600);
  const snippet = `\n# MultiProvider Orchestrator API keys\n[ -f "$HOME/.config/opencode-multiprovider-orchestrator/credentials.env" ] && . "$HOME/.config/opencode-multiprovider-orchestrator/credentials.env"\n`;
  for (const profile of [join(home, ".profile"), ...(platform === "darwin" ? [join(home, ".zshrc")] : [])]) {
    let current = ""; try { current = await readFile(profile, "utf8"); } catch {}
    if (!current.includes("opencode-multiprovider-orchestrator/credentials.env")) await appendFile(profile, snippet);
  }
  return { ok: true, envVar, storage: apiKeyStorageDescription(platform), restartTerminal: true };
}
export async function promptMasked(question, { input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY) return "";
  output.write(question);
  input.setRawMode(true); input.resume(); input.setEncoding("utf8");
  return await new Promise(resolve => {
    let value = "";
    const onData = chunk => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") { cleanup(); output.write("\n"); resolve(value); return; }
        if (ch === "\u0003") { cleanup(); output.write("\n"); resolve(""); return; }
        if (ch === "\u007f" || ch === "\b") { if (value) { value = value.slice(0, -1); output.write("\b \b"); } }
        else if (ch >= " ") { value += ch; output.write("*"); }
      }
    };
    const cleanup = () => { input.off("data", onData); input.setRawMode(false); input.pause(); };
    input.on("data", onData);
  });
}

export function parseOpenCodeAuthList(text) {
  const ids = new Set();
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.trim().match(/^([a-z0-9][a-z0-9_-]*)\b/i);
    if (m && !/^(no|authenticated|integrations|provider|name)$/i.test(m[1])) ids.add(m[1].toLowerCase()); if (/github\s*copilot/i.test(line)) ids.add("github-copilot"); if (/openrouter/i.test(line)) ids.add("openrouter");
  }
  return ids;
}
export async function detectOpenCodeConnectedProviders({ execImpl = execFileP } = {}) {
  try {
    const cmd = opencodeExec(["auth", "list"]);
    const { stdout } = await execImpl(cmd.file, cmd.args, { timeout: 15000, windowsHide: true });
    return parseOpenCodeAuthList(stdout);
  } catch { return new Set(); }
}
