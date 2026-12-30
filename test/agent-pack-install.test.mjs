import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { ensureAgentPack } from "../src/agent-pack-install.mjs";
test("ensureAgentPack installs missing, never overwrites", () => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-pack-"));
  writeFileSync(join(dir, "multiprovider-orchestrator.json"), JSON.stringify({ providers: [], tasks: {} }));
  const r1 = ensureAgentPack(dir); assert.ok(r1.installed.includes(".opencode/agents/orchestrator.md"));
  writeFileSync(join(dir, ".opencode/agents/orchestrator.md"), "MINE");
  const r2 = ensureAgentPack(dir); assert.ok(!r2.installed.includes(".opencode/agents/orchestrator.md"));
  assert.equal(readFileSync(join(dir, ".opencode/agents/orchestrator.md"), "utf8"), "MINE");
});
