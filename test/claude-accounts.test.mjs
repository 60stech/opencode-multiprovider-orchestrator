import test from "node:test"; import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { absolute, accountsIn, addAccount, claudeCommand, expiry, foreignFolder, nextName, noBrowser, openCodeConfigFile, readOpenCodeConfig, removeAccount, sameAccount, saveOpenCodeConfig } from "../src/claude-accounts.mjs";
import { claudeAccountOf, claudeModels, claudeSwitch } from "../src/core.mjs";
import { addQuality, claudeNames, enrichModels, formatModelLabel, qualityBadge } from "../src/pricing.mjs";
import { claudeUsage } from "../src/claude-usage.mjs";

test("a Claude account gets its own models or joins the rotation, and leaves without a trace", () => {
  const before = { plugins: ["x"], providers: { acme: { a: 1 } } };
  const one = addAccount(before, "01"), models = one.providers["claude-agent"].models;
  assert.deepEqual(before, { plugins: ["x"], providers: { acme: { a: 1 } } }); assert.deepEqual(models["sonnet-01"], { modelID: "sonnet", name: "Claude Sonnet (01)", settings: { configDir: "~/.mpo-claude-01" } });
  assert.deepEqual(accountsIn(one).map((a) => [a.name, a.dir, a.models.length, a.rotates]), [["principale", "~/.claude", 0, false], ["01", "~/.mpo-claude-01", 4, false]]);
  const two = addAccount(addAccount(one, "02", { rotate: true }), "03", { rotate: true });
  assert.deepEqual(two.providers["claude-agent"].settings.configDir, ["~/.claude", "~/.mpo-claude-02", "~/.mpo-claude-03"]); assert.equal(accountsIn(two).length, 4);
  assert.deepEqual(addAccount(one, "01"), one);
  let c = two; for (const n of ["03", "02"]) c = removeAccount(c, n).config; assert.deepEqual(c, one);
  const r = removeAccount(one, "01"); assert.deepEqual(r.config, before); assert.equal(r.models.length, 4);
  assert.deepEqual(removeAccount(addAccount({}, "01"), "01").config, {});
  assert.throws(() => removeAccount(one, "09"), /non trovato/); for (const bad of ["", "A b", "../x", "x;y"]) assert.throws(() => addAccount({}, bad), /Nome non valido/);
  assert.throws(() => addAccount({ providers: { "claude-agent": { models: { "opus-01": { modelID: "opus" } } } } }, "01"), /esiste già/);
  assert.equal(nextName(accountsIn(one), () => false), "02"); assert.equal(nextName([], (d) => d.endsWith("01")), "02");
});

test("OpenCode's file: backup, comments never lost; folders of other programs refused; accounts isolated", () => {
  const home = mkdtempSync(join(tmpdir(), "mpo-cl-")), dir = join(home, ".config", "opencode"), file = openCodeConfigFile({ home, env: {} });
  assert.equal(file, join(dir, "opencode.json")); assert.deepEqual(readOpenCodeConfig(file), {}); assert.equal(saveOpenCodeConfig({ a: 1 }, file), null);
  const backup = saveOpenCodeConfig({ a: 2 }, file); assert.deepEqual([JSON.parse(readFileSync(backup, "utf8")), readOpenCodeConfig(file)], [{ a: 1 }, { a: 2 }]);
  writeFileSync(join(dir, "opencode.jsonc"), "{ // mine\n }"); assert.equal(readOpenCodeConfig(openCodeConfigFile({ home, env: {} })), null);
  const other = join(home, "other"); assert.equal(foreignFolder(other), false); mkdirSync(other); assert.equal(foreignFolder(other), false); writeFileSync(join(other, "x.ps1"), ""); assert.equal(foreignFolder(other), true); writeFileSync(join(other, ".claude.json"), "{}"); assert.equal(foreignFolder(other), false);
  assert.equal(absolute("~/x", "/h"), "/h/x"); process.env.ANTHROPIC_API_KEY = "k";
  try { const c = claudeCommand(["auth", "status"], "~/.mpo-claude-01"); assert.equal(c.options.env.CLAUDE_CONFIG_DIR, absolute("~/.mpo-claude-01")); assert.equal(c.options.env.ANTHROPIC_API_KEY, undefined); } finally { delete process.env.ANTHROPIC_API_KEY; }
  const a = { loggedIn: true, email: "a", orgId: "1" }; assert.equal(sameAccount(a, { ...a }), true); assert.equal(sameAccount(a, { ...a, orgId: "2" }), false); assert.equal(sameAccount(a, { loggedIn: false }), false);
});

test("limits of each Claude account, named only when there are several", async () => {
  const create = (dir) => async () => [{ label: dir }], accounts = accountsIn(addAccount({}, "77"));
  assert.deepEqual((await claudeUsage({ accounts, create })).map((r) => [r.account, r.meters[0].label]), [["principale", "~/.claude"], ["77", "~/.mpo-claude-77"]]);
  assert.equal((await claudeUsage({ accounts: accounts.slice(0, 1), create }))[0].account, "");
});

