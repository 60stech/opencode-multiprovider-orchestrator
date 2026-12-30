import test from "node:test"; import assert from "node:assert/strict";
import { opencodeCommand, opencodeExec } from "../src/opencode-command.mjs";

test("Windows uses opencode.cmd shim for Node child processes", () => {
  assert.equal(opencodeCommand("win32"), "opencode.cmd");
  assert.equal(opencodeCommand("linux"), "opencode");
  assert.equal(opencodeCommand("darwin"), "opencode");
});

test("Windows discovery routes opencode.cmd through cmd.exe (no EINVAL)", () => {
  assert.deepEqual(opencodeExec(["models","github-copilot"], "win32"), { file: "cmd.exe", args: ["/d","/s","/c","opencode.cmd","models","github-copilot"] });
  assert.deepEqual(opencodeExec(["models","github-copilot"], "linux"), { file: "opencode", args: ["models","github-copilot"] });
});
