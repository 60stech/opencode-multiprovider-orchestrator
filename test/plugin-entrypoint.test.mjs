import test from "node:test";
import assert from "node:assert/strict";
import plugin from "../src/index.mjs";

test("OpenCode V2 server plugin entrypoint defines id and setup", async () => {
  assert.equal(plugin.id, "60stech.multiprovider-orchestrator");
  assert.equal(typeof plugin.setup, "function");
  const stored = new Map();
  const commands = [];
  await plugin.setup({
    storage: { async set(k, v) { stored.set(k, v); } },
    command: { async transform(fn) { fn({ add(def) { commands.push(def); } }); } },
  });
  assert.equal(stored.get("loaded"), true);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].name, "mpo");
  await assert.rejects(() => commands[0].execute({}), /mpo config/);
});
