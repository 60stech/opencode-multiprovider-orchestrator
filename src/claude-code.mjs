// Claude Agent is an integrated OpenCode provider (not a separate Anthropic plugin).
// Claude Code is only its local prerequisite. Detection + guided prerequisite install
// and OpenCode upgrade, always with explicit consent.
// Never asks for/stores passwords or tokens. Login is done by the user in the browser
// via `claude auth login`. Logs contain command/version/status only, never credentials.
import { execFile, spawn } from "node:child_process";
import { claudeCommand } from "./claude-accounts.mjs";
import { promisify } from "node:util";
const execFileP = promisify(execFile);
import { opencodeCommand, opencodeExec } from "./opencode-command.mjs";

export const CLAUDE_CODE_DOCS = "https://code.claude.com/docs/en/setup.md";

export function officialInstallPlan(platform = process.platform) {
  if (platform === "win32") return {
    platform, shell: "Windows PowerShell",
    displayCommand: "irm https://claude.ai/install.ps1 | iex",
    file: "powershell.exe",
    args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "irm https://claude.ai/install.ps1 | iex"],
    manualCommand: "irm https://claude.ai/install.ps1 | iex",
    docsUrl: CLAUDE_CODE_DOCS,
  };
  return {
    platform, shell: platform === "darwin" ? "macOS terminal" : "Linux/WSL terminal",
    displayCommand: "curl -fsSL https://claude.ai/install.sh | bash",
    file: "bash",
    args: ["-lc", "curl -fsSL https://claude.ai/install.sh | bash"],
    manualCommand: "curl -fsSL https://claude.ai/install.sh | bash",
    docsUrl: CLAUDE_CODE_DOCS,
  };
}

export function uninstallInstructions(platform = process.platform) {
  // Official native-install removal only; we never auto-uninstall.
  if (platform === "win32") return [
    'Remove-Item -Path "$env:USERPROFILE\\.local\\bin\\claude.exe" -Force',
    'Remove-Item -Path "$env:USERPROFILE\\.local\\share\\claude" -Recurse -Force',
    `Official instructions: ${CLAUDE_CODE_DOCS}#uninstall-claude-code`,
  ];
  return [
    "rm -f ~/.local/bin/claude",
    "rm -rf ~/.local/share/claude",
    `Official instructions: ${CLAUDE_CODE_DOCS}#uninstall-claude-code`,
  ];
}

async function defaultRunner(file, args, opts = {}) {
  const c = file === "opencode.cmd" ? opencodeExec(args) : file === "claude" ? claudeCommand(args) : { file, args }; const { stdout, stderr } = await execFileP(c.file, c.args, { ...c.options, timeout: opts.timeout || 30000, windowsHide: true });
  return { ok: true, stdout: String(stdout || "").trim(), stderr: String(stderr || "").trim() };
}
function shellRunner(file, args, { onLine } = {}) {
  return new Promise((resolve) => {
    const child = spawn(file, args, { windowsHide: true });
    let stdout = "", stderr = "";
    const collect = (buf, isErr) => {
      const text = buf.toString();
      if (isErr) stderr += text; else stdout += text;
      for (const line of text.split(/\r?\n/).filter(Boolean)) onLine?.(sanitizeLogLine(line));
    };
    child.stdout?.on("data", b => collect(b, false));
    child.stderr?.on("data", b => collect(b, true));
    child.on("error", e => resolve({ ok: false, stdout: stdout.trim(), stderr: stderr.trim(), error: e.code || e.message }));
    child.on("close", code => resolve({ ok: code === 0, code, stdout: stdout.trim(), stderr: stderr.trim() }));
  });
}
export function sanitizeLogLine(line = "") {
  return String(line)
    .replace(/(sk-ant-[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]+)/g, "[redacted]")
    .slice(0, 500);
}

export async function detectClaudeCode({ runner, mock = false, mockMissing = false } = {}) {
  const plan = officialInstallPlan();
  if (mock) return mockMissing
    ? { installed: false, mock: true, version: null, command: "claude", installPlan: plan }
    : { installed: true, mock: true, version: "mock-claude-code (demo)", command: "claude", installPlan: plan };
  const run = runner || defaultRunner;
  try {
    const r = await run("claude", ["--version"], { timeout: 15000 });
    const version = (r.stdout || "").split("\n")[0].trim();
    return { installed: Boolean(r.ok && version), version: version || null, command: "claude", installPlan: plan };
  } catch (e) {
    return { installed: false, version: null, command: "claude", error: e.code || "not-found", installPlan: plan };
  }
}

