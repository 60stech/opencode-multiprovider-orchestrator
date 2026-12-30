import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { opencodeExec, reloadOpenCode } from "../src/opencode-command.mjs";
import { createConfigServer } from "../src/server.mjs";

test("reload runs the OpenCode command and reports failures without throwing", async () => {
  const calls = [];
  assert.deepEqual(await reloadOpenCode({ run: async (file, args) => { calls.push({ file, args }); } }), { ok: true });
  assert.deepEqual(calls, [opencodeExec(["reload"])]);
  const failing = (e) => reloadOpenCode({ run: async () => { throw Object.assign(new Error("x"), e); } });
  assert.deepEqual(await failing({ stderr: "\nServiceUnavailable: folder\n at y" }), { ok: false, error: "ServiceUnavailable: folder" });
  assert.match((await failing({ killed: true })).error, /30 secondi/);
});

test("saving reloads once, after writing; a failed reload keeps the file; an invalid config does not reload", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-reload-")), cwd = process.cwd(), file = join(dir, "multiprovider-orchestrator.json");
  const seen = []; let result = { ok: true };
  const server = createConfigServer({ reload: async () => { seen.push(existsSync(file)); return result; } });
  process.chdir(dir);
  try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const save = async (c) => { const r = await fetch(`http://127.0.0.1:${server.address().port}/api/save?scope=project&mock=1`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c) }); return r.json(); };
    const e = [{ providerInstanceId: "a", modelId: "m", maxAttempts: 1, cooldownSec: 300 }];
    const config = { version: 1, policy: {}, providers: [{ instanceId: "a", definitionId: "github-copilot", priority: 1 }], tasks: { orchestration: e, research: e, implementation: e, review: e } };
    assert.equal((await save({})).ok, false); assert.deepEqual(seen, []);
    const ok = await save(config); assert.equal(ok.ok, true, JSON.stringify(ok)); assert.deepEqual(ok.reload, { ok: true }); assert.deepEqual(seen, [true]);
    result = { ok: false, error: "no" }; const kept = await save(config);
    assert.equal(kept.ok, true); assert.deepEqual(kept.reload, result); assert.equal(existsSync(file), true);
  } finally { process.chdir(cwd); server.closeAllConnections(); await new Promise((r) => server.close(r)); rmSync(dir, { recursive: true, force: true }); }
});
