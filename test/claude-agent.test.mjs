import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
import { officialInstallPlan, detectClaudeCode, installClaudeCode, detectClaudeAgentProvider, upgradeOpenCode, openCodeUpgradePlan, sanitizeLogLine } from "../src/claude-code.mjs";
import { createConfigServer } from "../src/server.mjs";

test("Claude Agent is integrated OpenCode provider; old OpenCode offers upgrade", async () => {
  const p = await detectClaudeAgentProvider({ mock: true, mockScenario: "provider-missing" });
  assert.equal(p.integrated, true); assert.equal(p.separatePlugin, false);
  assert.equal(p.providerPresent, false); assert.equal(p.state, "provider-missing-old-opencode");
  assert.equal(p.upgradePlan.displayCommand, "opencode upgrade");
  assert.equal(openCodeUpgradePlan("1.19.6").displayCommand, "opencode upgrade --major");
  const noConsent = await upgradeOpenCode({ consent: false, mock: true });
  assert.equal(noConsent.ok, false); assert.equal(noConsent.reason, "consent-required");
  const up = await upgradeOpenCode({ consent: true, mock: true, opencodeVersion: "2.2.2" });
  assert.equal(up.ok, true); assert.equal(up.provider.providerPresent, true);
});

test("provider present but prerequisite missing: guided install only with consent, mock installer", async () => {
  const p = await detectClaudeAgentProvider({ mock: true, mockScenario: "prerequisite-missing" });
  assert.equal(p.providerPresent, true); assert.equal(p.state, "prerequisite-missing");
  assert.equal(p.claudeCode.installed, false);
  assert.match(officialInstallPlan("win32").displayCommand, /irm https:\/\/claude\.ai\/install\.ps1/);
  assert.match(officialInstallPlan("linux").displayCommand, /curl -fsSL https:\/\/claude\.ai\/install\.sh/);
  const denied = await installClaudeCode({ consent: false, mock: true });
  assert.equal(denied.ok, false); assert.equal(denied.reason, "consent-required");
  const installed = await installClaudeCode({ consent: true, mock: true, platform: "win32" });
  assert.equal(installed.ok, true); assert.equal(installed.nextStep, "claude auth login");
  assert.ok(installed.uninstallInstructions.join("\n").includes("code.claude.com"));
  assert.ok(!JSON.stringify(installed).match(/password|sk-ant-/i));
  assert.equal(sanitizeLogLine("Bearer abc.def sk-ant-secret"), "[redacted] [redacted]");
  assert.equal((await detectClaudeCode({ mock: true })).installed, true);
});

function runCli(args, inputText = "") {
  return new Promise((resolve, reject) => {
    const bin = fileURLToPath(new URL("../bin/mpo.mjs", import.meta.url));
    const child = spawn("node", [bin, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", d => stdout += d); child.stderr.on("data", d => stderr += d);
    child.on("error", reject); child.on("close", code => resolve({ code, stdout, stderr }));
    const lines = inputText.split("\n");
    lines.forEach((line, i) => setTimeout(() => { if (i < lines.length - 1) child.stdin.write(line + "\n"); else child.stdin.end(line); }, 400 + i * 120));
  });
}

test("CLI wizard: provider missing -> explicit OpenCode upgrade -> prerequisite install -> connect guidance", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-claude-agent-")); const out = join(dir, "cfg.json");
  // preset/budget defaults via flags; interactive answers: upgrade choice 1, AGGIORNA, then config confirm Enter
  const r = await runCli(["setup", "--interactive", "--mock", "--mock-claude-scenario", "provider-missing", "--providers", "claude-agent,ollama,github-copilot", "--preset", "bilanciato", "--budget", "2", "--out", out], "1\nAGGIORNA\n\n\n\n\n\n");
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /provider integrato in OpenCode, non un plugin Anthropic separato/);
  assert.match(r.stdout, /Provider integrato claude-agent non presente/);
  assert.match(r.stdout, /opencode upgrade/);
  assert.match(r.stdout, /provider integrato claude-agent presente/);
  assert.match(r.stdout, /claude auth login/);
  assert.match(r.stdout, /opencode auth login claude-agent/);
  assert.equal(existsSync(out), true);
  assert.ok(JSON.parse(readFileSync(out)).providers.some(p => p.definitionId === "claude-agent"));
});

test("CLI wizard: prerequisite missing, manual option skips Claude Agent without installing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-claude-manual-")); const out = join(dir, "cfg.json");
  const r = await runCli(["setup", "--interactive", "--mock", "--mock-claude-scenario", "prerequisite-missing", "--providers", "claude-agent,ollama,github-copilot", "--preset", "bilanciato", "--budget", "2", "--out", out], "2\n\n\n\n\n");
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Provider presente, ma prerequisito Claude Code non trovato/);
  assert.match(r.stdout, /Installazione manuale ufficiale prerequisito/);
  assert.ok(!JSON.parse(readFileSync(out)).providers.some(p => p.definitionId === "claude-agent"));
});

test("CLI non-interactive never silently upgrades/installs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-claude-silent-")); const out = join(dir, "cfg.json");
  const r = await runCli(["setup", "--mock", "--yes", "--mock-claude-scenario", "provider-missing", "--providers", "claude-agent,ollama,github-copilot", "--out", out]);
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Claude Agent saltato/);
  assert.ok(!JSON.parse(readFileSync(out)).providers.some(p => p.definitionId === "claude-agent"));
});

test("Web endpoints: status, consent-required, mock upgrade then prerequisite install", async () => {
  const server = createConfigServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let j = await (await fetch(`${base}/api/claude-code/status?mock=1`)).json();
    assert.equal(j.provider.integrated, true); assert.equal(j.provider.providerPresent, false);
    let r = await fetch(`${base}/api/opencode/upgrade`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mock: true }) });
    assert.equal(r.status, 400);
    r = await fetch(`${base}/api/opencode/upgrade`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consent: true, mock: true, opencodeVersion: "2.2.2" }) });
    j = await r.json(); assert.equal(j.ok, true); assert.equal(j.provider.providerPresent, true);
    j = await (await fetch(`${base}/api/claude-code/status?mock=1`)).json();
    assert.equal(j.provider.providerPresent, true); assert.equal(j.installed, false);
    r = await fetch(`${base}/api/claude-code/install`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mock: true }) });
    assert.equal(r.status, 400);
    r = await fetch(`${base}/api/claude-code/install`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consent: true, mock: true }) });
    j = await r.json(); assert.equal(j.ok, true); assert.match(j.authGuidance.join("\n"), /opencode auth login claude-agent/);
    j = await (await fetch(`${base}/api/claude-code/status?mock=1`)).json();
    assert.equal(j.installed, true);
    const html = await (await fetch(base)).text();
    assert.match(html, /provider integrato OpenCode/);
    assert.match(html, /Aggiorna OpenCode \(con conferma\)/);
    assert.match(html, /Installa prerequisito \(con conferma\)/);
  } finally { server.close(); }
});