/**
 * Install only with explicit consent === true. In mock mode the installer is simulated
 * and never executes anything on the machine.
 */
export async function installClaudeCode({ consent = false, platform = process.platform, runner, mock = false, onLine } = {}) {
  const plan = officialInstallPlan(platform);
  if (consent !== true) return { ok: false, installed: false, reason: "consent-required", installPlan: plan, log: [] };
  const log = [`Official command (${plan.shell}): ${plan.displayCommand}`];
  if (mock) {
    log.push("[mock installer] simulated download/install — nothing executed on this machine");
    const detected = await detectClaudeCode({ mock: true, mockMissing: false });
    return { ok: true, installed: true, mock: true, version: detected.version, installPlan: plan, log,
      nextStep: "claude auth login", uninstallInstructions: uninstallInstructions(platform) };
  }
  const run = runner || ((file, args) => shellRunner(file, args, { onLine: line => { log.push(line); onLine?.(line); } }));
  const result = await run(plan.file, plan.args, { timeout: 300000 });
  if (result.stdout) for (const line of result.stdout.split(/\r?\n/).filter(Boolean)) log.push(sanitizeLogLine(line));
  if (result.stderr) for (const line of result.stderr.split(/\r?\n/).filter(Boolean)) log.push(sanitizeLogLine(line));
  if (!result.ok) return { ok: false, installed: false, reason: "installer-failed", code: result.code ?? null, installPlan: plan, log,
    uninstallInstructions: uninstallInstructions(platform) };
  const detected = await detectClaudeCode({ runner: runner && runner !== run ? runner : undefined });
  return { ok: detected.installed, installed: detected.installed, version: detected.version, installPlan: plan, log,
    reason: detected.installed ? undefined : "installed-but-not-on-path",
    nextStep: "claude auth login", uninstallInstructions: uninstallInstructions(platform) };
}

export function claudeAuthGuidance() {
  return [
    "Ora fai tu il login ufficiale nel browser:",
    "  claude auth login",
    "Il wizard non chiede password/token e non li salva.",
    "Poi in OpenCode: /connect → Claude Agent.",
  ];
}


