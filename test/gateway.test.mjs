import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createSupervisor } from "../src/gateway-supervisor.mjs";
import { convertMessages, createGatewayBridge, toolAliases } from "../src/gateway-bridge.mjs";
import { createEngine, createResilientEngine, createGatewayServer, createKey, isLoopback, modelsFor, parseRequest, readKeyHash } from "../src/gateway.mjs";

const KEY = "mpo_test", keyHash = createHash("sha256").update(KEY).digest("hex");
const tokens = { input: 10, output: 4, reasoning: 1, cache: { read: 5, write: 0 } };
const tool = (name) => ({ type: "function", function: { name, description: "d", parameters: { type: "object", properties: { path: { type: "string" } } } } });

/** script(session, emit, call): what the fake OpenCode does with each prompt. */
async function setup(t, script, options = {}) {
  const calls = [], sessions = new Map(), waiting = []; let push;
  const queue = []; const emit = (type, data) => { queue.push({ type, data }); push?.(); };
  const record = (name) => (input) => { calls.push([name, input]); };
  const client = {
    event: { async *subscribe({ signal }) { yield { type: "server.connected", data: {} }; while (!signal.aborted) { while (queue.length) yield queue.shift(); await new Promise((r) => { push = r; signal.addEventListener("abort", r, { once: true }); }); } } },
    session: {
      create: async (input) => { const s = { id: `s${sessions.size + 1}`, ...input }; sessions.set(s.id, s); calls.push(["create", input]); return s; },
      get: async ({ sessionID }) => sessions.get(sessionID),
      prompt: async (input) => { calls.push(["prompt", input]); setTimeout(() => script({ id: input.sessionID, emit: (type, data = {}) => emit(`session.${type}`, { sessionID: input.sessionID, ...data }), raw: emit, sessions, calls }), 0); },
      remove: async (input) => { calls.push(["remove", input]); },
      interrupt: async (input) => { calls.push(["interrupt", input]); emit("session.step.failed", { sessionID: input.sessionID, tokens }); emit("session.execution.interrupted", { sessionID: input.sessionID }); },
    },
    permission: { reply: async (input) => { calls.push(["reply", input]); waiting.shift()?.(); } },
  };
  const rpc = { gatewayPrepare: async (input) => { calls.push(["prepare", input]); return { aliases: Object.fromEntries((input.chat?.tools || []).map((x) => [x.function.name, `client_${x.function.name}`])) }; }, gatewayRelease: async (i) => record("release")(i) };
  const logs = [], stats = [], engine = { hasAgent: async () => options.completer !== false, ...createEngine({ client, rpc, directory: "/w", ...options }) }, server = createGatewayServer({ engine, keyHash, record: (x) => stats.push(x), log: (l) => logs.push(l), maxConcurrent: options.maxConcurrent });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => { engine.close(); server.close(); server.closeAllConnections(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (body, init = {}) => fetch(`${url}/v1/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${KEY}` }, body: typeof body === "string" ? body : JSON.stringify(body), ...init });
  const complete = (path, body, init = {}) => fetch(`${url}/v1/${path}`, { method: "POST", headers: { authorization: `Bearer ${KEY}` }, body: JSON.stringify({ model: "mpo/autocomplete", ...body }), ...init });
  return { url, post, complete, stats, calls, logs, waiting, of: (name) => calls.filter(([n]) => n === name).map(([, i]) => i) };
}
const answer = (...texts) => ({ emit }) => { emit("step.started"); for (const delta of texts) emit("text.delta", { delta }); emit("step.ended", { tokens, finish: "stop" }); emit("execution.succeeded"); };
const user = (content) => ({ role: "user", content });
const sse = async (r) => (await r.text()).split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).map((l) => l === "[DONE]" ? l : JSON.parse(l));