test("Linux: Claude Code found where its installer puts it, no shell; a server without a browser is recognised", () => {
  const linux = claudeCommand(["auth", "login"], "~/.mpo-claude-01", { platform: "linux", home: "/home/u" });
  assert.deepEqual([linux.file, linux.args, linux.options.shell], ["claude", ["auth", "login"], undefined]); assert.match(linux.options.env.PATH, /:\/home\/u\/\.local\/bin$/);
  const win = claudeCommand(["auth", "login"], "~/.claude", { platform: "win32" }); assert.deepEqual([win.file, win.args, win.options.shell], ["claude auth login", [], true]);
  assert.equal(noBrowser({}, "linux"), true); assert.equal(noBrowser({ DISPLAY: ":0" }, "linux"), false); assert.equal(noBrowser({ DISPLAY: ":0", SSH_CONNECTION: "x" }, "linux"), true); assert.equal(noBrowser({}, "win32"), false);
});

test("in the groups: the account first, then only its models; the model stays when the account changes", () => {
  const config = addAccount({}, "01", { ids: ["sonnet", "claude-sonnet-5-5", "claude-haiku-4-5-20251001"] }), accounts = accountsIn(config), m = config.providers["claude-agent"].models;
  assert.deepEqual(Object.values(m).map((x) => x.name), ["Claude Sonnet (01)", "Claude Sonnet 5.5 (01)", "Claude Haiku 4.5 (01)"]);
  const models = ["opus", "sonnet", "claude-sonnet-5-5", ...Object.keys(m)].map((id) => ({ id }));
  assert.deepEqual(claudeModels(accounts, models, "").map((x) => x.id), ["opus", "sonnet", "claude-sonnet-5-5"]); assert.deepEqual(claudeModels(accounts, models, "01").map((x) => x.id), Object.keys(m));
  assert.equal(claudeAccountOf(accounts, "claude-sonnet-5-5-01"), "01"); assert.equal(claudeAccountOf(accounts, "claude-sonnet-5-5"), "");
  assert.equal(claudeSwitch(accounts, models, "claude-sonnet-5-5", "01"), "claude-sonnet-5-5-01"); assert.equal(claudeSwitch(accounts, models, "claude-sonnet-5-5-01", ""), "claude-sonnet-5-5"); assert.equal(claudeSwitch(accounts, models, "opus", "01"), "sonnet-01");
});

test("\"opus\" shows its version and gets the price and score of that version, with any account", () => {
  const list = [["opus", "Claude Opus 5.6", "opus"], ["opus-01", "Claude Opus (01)", "opus"], ["claude-opus-5-5", "Claude Opus 5.5", "claude-opus-5-5"], ["odd", "Something", "odd"]].map(([id, name, modelID]) => ({ providerID: "claude-agent", id, name, modelID }));
  const names = claudeNames([...list, { providerID: "acme", id: "opus", name: "Claude Opus 1", modelID: "opus" }]);
  assert.deepEqual([...names].map(([id, n]) => [id, n.label, n.realId]), [["opus", "Claude Opus 5.6", "claude-opus-5-6"], ["opus-01", "Claude Opus 5.6", "claude-opus-5-6"], ["claude-opus-5-5", "Claude Opus 5.5", "claude-opus-5-5"]]);
  const models = addQuality(enrichModels({ id: "claude-agent" }, list.map(({ id }) => ({ id, ...names.get(id) })), { anthropic: { models: { "claude-opus-5-6": { cost: { input: 4, output: 20 } } } } }), { scores: new Map([["claude-opus-5-6", { code: 100, general: 100, basis: "published" }]]), unknown: { code: 21, general: 21, basis: "none" } });
  assert.deepEqual(models.map((m) => [m.id, m.pricing.input, m.quality.code]), [["opus", 4, 100], ["opus-01", 4, 100], ["claude-opus-5-5", null, 21], ["odd", null, 21]]);
  assert.match(formatModelLabel(models[0]), /^Claude Opus 5\.6 \(opus\) — /); assert.match(formatModelLabel(models[3]), /^odd — /);
});

test("sign-in expiry: date, milliseconds or seconds, and nothing when unknown", () => {
  const now = Date.UTC(2027, 0, 1), day = 86_400_000, at = (v) => { const e = expiry({ loginExpiresAt: v }, now); return e && [e.at, e.expired, e.soon]; };
  assert.deepEqual(at(new Date(now + 10 * day).toISOString()), [now + 10 * day, false, false]); assert.deepEqual(at(now + day), [now + day, false, true]); assert.deepEqual(at((now - day) / 1000), [now - day, true, false]);
  for (const v of [undefined, null, "", "x"]) assert.equal(at(v), "");
});

test("quality badge: red at 0, blue at 100, the group's own score, estimates marked, grey when unknown", () => {
  const q = (code, general = code, basis = "published") => ({ quality: { code, general, basis } }), hue = (b) => Number(/^hsl\((\d+) /.exec(b.color)?.[1]);
  assert.deepEqual([0, 50, 100].map((n) => hue(qualityBadge(q(n), "implementation"))), [0, 110, 220]);
  assert.equal(qualityBadge(q(64, 40), "implementation").text, "64"); assert.equal(qualityBadge(q(64, 40), "research").text, "40"); assert.equal(qualityBadge(q(64, 64, "estimated"), "review").text, "~64");
  for (const m of [q(21, 21, "none"), {}, null]) assert.equal(qualityBadge(m, "implementation").text, "n/d");
});
