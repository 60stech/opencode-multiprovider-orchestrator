import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { checkForUpdate, compareVersions, updateMessage } from "../src/update-check.mjs";
test("update check detects newer npm version and command", async () => {
  const fetchImpl = async () => ({ ok: true, json: async () => ({ "dist-tags": { latest: "0.2.0" } }) });
  const u = await checkForUpdate({ fetchImpl, current: "0.1.6", env: {}, force: true, file: join(mkdtempSync(join(tmpdir(), "mpo-update-")), "cache.json") });
  assert.equal(u.updateAvailable, true); assert.match(updateMessage(u), /opencode plugin update/);
  assert.ok(compareVersions("0.2.0", "0.1.6") > 0);
  const skipped = await checkForUpdate({ env: { MPO_NO_UPDATE_CHECK: "1" } });
  assert.equal(skipped.skipped, true);
});