test("only requests with the right key are served, and errors have the OpenAI shape", async (t) => {
  const s = await setup(t, answer("x"));
  for (const headers of [{}, { authorization: "Bearer wrong" }]) {
    const r = await fetch(`${s.url}/v1/models`, { headers }); assert.equal(r.status, 401); assert.equal((await r.json()).error.code, "invalid_api_key");
  }
  const models = await (await fetch(`${s.url}/v1/models`, { headers: { authorization: `Bearer ${KEY}` } })).json();
  assert.deepEqual(models.data.map((m) => m.id), ["mpo/agent", "mpo/auto", "mpo/coding", "mpo/research", "mpo/review", "mpo/autocomplete"]);
  assert.deepEqual(await (await fetch(`${s.url}/health`)).json(), { ok: true });
  assert.equal((await s.post("{")).status, 400);
  assert.equal((await s.post({ model: "gpt-x", messages: [user("a")] })).status, 404);
  assert.equal((await s.post({ model: "toString", messages: [user("a")] })).status, 404);
  assert.equal(s.calls.length, 0, "nothing reaches OpenCode");
});

test("a chat request answers whole or streamed, with token counts", async (t) => {
  const s = await setup(t, answer("ciao ", "mondo"));
  const body = { model: "mpo/coding", messages: [{ role: "system", content: "S" }, user("hi")], temperature: 0.2, max_tokens: 50 };
  const whole = await (await s.post(body)).json();
  assert.equal(whole.choices[0].message.content, "ciao mondo"); assert.equal(whole.choices[0].finish_reason, "stop");
  assert.deepEqual([whole.usage.prompt_tokens, whole.usage.completion_tokens, whole.usage.total_tokens], [15, 5, 20]);
  const events = await sse(await s.post({ ...body, stream: true, stream_options: { include_usage: true } }));
  assert.deepEqual(events.slice(0, 4).map((e) => e.choices[0].delta.content), ["", "ciao ", "mondo", undefined]);
  assert.equal(events[3].choices[0].finish_reason, "stop"); assert.equal(events[4].usage.total_tokens, 20); assert.equal(events[5], "[DONE]");
  assert.deepEqual(s.of("prepare")[0].chat.options, { temperature: 0.2, maxTokens: 50 });
  const [first, second] = s.of("create");
  assert.deepEqual([first.agent, first.parentID, second.agent, second.parentID], ["coder", undefined, "coder", undefined]);
  assert.equal(first.permissions[0].action, "mpo_client");
  assert.equal(s.of("release").length, 2); assert.ok(!s.logs.join().includes("ciao"), "no content in the log");
});

test("tool calls go back to the client under their own names and are not run here", async (t) => {
  const s = await setup(t, ({ emit }) => {
    emit("step.started"); emit("text.delta", { delta: "leggo" });
    for (const id of ["a", "b"]) { emit("tool.input.started", { id, name: "client_read" }); emit("tool.input.ended", { id, text: `{"path":"${id}"}` }); }
    emit("step.streamed");
  });
  const body = { model: "mpo/coding", messages: [user("x")], tools: [tool("read")] };
  const whole = await (await s.post(body)).json();
  assert.equal(whole.choices[0].finish_reason, "tool_calls"); assert.equal(whole.usage.total_tokens, 20);
  assert.deepEqual(whole.choices[0].message.tool_calls, [{ id: "a", type: "function", function: { name: "read", arguments: '{"path":"a"}' } }, { id: "b", type: "function", function: { name: "read", arguments: '{"path":"b"}' } }]);
  assert.equal(s.of("interrupt").length, 1);
  const events = await sse(await s.post({ ...body, stream: true }));
  assert.deepEqual(events.find((e) => e.choices?.[0].delta.tool_calls).choices[0].delta.tool_calls.map((c) => [c.index, c.id]), [[0, "a"], [1, "b"]]);
});

