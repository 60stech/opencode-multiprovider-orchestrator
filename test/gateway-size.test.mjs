import test from "node:test";
import assert from "node:assert/strict";
import { describe, heaviest, measure } from "../src/gateway-size.mjs";

const tool = (name, size) => ({ type: "function", function: { name, description: "x".repeat(size) } });
const textOf = (c) => typeof c === "string" ? c : (c || []).map((p) => p.text ?? "").join("");
test("input is split by part using the provider's own count, without any content", () => {
  const m = measure([{ role: "system", content: "SEGRETO".repeat(100) }, { role: "user", content: [{ type: "text", text: "u".repeat(700) }] }, { role: "assistant", content: null, tool_calls: [] }, { role: "tool", content: "r".repeat(1400) }], [], textOf);
  assert.equal(describe(m, 28000), "~ istruzioni 7k · conversazione 7k · risultati strumenti 14k"); assert.doesNotMatch(describe(m, 28000), /SEGRETO/);
  assert.equal(describe(measure([{ role: "user", content: "u".repeat(400) }], [], textOf), undefined), "~ conversazione 100"); assert.equal(describe(measure([], [], textOf)), "");
});
test("the heaviest tools come first", () => {
  const m = measure([], [tool("piccolo", 10), tool("grande", 5000), tool("medio", 900)], textOf);
  assert.match(describe(m, 1000), /^~ strumenti 1k \(3\)$/); assert.match(heaviest(m, 0, 2), /^strumenti più pesanti: grande 1,3k, medio \d+$/);
});
