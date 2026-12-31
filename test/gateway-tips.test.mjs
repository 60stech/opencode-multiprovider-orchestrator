import test from "node:test";
import assert from "node:assert/strict";
import { blocksOf, formatTips, sessionTips, tips } from "../src/gateway-tips.mjs";
import { chatCommand } from "../src/gateway-chat.mjs";

const textOf = (c) => c ?? "", tool = (name, size = 100) => ({ type: "function", function: { name, description: "x".repeat(size) } });
const none = { tools: {}, models: {} }, titles = (r) => r.found.map((f) => /\*\*(.*?)[:*]/.exec(f.text)[1]);
test("a small chat has nothing to change", () => {
  const r = tips({ messages: [{ role: "system", content: "short" }, { role: "user", content: "mpo tips" }], tools: [tool("read")] }, textOf, none);
  assert.deepEqual(r.found, []); assert.match(formatTips(r), /Non vedo sprechi/); assert.equal(chatCommand([{ role: "user", content: "mpo tips" }], textOf).name, "tips");
});
test("long instructions name the files they come from", () => {
  const system = `intro<instructions><attachment filePath="C:\\w\\AGENTS.md">${"a".repeat(80000)}</attachment><skills>${"s".repeat(20000)}</skills></instructions>`;
  assert.deepEqual(blocksOf(system).map((b) => b.label), ["file: AGENTS.md", "elenco delle skill"]);
  const text = formatTips(tips({ messages: [{ role: "system", content: system }] }, textOf, none)); assert.match(text, /AGENTS\.md \(20k\), elenco delle skill \(5k\)/); assert.doesNotMatch(text, /C:\\w/);
});
test("tools never used, repeated reads, long results and a long chat", () => {
  const call = (id, name, args) => ({ role: "assistant", content: null, tool_calls: [{ id, function: { name, arguments: args } }] }), result = (id, n) => ({ role: "tool", tool_call_id: id, content: "r".repeat(n) });
  const messages = [{ role: "user", content: "u" }, call("1", "read", '{"f":"a"}'), result("1", 70000), call("2", "read", '{"f":"a"}'), result("2", 70000), call("3", "read", '{"f":"b"}'), result("3", 10)];
  const total = { tools: { idle: { sent: 25, called: 0 }, fresh: { sent: 3, called: 0 }, read: { sent: 25, called: 0 } }, models: { a: { requests: 30, input: 1000, cached: 100 } } };
  const r = tips({ messages, tools: [tool("idle", 4000), tool("fresh"), tool("read")] }, textOf, total), text = formatTips(r);
  assert.deepEqual(titles(r).sort(), ["1 strumenti mai usati", "Chat lunga", "Letture ripetute", "Poca cache", "Risultati molto lunghi"]);
  assert.match(text, /più volte: `read` 1\./); assert.match(text, /nella chat: `idle`\./, "used here or too new: not named");
  assert.ok(titles(tips({ messages: [], tools: [tool("big", 40000)] }, textOf, none))[0].startsWith("1 strumenti attivi"));
});
test("an OpenCode session: fixed weight, repeated reads across subagents, long session, cache", () => {
  const step = (created, input, read, parts = []) => ({ type: "assistant", time: { created }, tokens: { input, output: 1, cache: { read, write: 0 } }, content: parts });
  const read = (n) => ({ type: "tool", name: "read", state: { input: { path: "a" }, content: [{ type: "text", text: "r".repeat(n) }] } });
  const r = sessionTips([[step(2, 70000, 0), step(1, 25000, 0, [read(20000)]), { type: "user" }], [step(3, 17000, 0, [read(20000)]), step(4, 17000, 0), step(5, 17000, 0)]], [{ name: "AGENTS.md", size: 40000 }, { name: "CLAUDE.md", size: 200 }]);
  assert.deepEqual([r.steps, r.sessions, r.first, r.last], [5, 2, 25000, 70000]); assert.deepEqual(titles(r).sort(), ["Letture ripetute", "Peso fisso", "Poca cache", "Risultati molto lunghi", "Sessione lunga"]);
  const text = r.found.map((f) => f.text).join(); assert.match(text, /AGENTS\.md` \(10k\)/); assert.doesNotMatch(text, /CLAUDE/);
  assert.deepEqual(sessionTips([[step(1, 100, 90)]]).found, []); assert.equal(sessionTips([[]]).steps, 0);
});