test("the agent keeps one session per conversation; branches and unknown histories get a new one", async (t) => {
  let n = 0; const s = await setup(t, (x) => answer(`r${++n}`)(x));
  const ask = async (messages) => (await (await s.post({ model: "mpo/agent", messages })).json()).choices[0].message;
  const first = [user("uno")], r1 = await ask(first), next = [...first, r1, user("due")];
  await ask(next); await ask(next); await ask([user("altro"), { role: "assistant", content: "mai visto" }, user("tre")]);
  assert.equal(s.of("create").length, 3);
  assert.deepEqual(s.of("prompt").map((p) => p.sessionID), ["s1", "s1", "s2", "s3"]);
  assert.equal(s.of("prompt")[1].text, "due"); assert.match(s.of("prompt")[2].text, /uno[\s\S]*r1[\s\S]*due/);
  assert.equal(s.of("create")[0].agent, "orchestrator"); assert.equal(s.of("prepare")[0].chat, undefined);
});

test("the agent's answer waits for helpers working in the background, and leaving stops them too", async (t) => {
  const s = await setup(t, ({ id, emit, raw }) => {
    emit("step.started"); emit("text.delta", { delta: "delego" });
    raw("session.created", { sessionID: "h", parentID: id }); raw("session.created", { sessionID: "stranger", parentID: "z" });
    raw("session.execution.started", { sessionID: "h" }); emit("execution.succeeded");
    setTimeout(() => { raw("session.text.delta", { sessionID: "h", delta: "interno" }); raw("session.execution.succeeded", { sessionID: "h" }); emit("execution.started"); answer("ecco")({ emit }); }, 80);
  }, { wakeMs: 30 });
  assert.equal((await (await s.post({ model: "mpo/agent", messages: [user("x")] })).json()).choices[0].message.content, "delego\n\necco");
  const busy = await setup(t, ({ id, emit, raw }) => { raw("session.created", { sessionID: "h", parentID: id }); emit("text.delta", { delta: "a" }); emit("execution.succeeded"); }, { wakeMs: 30 });
  const ac = new AbortController(), r = await busy.post({ model: "mpo/agent", stream: true, messages: [user("x")] }, { signal: ac.signal });
  await new Promise((x) => setTimeout(x, 80)); ac.abort(); await r.text().catch(() => {});
  for (let i = 0; i < 50 && busy.of("interrupt").length < 2; i++) await new Promise((x) => setTimeout(x, 10));
  assert.ok(["s1", "h"].every((id) => busy.of("interrupt").some((x) => x.sessionID === id)));
});

for (const autoApprove of [false, true]) test(`confirmations asked by the agent or its helpers are ${autoApprove ? "granted on request" : "refused"}; others are left alone`, async (t) => {
  const s = await setup(t, async ({ id, emit, raw, sessions }) => {
    sessions.set("child", { id: "child", parentID: id }); sessions.set("mine", { id: "mine" });
    emit("step.started"); raw("permission.asked", { id: "p0", sessionID: "mine" }); 
    await new Promise((r) => { s.waiting.push(r); raw("permission.asked", { id: "p1", sessionID: "child" }); });
    answer("fatto")({ emit });
  }, { autoApprove });
  await (await s.post({ model: "mpo/agent", messages: [user("x")] })).json();
  assert.deepEqual(s.of("reply").map((r) => [r.requestID, r.decision]), [["p1", autoApprove ? "once" : "reject"]]);
});

test("failures: before any text the status says it, after some text the stream ends with an error", async (t) => {
  const s = await setup(t, ({ emit }) => { emit("step.started"); emit("execution.failed", { error: { status: 429, message: "limite" } }); });
  const r = await s.post({ model: "mpo/coding", stream: true, messages: [user("x")] });
  assert.equal(r.status, 429); assert.match((await r.json()).error.message, /limite/);
  const cut = await setup(t, ({ emit }) => { emit("step.started"); emit("text.delta", { delta: "meta" }); emit("retry.scheduled", { error: { message: "caduto" } }); });
  const events = await sse(await cut.post({ model: "mpo/coding", stream: true, messages: [user("x")] }));
  assert.equal(events.at(-1).error.code, "upstream_interrupted"); assert.ok(!events.includes("[DONE]"));
});

