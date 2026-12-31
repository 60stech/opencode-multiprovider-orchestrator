import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatStats, readStats, recordStats, sumStats } from "../src/gateway-stats.mjs";

const size = { parts: { istruzioni: 500, strumenti: 400, conversazione: 100, "risultati strumenti": 0 }, heavy: [{ name: "notebook", size: 300 }, { name: "read", size: 100 }] };
const usage = { prompt_tokens: 2000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 1000 } };
test("daily totals: tokens by group and part, tools sent and called, old days dropped", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-stats-")), file = join(dir, "sub", "s.json"); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const now = new Date(2026, 5, 15, 12).getTime(), put = (at, called = []) => recordStats({ target: "mpo/coding", size, usage, called }, { file, now: at });
  for (let i = 0; i < 20; i++) put(now, i ? ["unknown"] : ["read"]);
  put(now - 10 * 86_400_000);
  const s = sumStats(readStats(file), 7, now);
  assert.deepEqual(s.models["mpo/coding"], { requests: 20, input: 40000, cached: 20000, output: 1000 }); assert.equal(sumStats(readStats(file), 30, now).models["mpo/coding"].requests, 21);
  assert.equal(s.parts.strumenti.tokens, 16000); assert.deepEqual(s.tools, { notebook: { sent: 20, tokens: 12000, called: 0 }, read: { sent: 20, tokens: 4000, called: 1 } });
  const text = formatStats(s, 7).join("\n"); assert.match(text, /20 richieste/); assert.match(text, /50% da cache/); assert.match(text, /1 strumenti, circa 600 token a richiesta\.\n  notebook\n/);
  for (let i = 1; i < 95; i++) put(now + i * 86_400_000); assert.equal(Object.keys(readStats(file).days).length, 90);
  assert.ok(!Object.keys(JSON.parse(readFileSync(file, "utf8")).days).includes("2026-06-05"));
  writeFileSync(file, "rotto"); assert.deepEqual(readStats(file), { days: {} }); assert.match(formatStats(sumStats({ days: {} }), 30)[0], /Nessuna richiesta/);
});
