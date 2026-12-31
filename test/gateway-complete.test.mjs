import test from "node:test";
import assert from "node:assert/strict";
import { cleanCompletion, parseCompletion } from "../src/gateway-complete.mjs";

const fail = (status, message) => Object.assign(new Error(message), { status }), parse = (b) => parseCompletion({ model: "mpo/autocomplete", ...b }, fail);
test("both ways of sending the text around the cursor", () => {
  assert.deepEqual(parse({ prompt: "a(", suffix: ")", stop: "\n\n", max_tokens: 9999, stream: true }), { prefix: "a(", suffix: ")", stop: ["\n\n"], maxTokens: 512, stream: true });
  const m = parse({ prompt: ["// ctx\n<fim_prefix>a(<fim_suffix>)<fim_middle>"] }); assert.deepEqual([m.prefix, m.suffix], ["// ctx\na(", ")"]);
  assert.equal(parse({ prompt: "<|fim_prefix|>x<|fim_suffix|>y<|fim_middle|>" }).suffix, "y");
  const long = parse({ prompt: "x".repeat(9000) + "END", suffix: "S" + "y".repeat(9000) }); assert.ok(long.prefix.endsWith("END") && long.prefix.length === 8000 && long.suffix.length === 3000);
  assert.throws(() => parse({ prompt: 1 }), { status: 400 }); assert.throws(() => parse({ prompt: ["a", "b"] }), { status: 400 }); assert.throws(() => parse({ prompt: "a", model: "gpt" }), { status: 404 });
});
test("only the missing text is left", () => {
  const c = (text, prefix = "", suffix = "", stop) => cleanCompletion(text, { prefix, suffix, stop });
  assert.equal(c("```js\nreturn 1;\n```"), "return 1;"); assert.equal(c("  return Math.min(a, b)", "f() {\n  return Math."), "min(a, b)");
  assert.equal(c("return a;\n}", "f() {\n  ", "\n}\n"), "return a;"); assert.equal(c("return a;\n  }", "if (a) {\n    ", "\n}\n"), "return a;\n  }", "another block closes here");
  assert.equal(c("a + b;\n}\nadd(1);", "return ", "\n}\nadd(1);"), "a + b;"); assert.equal(c("x)", "f(", ")"), "x)"); assert.equal(c("one\n\ntwo", "", "", ["\n\n"]), "one"); assert.equal(c(" \n"), "");
});
