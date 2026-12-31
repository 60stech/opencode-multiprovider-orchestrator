import test from "node:test";
import assert from "node:assert/strict";
import { answerCommand, chatCommand, costReport, missedCommand, usageReport } from "../src/gateway-chat.mjs";

const textOf = (c) => typeof c === "string" ? c : c.map((p) => p.text).join(""), ask = (t) => chatCommand([{ role: "user", content: t }], textOf);
test("commands are recognised only as the whole message", () => {
  assert.deepEqual(ask("mpo costs"), { name: "costs", days: 30 }); assert.deepEqual(ask("<context>x</context><userRequest>\nMPO costi 7\n</userRequest>"), { name: "costs", days: 7 });
  assert.equal(ask("/mpo usage").name, "usage"); assert.equal(ask("mpo models").name, "models"); assert.equal(ask("mpo stats 0").days, 1);
  for (const t of ["spiegami mpo costs", "mpo costs come funziona", "mpo", "costs"]) assert.equal(ask(t), null);
  for (const t of ['"mpo costs"', "`mpo costs`", "«mpo costs»", "**mpo costs**", "<userRequest>\n`mpo costs`\n</userRequest>"]) assert.equal(ask(t)?.name, "costs", t);
  const u = (content) => ({ role: "user", content }), sys = { role: "system", content: "s" };
  assert.equal(chatCommand([sys, u("ciao"), { role: "assistant", content: "x" }, u("mpo costs"), u("<context>open file</context>"), sys], textOf).name, "costs", "context added after it");
  assert.equal(ask("<userRequest>mpo costs <attachment id=\"a\">f</attachment></userRequest>\n<task>keep going</task>").name, "costs");
  assert.equal(ask("aggiorna la guida <x>mpo costs</x>"), null); assert.match(missedCommand([u("<ctx>a</ctx>mpo costs ora")], textOf), /<ctx>/);
  assert.equal(chatCommand([u("mpo costs"), { role: "assistant", content: null }, { role: "tool", content: "r" }], textOf), null);
  assert.match(missedCommand([u("spiegami mpo costs segreto")], textOf), /user 26 caratteri/); assert.doesNotMatch(missedCommand([u("spiegami mpo costs segreto")], textOf), /segreto/); assert.equal(missedCommand([u("ciao")], textOf), null);
  assert.equal(chatCommand([{ role: "user", content: "mpo costs" }, { role: "assistant", content: "x" }], textOf), null);
});
test("costs by group and model", async () => {
  const now = 1e12, msg = (agent, id, cost, created = now) => ({ type: "assistant", agent, model: { providerID: "p", id }, cost, time: { created }, tokens: { input: 1000, output: 10, reasoning: 0, cache: { read: 0, write: 0 } } });
  const data = { a: [msg("coder", "m1", 0.5), msg("coder", "m1", 9, 1)], b: [msg("researcher", "m2", 0.25)], old: [msg("coder", "m3", 7)] };
  const client = { session: { list: async ({ archived, cursor }) => ({ data: archived || cursor ? [] : [{ id: "a", title: "x", time: { updated: now } }, { id: "b", title: "API · mpo/research", time: { updated: now } }, { id: "old", title: "y", time: { updated: 1 } }] }) }, message: { list: async ({ sessionID, cursor }) => ({ data: cursor ? [] : data[sessionID] }) } };
  const source = async () => ({ client, usage: async () => ({ providers: [] }) });
  const out = await answerCommand({ name: "costs", days: 30 }, { source, now });
  assert.match(out, /0,7500 \$\*\* \(di cui 0,2500 \$/); assert.match(out, /\| Sviluppo \| 1 \|/); assert.match(out, /\| p\/m1 \| 1 \|/); assert.doesNotMatch(out, /m3/);
  const never = async () => { throw new Error("stats need no OpenCode"); };
  assert.match(await answerCommand({ name: "stats", days: 30 }, { source: never, stats: () => ({ days: {} }) }), /Nessuna richiesta/); assert.match(costReport([], new Set(), 30), /Nessuna risposta/);
});

test("usage: used, total and percentage for each limit and each group", () => {
  const meter = (used, limit, extra) => ({ label: "Chat", used, limit, unit: "crediti", percent: limit ? used / limit * 100 : null, ...extra });
  const providers = [{ label: "Copilot", account: "Work", meters: [meter(18, 200, { resetsAt: 7200e3 })] }, { label: "OpenRouter", meters: [{ ...meter(0.5, null), unit: "usd", note: "nessun limite" }] }, { label: "Other", meters: [], note: "limite non comunicato" }];
  const msg = (agent, input) => ({ type: "assistant", agent, cost: 0.5, tokens: { input, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } });
  const text = usageReport({ providers }, [msg("coder", 600), msg("build", 200)], 30, { requests: 3, input: 150, cached: 50, output: 50, cost: 0.1 }, 0);
  assert.match(text, /\| Copilot \(Work\) \| Chat \| 18 \/ 200 crediti \| 9,0% \| tra 2h \|/); assert.match(text, /\| 0,50 \$ \(nessun limite\) \| n\/d \|/); assert.match(text, /\| Other \|  \| limite non comunicato \| n\/d \|/);
  assert.match(text, /\| Sviluppo \| 600 \/ 1,0K \| 60,0% \|/); assert.match(text, /\| build \| 200 \/ 1,0K \| 20,0% \|/); assert.match(text, /\| Autocompletamento \| 200 \/ 1,0K \| 20,0% \|/);
});