test("a retry before any text is invisible: the fallback model answers", async (t) => {
  const s = await setup(t, ({ emit }) => { emit("step.started"); emit("retry.scheduled", { error: {} }); answer("dal secondo")({ emit }); });
  assert.equal((await (await s.post({ model: "mpo/coding", messages: [user("x")] })).json()).choices[0].message.content, "dal secondo");
});

test("a client that leaves stops the work; too many requests are refused", async (t) => {
  const s = await setup(t, ({ emit }) => { emit("step.started"); emit("text.delta", { delta: "a" }); }, { maxConcurrent: 1 });
  const ac = new AbortController(), r = await s.post({ model: "mpo/coding", stream: true, messages: [user("x")] }, { signal: ac.signal });
  assert.equal((await s.post({ model: "mpo/coding", messages: [user("y")] })).status, 429);
  ac.abort(); await r.text().catch(() => {});
  for (let i = 0; i < 50 && !s.of("release").length; i++) await new Promise((x) => setTimeout(x, 10));
  assert.ok(s.of("interrupt").length); assert.equal(s.of("release").length, 1);
});

test("what cannot be honoured is refused, not ignored", () => {
  const base = { model: "mpo/coding", messages: [user("x")] };
  for (const extra of [{ n: 2 }, { response_format: { type: "json_object" } }, { tool_choice: "required" }, { messages: [] }, { tools: [{ type: "web" }] }, { messages: [user([{ type: "image_url", image_url: {} }])] }])
    assert.throws(() => parseRequest({ ...base, ...extra }), (e) => e.status === 400, JSON.stringify(extra));
  assert.deepEqual(parseRequest({ ...base, tools: [tool("a")], tool_choice: "none" }).tools, []);
  assert.throws(() => parseRequest({ ...base, model: "mpo/agent", tools: [tool("edit")] }), /mpo\/coding/);
});

test("from the network the model that works on this computer's files is neither listed nor usable", () => {
  const base = { model: "mpo/agent", messages: [user("x")] };
  assert.ok(modelsFor(true).includes("mpo/agent")); assert.deepEqual(modelsFor(false), ["mpo/auto", "mpo/coding", "mpo/research", "mpo/review", "mpo/autocomplete"]);
  assert.equal(parseRequest(base).spec.agent, "orchestrator");
  assert.throws(() => parseRequest(base, { local: false }), (e) => e.status === 403 && e.code === "local_only");
  assert.ok(parseRequest({ ...base, model: "mpo/coding" }, { local: false }));
  assert.deepEqual(["127.0.0.1", "::1", "::ffff:127.0.0.1", "192.168.1.9", "::ffff:10.0.0.2", undefined].map(isLoopback), [true, true, true, false, false, false]);
});

test("the key is stored only as a hash and a new one replaces it", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mpo-api-")), file = join(dir, "x", "api.json"); t.after(() => rmSync(dir, { recursive: true }));
  assert.equal(readKeyHash(file), null);
  const key = createKey(file), hash = readKeyHash(file);
  assert.ok(key.length > 40 && !readFileSync(file, "utf8").includes(key)); assert.equal(hash, createHash("sha256").update(key).digest("hex"));
  createKey(file); assert.notEqual(readKeyHash(file), hash);
});

test("messages: system apart, tool results grouped and tied to their call", () => {
  const call = (id) => ({ id, type: "function", function: { name: "read", arguments: '{"path":"p"}' } });
  const r = convertMessages([{ role: "system", content: "S" }, user([{ type: "text", text: "u" }]), { role: "assistant", content: null, tool_calls: [call("1"), call("2")] }, { role: "tool", tool_call_id: "1", content: "A" }, { role: "tool", tool_call_id: "2", content: "B" }], { read: "client_read" });
  assert.equal(r.system, "S"); assert.deepEqual(r.messages.map((m) => m.role), ["user", "assistant", "tool"]);
  assert.deepEqual(r.messages[1].content[0], { type: "tool-call", id: "1", name: "client_read", input: { path: "p" } });
  assert.deepEqual(r.messages[2].content.map((p) => [p.id, p.name, p.result.value]), [["1", "client_read", "A"], ["2", "client_read", "B"]]);
});

