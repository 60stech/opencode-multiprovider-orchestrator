import test from "node:test"; import assert from "node:assert/strict";
import { buildHistory, formatDuration, totalsByModel } from "../src/history.mjs";
const m = (agent, id, created, completed, extra = {}) => ({ type: "assistant", agent, model: { providerID: "p", id }, time: { created, completed }, ...extra });
test("history: rows per agent and model across subagents, with durations", () => {
  const rows = buildHistory([
    { id: "root", running: true, messages: [{ type: "user", time: { created: 1 } }, m("orchestrator", "a", 1000, 3000, { cost: 0.1 }), m("orchestrator", "a", 9000, 10000, { cost: 0.2 }), m("orchestrator", "b", 11000)] },
    { id: "child", parentID: "root", messages: [m("researcher", "b", 3000, 8000), m("researcher", "c", 8500, 8600, { error: { message: "x" } })] },
  ], 15000);
  assert.deepEqual(rows.map(r => [r.agent, r.model, r.durationMs, r.running, r.failed, r.subagent]), [
    ["orchestrator", "p/a", 3000, false, false, false], ["researcher", "p/b", 5000, false, false, true],
    ["researcher", "p/c", 100, false, true, true], ["orchestrator", "p/b", 4000, true, false, false]]);
  assert.deepEqual(totalsByModel(rows).map(t => [t.model, t.durationMs]), [["p/b", 9000], ["p/a", 3000], ["p/c", 100]]);
});
test("history: an interrupted reply does not keep counting", () => {
  const [row] = buildHistory([{ id: "s", running: false, messages: [m("coder", "a", 1000)] }], 999999);
  assert.equal(row.durationMs, 0); assert.equal(row.running, false);
});
test("duration format", () => { assert.deepEqual([2600, 65000, 3720000].map(formatDuration), ["2,6s", "1m 05s", "1h 02m"]); });
