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

test("the entrypoint registers account limits for the page and the status bar", async () => {
  let methods;
  await plugin.setup({
    storage: { async get() {}, async set() {} }, command: { async transform() {} },
    integration: { async get() { return { data: { connections: [] } }; }, async list() { return { data: [{ id: "x", connections: [{ type: "credential", id: "1", label: "uno" }] }] }; } },
    rpc: { async register(_, m) { methods = m; return { events: { emit() {} } }; } },
  });
  assert.deepEqual((await methods.usage({})).accounts, { x: ["uno"] });
});