test("plugin side: only the client's tools reach its request, and they never leak elsewhere", async () => {
  assert.deepEqual(toolAliases(["read", "mine"], new Set(["read"])), { read: "client_read", mine: "mine" });
  assert.throws(() => toolAliases(["no spaces"], new Set()));
  let build, hook; const builtin = ["read", "question"], described = {}; let current = [];
  const refresh = () => { current = [...builtin]; build({ add: (d) => { current.push(d.name); described[d.name] = d.description; assert.equal(d.options.permission, "mpo_client"); } }); };
  const bridge = await createGatewayBridge({ tool: { transform: async (f) => { build = f; refresh(); }, reload: async () => refresh(), list: async () => current.map((id) => ({ id })) }, session: { hook: async (n, f) => { if (n === "context") hook = f; } } });
  const event = (sessionID) => ({ sessionID, tools: Object.fromEntries(current.map((n) => [n, { description: described[n] ?? "", input: {} }])), system: [{ type: "text", text: "OpenCode" }], messages: [user("vecchio")], options: {} });
  const { aliases } = await bridge.gatewayPrepare({ sessionID: "c", chat: { messages: [{ role: "system", content: "S" }, user("nuovo")], tools: [tool("read")], options: { temperature: 0 } } });
  assert.deepEqual(aliases, { read: "client_read" });
  const chat = event("c"); hook(chat);
  assert.deepEqual(Object.keys(chat.tools), ["client_read"]); assert.ok(chat.tools.client_read.input.properties.path);
  assert.deepEqual([chat.system[0].text, chat.messages[0].content[0].text, chat.options.temperature], ["S", "nuovo", 0]);
  assert.deepEqual((await bridge.gatewayPrepare({ sessionID: "x", chat: { messages: [user("a")], tools: [tool("execute")] } })).aliases, { execute: "client_execute" });
  const foreign = event("x"); foreign.tools.client_execute.description = "someone else's"; assert.throws(() => hook(foreign), /client_execute/);
  const other = event("other"); hook(other); assert.deepEqual(Object.keys(other.tools), builtin); assert.equal(other.system[0].text, "OpenCode");
  await bridge.gatewayPrepare({ sessionID: "agent" }); const agent = event("agent"); hook(agent); assert.deepEqual(Object.keys(agent.tools), ["read"]);
});

test("plugin side: an option the model refuses is left out, then remembered", async () => {
  const hooks = {}, bridge = await createGatewayBridge({ tool: { transform: async () => {}, reload: async () => {}, list: async () => [] }, session: { hook: async (n, f) => { hooks[n] = f; } } });
  const auto = { providerID: "github-copilot", id: "auto" }, error = { type: "provider.invalid-request", status: 400, message: "Unsupported parameter: 'temperature' is not supported with this model." };
  const ask = async (sessionID, model = auto) => { await bridge.gatewayPrepare({ sessionID, chat: { messages: [user("a")], options: { temperature: 0.1, maxTokens: 9 } } }); return again(sessionID, model); };
  const again = (sessionID, model = auto) => { const e = { sessionID, model, tools: {}, system: [], messages: [], options: {} }; hooks.context(e); return e.options; };
  const fail = (sessionID, error) => { const e = { sessionID, model: { providerID: "github-copilot", id: "gpt-6-luna" }, error, decision: { retry: false } }; hooks.retry(e); return e.decision; };
  assert.deepEqual(await ask("s1"), { temperature: 0.1, maxTokens: 9 });
  assert.deepEqual(fail("s1", error), { retry: true, delay: 0 }); assert.deepEqual(again("s1"), { maxTokens: 9 });
  assert.deepEqual(fail("s1", error), { retry: false }, "never twice for the same option");
  assert.deepEqual(await ask("s2"), { maxTokens: 9 }, "next requests do not fail first");
  assert.deepEqual(await ask("s3", { providerID: "x", id: "y" }), { temperature: 0.1, maxTokens: 9 }, "other models keep it");
  assert.deepEqual(fail("s3", { status: 400, message: "Bad request" }), { retry: false }); assert.deepEqual(fail("nobody", error), { retry: false });
});

