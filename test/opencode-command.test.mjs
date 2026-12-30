import test from "node:test"; import assert from "node:assert/strict";
import { opencodeCommand } from "../src/opencode-command.mjs";

test("Windows uses opencode.cmd shim for Node child processes", () => {
  assert.equal(opencodeCommand("win32"), "opencode.cmd");
  assert.equal(opencodeCommand("linux"), "opencode");
  assert.equal(opencodeCommand("darwin"), "opencode");
});
