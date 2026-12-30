import test from "node:test"; import assert from "node:assert/strict";
import { mkdtemp, readFile, stat } from "node:fs/promises"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { saveApiKey, apiKeyStorageDescription } from "../src/credentials.mjs";

test("Linux API key saved 0600 credentials.env + profile source, not returned", async () => {
  const home = await mkdtemp(join(tmpdir(), "mpo-home-")); const env = {};
  const r = await saveApiKey("OPENROUTER_API_KEY", "sk-test-secret", { platform: "linux", home, env });
  assert.equal(env.OPENROUTER_API_KEY, "sk-test-secret");
  assert.equal(JSON.stringify(r).includes("sk-test-secret"), false);
  const file = join(home, ".config/opencode-multiprovider-orchestrator/credentials.env");
  assert.match(await readFile(file, "utf8"), /export OPENROUTER_API_KEY='sk-test-secret'/);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.match(await readFile(join(home, ".profile"), "utf8"), /credentials\.env/);
});
test("Windows API key uses setx user environment", async () => {
  let call; const r = await saveApiKey("MODEL_API_KEY", "secret", { platform: "win32", env: {}, execImpl: async (...a) => { call = a; } });
  assert.deepEqual(call.slice(0,2), ["setx", ["MODEL_API_KEY", "secret"]]);
  assert.match(r.storage, /Windows/); assert.match(apiKeyStorageDescription("linux"), /0600/);
});
import { parseOpenCodeAuthList } from "../src/credentials.mjs";
test("OpenCode auth list parsed; connected provider skips API key prompt", () => {
  const ids = parseOpenCodeAuthList("github-copilot  OAuth\nopenrouter  API key\n");
  assert.equal(ids.has("github-copilot"), true); assert.equal(ids.has("openrouter"), true);
  assert.equal(parseOpenCodeAuthList("No authenticated integrations").size, 0);
});
