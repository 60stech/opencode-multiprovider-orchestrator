import test from "node:test"; import assert from "node:assert/strict";
import { answerCommand, chatCommand } from "../src/gateway-chat.mjs";
import { runMpoCommand } from "../src/mpo-command.mjs";
import { versionLines } from "../src/update-check.mjs";
const up = (current, latest, more = {}) => ({ ok: true, current, latest, updateAvailable: latest > current, updateCommand: "U", reloadCommand: "R", ...more });
const answer = (source, update = up("0.1.6", "0.1.6")) => answerCommand({ name: "version", days: 30 }, { source, check: async () => update });

test("mpo version: up to date, update available, newer than npm, offline and check disabled", () => {
  assert.deepEqual(versionLines(up("0.1.6", "0.1.6")), ["MPO 0.1.6", "È l'ultima versione su npm."]);
  assert.match(versionLines(up("0.1.6", "0.1.7"))[1], /0\.1\.7.*U, poi R/); assert.match(versionLines(up("0.1.7", "0.1.6"))[1], /Più recente/);
  assert.match(versionLines({ ok: false, current: "0.1.6", latest: null })[1], /non verificabile/); assert.match(versionLines(up("0.1.6", "0.1.6", { skipped: true }))[1], /disattivato/);
});
test("mpo version in the chat: names a different plugin version, and answers when OpenCode is down", async () => {
  for (const t of ["mpo version", "/mpo version", "MPO versione?", "`mpo version`"]) assert.equal(chatCommand([{ role: "user", content: t }], String)?.name, "version", t);
  assert.equal(chatCommand([{ role: "user", content: "which mpo version is this" }], String), null);
  assert.equal(await answer(async () => ({ version: async () => "0.1.6" })), "**MPO 0.1.6**\n\nÈ l'ultima versione su npm.");
  assert.match(await answer(async () => ({ version: async () => "0.1.5" })), /Plugin in OpenCode: 0\.1\.5/); assert.match(await answer(async () => ({ version: async () => null })), /non comunicata/);
  assert.doesNotMatch(await answer(async () => { throw new Error("down"); }), /Plugin/);
});
test("/mpo version opens its panel", async () => {
  const shown = []; await runMpoCommand({}, { sessionID: "s", prompt: { text: "Version" } }, null, { showUsage: async (...a) => shown.push(a) });
  assert.deepEqual(shown, [["s", "version", 30]]);
});