const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(f()); };
function supervise(t, { up = null, onStart, startTimeoutMs = 200 } = {}) {
  const s = { up, starts: 0, live: [], closed: 0, logs: [] };
  s.sup = createSupervisor({ intervalMs: 5, startTimeoutMs, maxDelayMs: 20, discover: async () => s.up && { url: s.up }, log: (l) => s.logs.push(l),
    start: async () => { s.starts += 1; await onStart?.(s); }, onConnect: async (e) => { s.live.push(e.url); return { url: e.url, close: () => { s.closed += 1; } }; } });
  t.after(() => s.sup.close());
  return s;
}

test("OpenCode is started when missing, left alone when running", async (t) => {
  const off = supervise(t, { onStart: (s) => { s.up = "a"; } }); await off.sup.open();
  assert.deepEqual([off.starts, (await off.sup.get()).url], [1, "a"]);
  const on = supervise(t, { up: "b" }); await on.sup.open(); await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual([on.starts, on.live.length], [0, 1]);
});

test("when OpenCode closes it is started again, and waiting requests get the new one", async (t) => {
  let n = 0; const s = supervise(t, { onStart: async (x) => { await new Promise((r) => setTimeout(r, 20)); x.up = `run${++n}`; } });
  await s.sup.open(); s.up = null; await until(() => s.closed === 1);
  assert.equal((await s.sup.get()).url, "run2"); assert.equal(s.starts, 2);
  s.up = "elsewhere"; await until(() => s.live.at(-1) === "elsewhere"); assert.equal(s.starts, 2, "restarted by someone else: only reconnects");
});

test("a failed restart is tried again; stopping the API stops the watching", async (t) => {
  const s = supervise(t, { up: "a", onStart: (x) => { if (x.starts < 3) throw new Error("no"); x.up = "b"; } });
  await s.sup.open(); s.up = null; assert.equal((await s.sup.get(1)).url, "a");
  await until(() => s.live.at(-1) === "b"); assert.equal(s.starts, 3); assert.ok(s.logs.some((l) => /Riprovo/.test(l)));
  s.sup.close(); s.up = null; const { starts } = s; await new Promise((r) => setTimeout(r, 60)); assert.equal(s.starts, starts);
  assert.equal(await s.sup.get(), null);
  const never = supervise(t, { startTimeoutMs: 20 }); await assert.rejects(never.sup.open(), /in tempo/);
});

test("a request running while OpenCode closes ends with an error instead of hanging", async () => {
  const ac = new AbortController(), client = { event: { async *subscribe({ signal }) { yield { type: "server.connected" }; await new Promise((r) => signal.addEventListener("abort", r, { once: true })); } }, session: { create: async () => ({ id: "s" }), prompt: async () => {}, interrupt: async () => {} } };
  const engine = createEngine({ client, rpc: { gatewayPrepare: async () => ({ aliases: {} }), gatewayRelease: async () => {} }, directory: "/w" });
  const running = engine.run(parseRequest({ model: "mpo/coding", messages: [user("x")] }), { emit() {}, signal: ac.signal });
  setTimeout(() => engine.close(), 20); await assert.rejects(running, (e) => e.code === "opencode_disconnected");
});

