import test from "node:test";
import assert from "node:assert/strict";
import { formatPercent, allSessionIDs, compareCosts, costWith, formatSplit, formatTokens, readMessages, tokensByTask } from "../src/token-stats.mjs";
import { runMpoCommand } from "../src/mpo-command.mjs";

const reply = (agent, input) => ({ type: "assistant", agent, cost: 0.01, model: { providerID: "p", id: "m" }, tokens: { input, output: 10, reasoning: 0, cache: { read: 40, write: 0 } } });

test("tokens are grouped by task, with shares of the total", () => {
  const { rows, total } = tokensByTask([reply("orchestrator", 50), reply("orchestrator", 50), reply("coder", 150), reply("build", 50), { type: "user" }, { type: "assistant", agent: "coder" }]);
  assert.deepEqual(rows.map(r => [r.task, r.mpo, r.tokens, r.percent]), [["orchestration", true, 200, 40], ["implementation", true, 200, 40], ["build", false, 100, 20]]);
  assert.equal(total.tokens, 500);
  assert.equal(total.cached, 160);
  assert.deepEqual([total.input, total.cached, total.output].reduce((a, b) => a + b), total.tokens);
  assert.equal(formatSplit(rows[0]), "ingresso 100 · cache 80 · uscita 20");
  assert.deepEqual(rows[0].models, ["p/m"]);
  assert.deepEqual(tokensByTask([]).rows, []);
});

test("costs: the tokens of a task at each candidate's own prices, cheapest first", () => {
  const row = { task: "implementation", input: 1e6, cached: 2e6, cacheWrite: 1e6, output: 1e6, costUsd: 5 };
  assert.equal(costWith(row, { input: 2, output: 10, cache: { read: 0.5, write: 3 } }), 16);
  assert.equal(costWith(row, { input: 2, output: 10, cache: { read: 0, write: 0 } }), 18, "no cache price: billed as input");
  assert.equal(costWith(row, undefined), null);
  const ref = (providerID, id) => ({ providerID, id });
  const models = [{ ...ref("a", "dear"), cost: [{ input: 2, output: 10, cache: { read: 0.5, write: 3 } }] }, { ...ref("b", "free"), cost: [{ input: 0, output: 0, cache: { read: 0, write: 0 } }] }, { ...ref("c", "auto"), cost: [] },
    { ...ref("d", "tiered"), cost: [{ tier: { type: "context", size: 1 }, input: 99, output: 99 }, { input: 1, output: 1 }] }];
  const { rows, unpriced } = compareCosts([row], [ref("a", "dear"), ref("b", "free"), ref("c", "auto"), ref("a", "dear"), ref("d", "tiered"), ref("x", "gone")], models);
  assert.deepEqual(rows[0].options.map(o => [o.model, o.costUsd, o.free]), [["b/free", 0, true], ["d/tiered", 5, false], ["a/dear", 16, false]]);
  assert.deepEqual(unpriced, ["c/auto", "x/gone"]);
});

test("formats and paging", async () => {
  assert.deepEqual([950, 17900, 2.5e6].map(formatTokens), ["950", "17,9K", "2,50M"]);
  assert.deepEqual([0, 0.05, 33.33].map(formatPercent), ["0,0%", "<0,1%", "33,3%"]);
  const pages = { first: { data: [1, 2], cursor: { next: "b" } }, b: { data: [3], cursor: {} } };
  assert.deepEqual(await readMessages({ message: { list: async i => pages[i.cursor || "first"] } }, ["s"]), [1, 2, 3]);
  assert.equal((await readMessages({ message: { list: async i => ({ data: [i.sessionID], cursor: {} }) } }, Array.from({ length: 20 }, (_, i) => i))).length, 20);
  const sessions = { session: { list: async i => ({ data: i.archived ? [{ id: "a" }, { id: "b" }] : [{ id: "a" }, { id: "c" }], cursor: { next: null } }) } };
  assert.deepEqual((await allSessionIDs(sessions)).sort(), ["a", "b", "c"]);
  const endless = { session: { list: async i => ({ data: i.cursor ? [] : [{ id: "x" }, { id: "prova", location: { directory: "C:\\u\\.cache\\opencode-multiprovider-orchestrator\\model-test" } }], cursor: { next: "end" } }) } };
  assert.deepEqual(await allSessionIDs(endless), ["x"]);
});

test("/mpo usage asks the interface to show the panel, in subagent sessions too, and changes nothing", async () => {
  const shown = [], ctx = { session: { get: async () => ({ agent: "coder", parentID: "root" }) } };
  await runMpoCommand(ctx, { sessionID: "s", prompt: { text: " Usage " } }, null, { showUsage: async (...a) => shown.push(a) });
  await runMpoCommand(ctx, { sessionID: "s", prompt: { text: "usage 7" } }, null, { showUsage: async (...a) => shown.push(a) });
  await runMpoCommand(ctx, { sessionID: "s", prompt: { text: "usage session" } }, null, { showUsage: async (...a) => shown.push(a) });
  await runMpoCommand(ctx, { sessionID: "s", prompt: { text: "usage  ALL" } }, null, { showUsage: async (...a) => shown.push(a) });
  await runMpoCommand(ctx, { sessionID: "s", prompt: { text: "costs" } }, null, { showUsage: async (...a) => shown.push(a) });
  assert.deepEqual(shown, [["s", "days", 30], ["s", "days", 7], ["s", "session", 30], ["s", "all", 30], ["s", "costs", 30]]);
});