export const CLAUDE_AGENT_MIN_OPENCODE = "2.2.3";
export function parseVersion(text = "") {
  const m = String(text).match(/(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
export function versionAtLeast(version, minimum) {
  const a = parseVersion(version), b = parseVersion(minimum);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] > b[i]; }
  return true;
}
export function openCodeUpgradePlan(opencodeVersion = "") {
  const major = parseVersion(opencodeVersion)?.[0];
  const args = major === 1 ? ["upgrade", "--major"] : ["upgrade"];
  return { file: opencodeCommand(), args, displayCommand: "opencode " + args.join(" "),
    note: major === 1 ? "OpenCode 1.x → 2.x major upgrade" : "Update OpenCode within its current channel" };
}

/**
 * Verify integrated provider presence. `opencode models` listing claude-agent/* means
 * provider present and connected (OpenCode 2.7 takes no provider argument); prerequisite/login errors also prove provider presence.
 * Unknown-provider errors / old version mean provider missing.
 */
export async function detectClaudeAgentProvider({ runner, mock = false, mockScenario = "ready" } = {}) {
  if (mock) {
    const base = { mock: true, providerId: "claude-agent", integrated: true, separatePlugin: false };
    if (mockScenario === "provider-missing") return { ...base, opencodeInstalled: true, opencodeVersion: "2.2.2", providerPresent: false,
      state: "provider-missing-old-opencode", upgradePlan: openCodeUpgradePlan("2.2.2") };
    if (mockScenario === "prerequisite-missing") return { ...base, opencodeInstalled: true, opencodeVersion: "2.6.7", providerPresent: true,
      state: "prerequisite-missing", claudeCode: await detectClaudeCode({ mock: true, mockMissing: true }) };
    return { ...base, opencodeInstalled: true, opencodeVersion: "2.6.7", providerPresent: true, state: "ready",
      models: ["opus", "sonnet", "haiku"], claudeCode: await detectClaudeCode({ mock: true }) };
  }
  const run = runner || defaultRunner;
  let version = null;
  try { const r = await run(opencodeCommand(), ["--version"], { timeout: 15000 }); version = (r.stdout || "").split("\n")[0].trim() || null; }
  catch { return { providerId: "claude-agent", integrated: true, separatePlugin: false, opencodeInstalled: false, opencodeVersion: null,
    providerPresent: false, state: "opencode-missing", upgradePlan: openCodeUpgradePlan("") }; }
  let modelsResult;
  try { modelsResult = await run(opencodeCommand(), ["models"], { timeout: 30000 }); }
  catch (e) { modelsResult = { ok: false, stdout: e.stdout || "", stderr: e.stderr || "", error: e.message }; }
  const text = `${modelsResult.stdout || ""}\n${modelsResult.stderr || ""}\n${modelsResult.error || ""}`;
  const claudeCode = await detectClaudeCode({ runner });
  const models = String(modelsResult.stdout || "").split(/\r?\n/).map(x => x.trim()).filter(x => x.startsWith("claude-agent/")).map(x => x.slice("claude-agent/".length));
  if (modelsResult.ok && models.length) {
    return { providerId: "claude-agent", integrated: true, separatePlugin: false, opencodeInstalled: true, opencodeVersion: version,
      providerPresent: true, state: "ready", models, claudeCode };
  }
  if (/claude code is not installed|not logged in|claude auth login|too old/i.test(text) || versionAtLeast(version, CLAUDE_AGENT_MIN_OPENCODE)) {
    return { providerId: "claude-agent", integrated: true, separatePlugin: false, opencodeInstalled: true, opencodeVersion: version,
      providerPresent: true, state: claudeCode.installed ? "login-required" : "prerequisite-missing", error: sanitizeLogLine(text.trim().split("\n")[0]), claudeCode };
  }
  return { providerId: "claude-agent", integrated: true, separatePlugin: false, opencodeInstalled: true, opencodeVersion: version,
    providerPresent: false, state: "provider-missing-old-opencode", error: sanitizeLogLine(text.trim().split("\n")[0]),
    upgradePlan: openCodeUpgradePlan(version || ""), claudeCode };
}

export async function upgradeOpenCode({ consent = false, opencodeVersion = "", runner, mock = false, onLine } = {}) {
  const plan = openCodeUpgradePlan(opencodeVersion);
  if (consent !== true) return { ok: false, reason: "consent-required", upgradePlan: plan, log: [] };
  const log = [`Official OpenCode command: ${plan.displayCommand}`];
  if (mock) {
    log.push("[mock upgrade] simulated — nothing executed on this machine");
    return { ok: true, mock: true, upgradePlan: plan, log, provider: await detectClaudeAgentProvider({ mock: true, mockScenario: "ready" }) };
  }
  const run = runner || ((file, args) => shellRunner(file, args, { onLine: line => { log.push(line); onLine?.(line); } }));
  const result = await run(plan.file, plan.args, { timeout: 300000 });
  for (const chunk of [result.stdout, result.stderr]) if (chunk) for (const line of chunk.split(/\r?\n/).filter(Boolean)) log.push(sanitizeLogLine(line));
  const provider = await detectClaudeAgentProvider({ runner });
  return { ok: Boolean(result.ok && provider.providerPresent), upgradePlan: plan, log, provider,
    reason: result.ok ? (provider.providerPresent ? undefined : "provider-still-missing") : "upgrade-failed" };
}

export function claudeAgentConnectGuidance() {
  return [
    "Claude Agent è un provider integrato in OpenCode, non un plugin Anthropic separato.",
    "Prerequisito locale: Claude Code installato e login utente:",
    "  claude auth login",
    "Collega il provider integrato:",
    "  opencode auth login claude-agent",
    "oppure in OpenCode: /connect → Claude Agent, poi /models.",
    "Il wizard non chiede password/token e non li salva.",
  ];
}