test("a request that finds OpenCode closed starts again on the new one, never twice when the agent had begun", async () => {
  const lost = (prompted) => Object.assign(new Error("Transport: fetch failed"), { prompted });
  const attempt = async (model, first) => {
    const runs = []; let current = { run: async (_, o) => { runs.push("old"); return first(o); } };
    const engine = createResilientEngine({ get: async () => current, recheck: async () => { current = { run: async () => { runs.push("new"); return "ok"; } }; } });
    const r = await engine.run(parseRequest({ model, messages: [user("x")] }), { emit() {}, signal: new AbortController().signal }).catch((e) => e.code || e.message);
    return [r, runs.join()];
  };
  assert.deepEqual(await attempt("mpo/agent", () => { throw lost(false); }), ["ok", "old,new"]);
  assert.deepEqual(await attempt("mpo/coding", () => { throw lost(true); }), ["ok", "old,new"]);
  assert.deepEqual(await attempt("mpo/agent", () => { throw lost(true); }), ["opencode_disconnected", "old"]);
  assert.deepEqual(await attempt("mpo/coding", (o) => { o.emit({ text: "a" }); throw lost(true); }), ["opencode_disconnected", "old"]);
  assert.deepEqual(await attempt("mpo/coding", () => { throw new Error("bug"); }), ["bug", "old"]);
});

test("autocomplete: both formats, one session each, removed afterwards", async (t) => {
  const s = await setup(t, answer("```js\nreturn a;\n```"));
  const fim = await sse(await s.complete("fim/completions", { prompt: "f(a) {\n  ", suffix: "\n}", stream: true }));
  assert.deepEqual([fim.map((x) => x.choices?.[0].delta.content ?? x), fim[1].choices[0].finish_reason], [["return a;", "", "[DONE]"], "stop"]);
  const plain = await (await s.complete("completions", { prompt: "f(a) {\n  ", suffix: "\n}" })).json(); assert.deepEqual([plain.object, plain.choices[0].text], ["text_completion", "return a;"]);
  assert.equal(s.of("create")[0].agent, "completer"); assert.deepEqual(s.of("remove").map((x) => x.sessionID), ["s1", "s2"]); assert.equal(s.of("prepare")[0].chat.options.maxTokens, 256);
  assert.deepEqual(s.stats.map((x) => x.target), ["mpo/autocomplete", "mpo/autocomplete"]); assert.ok(!s.logs.join().includes("return"), "no code in the log");
  assert.equal((await s.post({ model: "mpo/autocomplete", messages: [user("a")] })).status, 400);
  assert.equal((await fetch(`${s.url}/v1/fim/completions`, { method: "POST", body: "{}" })).status, 401);
});
test("autocomplete: a failure gives no suggestion and a pause; a closed request is stopped", async (t) => {
  const s = await setup(t, ({ emit }) => emit("execution.failed", { error: { message: "no credits", status: 402 } }));
  for (let i = 0; i < 3; i++) { const r = await s.complete("fim/completions", { prompt: "a" }); assert.equal(r.status, 200); assert.equal((await r.json()).choices[0].message.content, ""); }
  assert.equal(s.of("create").length, 1, "no request while resting"); assert.equal(s.logs.length, 1);
  const off = await setup(t, answer("x"), { completer: false }); assert.equal((await off.complete("completions", { prompt: "a" })).status, 404); assert.equal(off.calls.length, 0);
  const slow = await setup(t, () => {}), ac = new AbortController(), p = slow.complete("fim/completions", { prompt: "a" }, { signal: ac.signal }).catch(() => {});
  await until(() => slow.of("prompt").length); ac.abort(); await p; await until(() => slow.of("remove").length); assert.ok(slow.of("interrupt").length); assert.equal(slow.logs.length, 0);
});

test("a heavy request suggests `mpo tips` in the terminal, once", async (t) => {
  const heavy = { ...tokens, input: 60_000 }, s = await setup(t, ({ emit }) => { emit("step.started"); emit("text.delta", { delta: "ok" }); emit("step.ended", { tokens: heavy, finish: "stop" }); emit("execution.succeeded"); });
  for (let i = 0; i < 2; i++) { const r = await s.post({ model: "mpo/coding", messages: [user("a")] }); assert.equal(r.status, 200); assert.equal((await r.json()).choices[0].message.content, "ok"); }
  assert.equal(s.logs.filter((l) => l.includes("mpo tips")).length, 1);
});
