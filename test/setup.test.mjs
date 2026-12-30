import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { execFile, spawn } from "node:child_process"; import { promisify } from "node:util"; import { fileURLToPath } from "node:url";
import { buildConfig, detectEnv, writeConfigWithBackup, rollbackLatest, summarizeConfig, PRESETS } from "../src/setup.mjs";
import { validateConfig } from "../src/core.mjs";
const execP = promisify(execFile);
const selected = [
  { definitionId: "github-copilot", models: [{id:"strong-x"},{id:"versatile-x"},{id:"mini-x"}] },
  { definitionId: "ollama-cloud", models: [{id:"glm:cloud"},{id:"kimi-pro:cloud"}] },
  { definitionId: "ollama", models: [{id:"local-8b"},{id:"local-32b"}] },
];
test("presets build valid cascades, reviewer differs", () => {
  for (const preset of Object.keys(PRESETS)) {
    const c = buildConfig({ selected, preset });
    assert.equal(validateConfig(c).ok, true, preset + validateConfig(c).errors);
    assert.notEqual(c.tasks.review[0].providerInstanceId, c.tasks.implementation[0].providerInstanceId);
    assert.ok(c.tasks.implementation.length >= 2);
  }
});
test("env detection never exposes values", () => {
  const out = detectEnv({ OLLAMA_API_KEY: "secret-value" });
  assert.ok(!JSON.stringify(out).includes("secret-value"));
  assert.equal(out.find(e=>e.name==="OLLAMA_API_KEY").present, true);
});
test("write backup rollback dry-run", () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-")); const out = join(dir, "cfg.json");
  const c1 = buildConfig({ selected, preset: "bilanciato" });
  assert.equal(writeConfigWithBackup(c1, out, { dryRun: true }).dryRun, true);
  assert.equal(existsSync(out), false);
  writeConfigWithBackup(c1, out);
  const c2 = buildConfig({ selected, preset: "risparmio", budgetUsd: 1 });
  const r = writeConfigWithBackup(c2, out); assert.ok(r.backup && existsSync(r.backup));
  rollbackLatest(out);
  assert.equal(JSON.parse(readFileSync(out)).preset, "bilanciato");
  assert.ok(existsSync(join(dir, "agent-pack/.opencode/agents/orchestrator.md")));
});
test("one-command CLI setup mock + doctor + test", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-cli-")); const out = join(dir, "cfg.json");
  const bin = fileURLToPath(new URL("../bin/mpo.mjs", import.meta.url));
  const s = await execP("node", [bin, "setup", "--mock", "--yes", "--providers", "github-copilot,ollama-cloud,ollama", "--out", out]);
  assert.match(s.stdout, /Anteprima configurazione/); assert.match(s.stdout, /Pronto/);
  const t = await execP("node", [bin, "test", "--mock", "--out", out]);
  assert.match(t.stdout, /fallback/);
  const saved = JSON.parse(readFileSync(out));
  const ollama = saved.providers.find(p=>p.definitionId==="ollama-cloud");
  assert.equal(ollama.plan, "pro"); assert.equal(ollama.accessMethod, "local-signin"); assert.equal(ollama.envVar, undefined);
  assert.match(s.stdout, /piano mensile/); assert.match(s.stdout, /nessuna API key/);
  assert.ok(summarizeConfig(saved).includes("implementation:"));
});

function runCli(args, inputText = "") {
  return new Promise((resolve, reject) => {
    const bin = fileURLToPath(new URL("../bin/mpo.mjs", import.meta.url));
    const child = spawn("node", [bin, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", d => stdout += d);
    child.stderr.on("data", d => stderr += d);
    child.on("error", reject);
    child.on("close", code => resolve({ code, stdout, stderr }));
    child.stdin.end(inputText);
  });
}

test("mpo config asks CLI or Web, Enter defaults to CLI wizard", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-config-cli-")); const out = join(dir, "cfg.json");
  const r = await runCli(["config", "--mock", "--providers", "github-copilot,ollama-cloud,ollama", "--out", out], "\n");
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /1\. CLI/);
  assert.match(r.stdout, /2\. Web/);
  assert.match(r.stdout, /Scelta \[Invio = 1 CLI\]/);
  assert.match(r.stdout, /Anteprima configurazione/);
  assert.equal(existsSync(out), true);
});

test("mpo config --cli skips interface question", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-config-flag-cli-")); const out = join(dir, "cfg.json");
  const r = await runCli(["config", "--cli", "--mock", "--yes", "--providers", "github-copilot,ollama-cloud,ollama", "--out", out]);
  assert.equal(r.code, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /Come vuoi configurare/);
  assert.match(r.stdout, /Pronto/);
});

test("mpo config --web starts local server and prints URL without extra install", async () => {
  const bin = fileURLToPath(new URL("../bin/mpo.mjs", import.meta.url));
  const child = spawn("node", [bin, "config", "--web", "--no-open", "--port", "0"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "", stderr = "";
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waiting web URL: " + stdout + stderr)), 5000);
      child.stdout.on("data", d => {
        stdout += d;
        const match = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match && stdout.includes("Nessuna installazione specifica")) { clearTimeout(timer); resolve(match[0]); }
      });
      child.stderr.on("data", d => stderr += d);
      child.on("exit", code => { clearTimeout(timer); reject(new Error(`web config exited ${code}: ${stdout} ${stderr}`)); });
    });
    assert.match(stdout, /Nessuna installazione specifica/);
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /MultiProvider Orchestrator/);
  } finally {
    child.kill();
  }
});

test("mpo config rejects --cli and --web together", async () => {
  const r = await runCli(["config", "--cli", "--web"]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /solo una interfaccia/);
});

test("Ollama monthly plan direct API key is optional same-plan access", () => {
  const c = buildConfig({ selected: [
    { definitionId: "ollama-cloud", plan: "max", accessMethod: "api-key", models: [{id:"glm:cloud"}] },
    { definitionId: "ollama", models: [{id:"local-8b"}] },
  ], preset: "bilanciato" });
  const p = c.providers[0];
  assert.equal(p.plan, "max"); assert.equal(p.accessMethod, "api-key");
  assert.equal(p.baseURL, "https://ollama.com/api"); assert.equal(p.envVar, "OLLAMA_API_KEY");
  assert.match(summarizeConfig(c), /diretto API key, stessi crediti piano/);
  assert.equal(validateConfig(c).ok, true);
});
