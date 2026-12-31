// OpenAI-compatible API in front of the running OpenCode: other PCs, VS Code and any client
// that accepts a base URL use the models chosen by MPO, with OpenCode's own accounts.
//   mpo/agent               OpenCode works on THIS computer: its agents, tools and files.
//                           Served only to programs of this computer, never to the network.
//   mpo/auto                as the three below; the group is chosen for each request
//   mpo/coding|research|review   only the model answers; tools and files are the client's
import http from "node:http";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { answerCommand, chatCommand, missedCommand } from "./gateway-chat.mjs";
import { cleanCompletion, COMPLETION_MODEL, completionMessages, parseCompletion } from "./gateway-complete.mjs";
import { describe, heaviest, measure } from "./gateway-size.mjs";
import { routeMessages } from "./gateway-route.mjs";
import { locateConfig } from "./config-locate.mjs";
import { benchmarkStore } from "./discovery.mjs";
import { loadBenchmarks } from "./pricing.mjs";
import { recordStats } from "./gateway-stats.mjs";
import { createSupervisor } from "./gateway-supervisor.mjs";
import { opencodeExec } from "./opencode-command.mjs";

export const DEFAULT_PORT = 4318;
export const MODELS = {
  "mpo/agent": { agent: "orchestrator", remote: true, about: "OpenCode completo su questo PC, con agenti e strumenti MPO" },
  "mpo/auto": { auto: true, about: "sceglie da solo tra Sviluppo, Analisi e Revisione (consigliato)" },
  "mpo/coding": { agent: "coder", about: "modelli del gruppo Sviluppo" },
  "mpo/research": { agent: "researcher", about: "modelli del gruppo Analisi" },
  "mpo/review": { agent: "reviewer", about: "modelli del gruppo Revisione" },
  [COMPLETION_MODEL]: { agent: "completer", completion: true, about: "suggerimenti mentre scrivi (Continue e simili)" },
};
const HEAVY_TOKENS = 50_000, HINT_EVERY_MS = 10 * 60_000;
const COMPLETION_TIMEOUT_MS = 5000, COMPLETION_REST_MS = 30_000, MAX_COMPLETIONS = 4;
const MAX_BODY = 16 * 1024 * 1024, PING_MS = 15_000, MAX_CONVERSATIONS = 200;

/* ---------- key ---------- */
export const keyFile = (home = homedir()) => join(home, ".mpo", "api.json");
const sha = (s) => createHash("sha256").update(s).digest();
/** Creates or replaces the key. Only its hash is kept: the key itself is shown once. */
export function createKey(file = keyFile()) {
  const key = `mpo_${randomBytes(32).toString("base64url")}`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ keyHash: sha(key).toString("hex"), createdAt: new Date().toISOString() }, null, 2) + "\n", { mode: 0o600 });
  return key;
}
export function readKeyHash(file = keyFile()) {
  if (!existsSync(file)) return null;
  const { keyHash } = JSON.parse(readFileSync(file, "utf8"));
  return /^[0-9a-f]{64}$/.test(keyHash || "") ? keyHash : null;
}
export const isLoopback = (host) => ["127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"].includes(host);
/** Models a caller may use: whoever comes from the network never gets the one that touches our files. */
export const modelsFor = (local) => Object.keys(MODELS).filter((id) => local || !MODELS[id].remote);

/* ---------- request ---------- */
export class ApiError extends Error {
  constructor(status, message, code = "invalid_request", type = status >= 500 ? "mpo_upstream_error" : "invalid_request_error") { super(message); Object.assign(this, { status, code, type }); }
}
const textOf = (content) => typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => p.text ?? "").join("") : "";

export function parseRequest(body, { local = true } = {}) {
  const spec = Object.hasOwn(MODELS, body?.model ?? "") ? MODELS[body.model] : null;
  if (!spec) throw new ApiError(404, `Modello sconosciuto: ${body?.model}. Disponibili: ${modelsFor(local).join(", ")}`, "model_not_found");
  if (!modelsFor(local).includes(body.model)) throw new ApiError(403, `${body.model} può essere usato solo dal PC che offre l'API. Dalla rete: ${modelsFor(false).join(", ")}`, "local_only", "permission_error");
  const { messages } = body;
  if (!Array.isArray(messages) || !messages.length) throw new ApiError(400, "messages deve contenere almeno un messaggio");
  for (const m of messages) {
    if (!["system", "developer", "user", "assistant", "tool"].includes(m?.role)) throw new ApiError(400, `Ruolo non supportato: ${m?.role}`);
    if (Array.isArray(m.content) && m.content.some((p) => typeof p?.text !== "string")) throw new ApiError(400, "Sono supportati solo messaggi di testo: immagini e allegati non ancora");
  }
  if ((body.n ?? 1) !== 1) throw new ApiError(400, "n può essere solo 1");
  if (body.response_format && body.response_format.type !== "text") throw new ApiError(400, "response_format non ancora supportato");
  let tools = body.tools || [];
  if (!Array.isArray(tools) || tools.some((t) => t?.type !== "function" || !t.function?.name)) throw new ApiError(400, "Sono supportati solo strumenti di tipo function");
  if (body.tool_choice === "none") tools = [];
  else if (body.tool_choice && body.tool_choice !== "auto") throw new ApiError(400, "tool_choice può essere solo auto o none");
  // An editor would believe its own files were changed, while the work happens on this computer.
  if (spec.remote && tools.length) throw new ApiError(400, "mpo/agent lavora sui file del PC che offre l'API, non sui tuoi: per usare gli strumenti e i file di questo client scegli mpo/auto, mpo/coding, mpo/research o mpo/review", "client_tools_not_supported");
  if (spec.remote && !messages.some((m) => m.role === "user")) throw new ApiError(400, "Serve almeno un messaggio dell'utente");
  const options = {};
  for (const [from, to] of [["temperature", "temperature"], ["top_p", "topP"], ["max_tokens", "maxTokens"], ["max_completion_tokens", "maxTokens"]]) if (Number.isFinite(body[from])) options[to] = body[from];
  if (spec.completion) throw new ApiError(400, `${COMPLETION_MODEL} serve solo per l'autocompletamento (/v1/fim/completions o /v1/completions)`);
  const target = spec.auto ? routeMessages(messages, textOf) : body.model;
  return { model: body.model, target, spec: MODELS[target], messages, tools, options, stream: body.stream === true, includeUsage: body.stream_options?.include_usage === true };
}

const toUsage = (t) => { const prompt = t.input + t.cacheRead + t.cacheWrite, completion = t.output + t.reasoning; return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion, prompt_tokens_details: { cached_tokens: t.cacheRead } }; };

/* ---------- OpenCode ---------- */
/** One event subscription for every request: opened before the first session, reopened when it drops. */
export function createEvents(client) {
  const listeners = new Set(), ac = new AbortController();
  let ready = null;
  const lost = () => { for (const l of [...listeners]) l({ type: "gateway.disconnected", data: {} }); };
  const open = () => ready ??= new Promise((resolve, reject) => {
    (async () => {
      const stream = client.event.subscribe({ signal: ac.signal });
      for await (const event of stream) { if (event.type === "server.connected") resolve(); for (const l of [...listeners]) l(event); }
      throw new Error("collegamento chiuso");
    })().catch((e) => { ready = null; reject(e); if (!ac.signal.aborted) lost(); });
  });
  return { open, on: (l) => { listeners.add(l); return () => listeners.delete(l); }, close: () => { ac.abort(); lost(); } };
}

export function createEngine({ client, rpc, directory, events = createEvents(client), autoApprove = false, wakeMs = 5000, conversations = new Map() }) {
  const location = { directory };
  const conversationKey = (messages) => createHash("sha256").update(JSON.stringify(messages.map((m) => [m.role, textOf(m.content)]))).digest("hex");

  async function belongsTo(sessionID, root) {
    for (let id = sessionID, i = 0; id && i < 10; i++) { if (id === root) return true; id = (await client.session.get({ sessionID: id })).parentID; }
    return false;
  }

  /** Runs one request. emit: { text } | { reasoning } | { toolCalls }. Resolves with { finish, usage }. */
  async function run(request, { emit, signal }) {
    const { spec, messages } = request;
    await events.open();
    signal.throwIfAborted();
    const previous = spec.remote ? conversations.get(conversationKey(messages.slice(0, -1))) : null;
    const lastUser = messages.at(-1);
    if (spec.remote && lastUser.role !== "user") throw new ApiError(400, "L'ultimo messaggio deve essere dell'utente");
    let sessionID = previous, aliases = {};
    if (previous) conversations.delete(conversationKey(messages.slice(0, -1))); // a second branch of the same chat gets its own session
    if (!sessionID) {
      const title = spec.remote ? `API · ${textOf(lastUser.content).replace(/\s+/g, " ").slice(0, 60)}` : `API · ${request.target}`;
      // No parentID here: OpenCode treats a child session as a subagent and, on completion,
      // injects <background-result> into the parent and wakes it. These are independent API chats.
      sessionID = (await client.session.create({ title, agent: spec.agent, location, ...(spec.remote ? {} : { permissions: [{ action: "mpo_client", resource: "*", effect: "allow" }] }) })).id;
    }
    const giveBack = (e) => { if (previous) conversations.set(conversationKey(messages.slice(0, -1)), previous); throw e; };
    ({ aliases } = await rpc.gatewayPrepare({ sessionID, ...(spec.remote ? {} : { chat: { messages, tools: request.tools, options: request.options } }) }).catch(giveBack));
    const originalName = Object.fromEntries(Object.entries(aliases).map(([name, alias]) => [alias, name]));

    // The bridge replaces the messages of a chat: its text never goes through OpenCode's own prompt.
    let prompt = spec.remote ? textOf(lastUser.content) || "Continua." : "Richiesta API";
    if (spec.remote && !previous && messages.length > 1) {
      const earlier = messages.slice(0, -1).filter((m) => textOf(m.content)).map((m) => `[${m.role}]\n${textOf(m.content)}`).join("\n\n");
      if (earlier) prompt = `Conversazione precedente, come contesto:\n\n${earlier}\n\nRichiesta attuale:\n${prompt}`;
    }
    const tokens = { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 };
    let prompted = false, cost = 0;
    let off, answer = "", stepText = false, sent = false, finish = "stop", stopped = false;
    const names = new Map(), calls = [];
    // Helpers work in the background: the agent goes idle, then their result wakes it up again.
    const helpers = new Map(); let idle = false, wake = null, resultPending = false;
    const interrupt = () => Promise.all([sessionID, ...[...helpers].filter(([, busy]) => busy).map(([id]) => id)].map((id) => client.session.interrupt({ sessionID: id }).catch(() => {})));
    try {
      await new Promise((resolve, reject) => {
        const onAbort = () => { interrupt(); reject(signal.reason ?? new Error("Richiesta annullata")); };
        if (signal.aborted) return onAbort(); // while the session was being prepared
        signal.addEventListener("abort", onAbort, { once: true });
        const count = (t) => { if (!t) return; tokens.input += t.input; tokens.output += t.output; tokens.reasoning += t.reasoning; tokens.cacheRead += t.cache.read; tokens.cacheWrite += t.cache.write; };
        const settle = () => {
          clearTimeout(wake);
          if (!idle || [...helpers.values()].some(Boolean)) return;
          if (resultPending) wake = setTimeout(resolve, wakeMs); else resolve();
        };
        off = events.on((event) => {
          const d = event.data || {};
          if (event.type === "gateway.disconnected") return reject(new ApiError(502, "OpenCode si è chiuso durante la risposta: ripeti la richiesta", "opencode_disconnected"));
          if (event.type === "permission.asked") {
            belongsTo(d.sessionID, sessionID).then((mine) => mine && client.permission.reply({ sessionID: d.sessionID, requestID: d.id, decision: autoApprove ? "once" : "reject", ...(autoApprove ? {} : { message: "Azione non autorizzata tramite API: serve una conferma e nessuno può darla da qui." }) })).catch(() => {});
            return;
          }
          if (spec.remote && event.type === "session.created" && (d.info?.parentID ?? d.parentID) && [sessionID, ...helpers.keys()].includes(d.info?.parentID ?? d.parentID)) { helpers.set(d.sessionID ?? d.info.id, true); return; }
          if (helpers.has(d.sessionID)) {
            if (event.type === "session.execution.started") helpers.set(d.sessionID, true);
            else if (/^session\.execution\.(succeeded|failed|interrupted)$/.test(event.type)) { helpers.set(d.sessionID, false); resultPending = true; settle(); }
            return;
          }
          if (d.sessionID !== sessionID || stopped && !/step\.failed|execution\./.test(event.type)) return;
          switch (event.type) {
            case "session.execution.started": idle = resultPending = false; clearTimeout(wake); break;
            case "session.step.started": stepText = false; break;
            case "session.text.delta": {
              // Answers of different steps would otherwise run into each other.
              const text = (!stepText && answer ? "\n\n" : "") + d.delta;
              stepText = sent = true; answer += text; emit({ text }); break;
            }
            case "session.reasoning.delta": emit({ reasoning: d.delta }); break;
            case "session.tool.input.started": names.set(d.id, d.name); break;
            case "session.tool.input.ended": if (!spec.remote) calls.push({ id: d.id, type: "function", function: { name: originalName[names.get(d.id)] ?? names.get(d.id), arguments: d.text || "{}" } }); break;
            case "session.step.streamed": if (calls.length) { stopped = true; finish = "tool_calls"; interrupt(); } break;
            case "session.step.ended": count(d.tokens); cost += d.cost || 0; if (d.finish === "length" || d.finish === "content-filter") finish = d.finish.replace("-", "_"); break;
            case "session.step.failed": count(d.tokens); break;
            // Another model would start its answer from the beginning, after text the client already has.
            case "session.retry.scheduled": if (sent && !spec.remote) { stopped = true; interrupt(); reject(new ApiError(502, `Risposta interrotta dal provider: ${d.error?.message || "errore"}`, "upstream_interrupted")); } break;
            case "session.execution.succeeded": idle = true; settle(); break;
            case "session.execution.interrupted": stopped ? resolve() : reject(new ApiError(502, "Richiesta interrotta da OpenCode", "interrupted")); break;
            case "session.execution.failed": reject(new ApiError(d.error?.status === 429 ? 429 : 502, `Nessun modello MPO ha risposto: ${d.error?.message || "errore del provider"}`, "cascade_exhausted", "mpo_upstream_error")); break;
          }
        });
        prompted = true;
        client.session.prompt({ sessionID, text: prompt }).catch(reject);
      });
      if (calls.length) emit({ toolCalls: calls });
      if (spec.remote) {
        conversations.set(conversationKey([...messages, { role: "assistant", content: answer }]), sessionID);
        if (conversations.size > MAX_CONVERSATIONS) conversations.delete(conversations.keys().next().value);
      }
      return { finish, usage: toUsage(tokens), cost };
    } catch (e) { const stopping = interrupt(); if (request.once) await stopping; throw Object.assign(e, { prompted }); }
    finally { off?.(); clearTimeout(wake); if (!spec.remote) await rpc.gatewayRelease({ sessionID }).catch(() => {});
      // Hundreds a day: they would bury the real sessions.
      if (request.once) await client.session.remove({ sessionID }).catch(() => {}); }
  }
  return { run, close: events.close };
}

/* ---------- HTTP ---------- */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on("data", (d) => { size += d.length; if (size > MAX_BODY) { reject(new ApiError(413, "Richiesta troppo grande", "body_too_large")); req.pause(); } else parts.push(d); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(parts).toString("utf8"))); } catch { reject(new ApiError(400, "Il corpo della richiesta non è JSON valido")); } });
    req.on("error", reject);
  });
}

export function createGatewayServer({ engine, keyHash, log = () => {}, maxConcurrent = 8, record = () => {} }) {
  const expected = Buffer.from(keyHash, "hex");
  let active = 0, lastTools = "", hinted = 0;
  const json = (res, status, value) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(value)); };
  const errorBody = (e) => ({ error: { message: e instanceof ApiError ? e.message : "Errore interno del gateway MPO", type: e.type || "mpo_error", code: e.code || "internal_error", param: null } });

  let completing = 0, restUntil = 0, warned = 0;
  async function complete(req, res, fim) {
    const c = parseCompletion(await readBody(req), (...a) => new ApiError(...a)), started = Date.now();
    if (!await engine.hasAgent("completer")) throw new ApiError(404, "Autocompletamento non configurato: con `mpo config --web` aggiungi un modello al gruppo Autocompletamento", "autocomplete_not_configured");
    const ac = new AbortController(), base = { id: `cmpl-${randomUUID()}`, created: Math.floor(started / 1000), model: COMPLETION_MODEL };
    // Every key pressed closes the request before: what it was doing is stopped.
    res.on("close", () => { if (!res.writableFinished) ac.abort(new Error("Client disconnesso")); });
    const late = setTimeout(() => ac.abort(new Error("nessuna risposta in tempo utile")), COMPLETION_TIMEOUT_MS);
    let text = "", usage = toUsage({ input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }), finish = "stop";
    // No suggestion is better than an error while typing: failures are only logged, and stop the requests for a while.
    if (completing < MAX_COMPLETIONS && Date.now() >= restUntil) {
      completing += 1;
      const messages = completionMessages(c);
      try {
        const done = await engine.run({ model: COMPLETION_MODEL, target: COMPLETION_MODEL, spec: MODELS[COMPLETION_MODEL], messages, tools: [], options: { maxTokens: c.maxTokens }, once: true }, { signal: ac.signal, emit: (part) => { if (part.text) text += part.text; } });
        ({ usage, finish } = done); text = cleanCompletion(text, c);
        log(`${COMPLETION_MODEL} ${Date.now() - started}ms ${usage.total_tokens} token${text ? "" : ", nessun suggerimento"}`);
        try { record({ target: COMPLETION_MODEL, size: measure(messages, [], textOf), usage, cost: done.cost }); } catch (e) { log(`   statistica non salvata: ${e.message}`); }
      } catch (e) {
        text = "";
        if (res.destroyed) return;
        if (!ac.signal.aborted) restUntil = Date.now() + COMPLETION_REST_MS;
        if (Date.now() - warned > COMPLETION_REST_MS) { warned = Date.now(); log(`${COMPLETION_MODEL} ${ac.signal.aborted ? "modello troppo lento, nessun suggerimento" : `in pausa ${COMPLETION_REST_MS / 1000} secondi: ${e.message}`}`); }
      } finally { completing -= 1; clearTimeout(late); }
    } else clearTimeout(late);
    if (!c.stream) return json(res, 200, { ...base, object: fim ? "chat.completion" : "text_completion", choices: [{ index: 0, finish_reason: finish, ...(fim ? { message: { role: "assistant", content: text } } : { text, logprobs: null }) }], usage });
    res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" });
    const chunk = (t, finish_reason) => res.write(`data: ${JSON.stringify({ ...base, object: fim ? "chat.completion.chunk" : "text_completion", choices: [{ index: 0, finish_reason, ...(fim ? { delta: { content: t } } : { text: t, logprobs: null }) }] })}\n\n`);
    if (text) chunk(text, null);
    chunk("", finish); res.end("data: [DONE]\n\n");
  }

  async function chat(req, res) {
    const request = parseRequest(await readBody(req), { local: isLoopback(req.socket.remoteAddress) }), started = Date.now(), command = chatCommand(request.messages, textOf);
    const missed = !command && missedCommand(request.messages, textOf); if (missed) log(missed);
    if (active >= maxConcurrent) throw new ApiError(429, "Troppe richieste contemporanee", "too_many_requests");
    const id = `chatcmpl-${randomUUID()}`, created = Math.floor(started / 1000), ac = new AbortController();
    const base = { id, created, model: request.model }, label = request.target === request.model ? request.model : `${request.model} → ${request.target}`;
    res.on("close", () => { if (!res.writableFinished) ac.abort(new Error("Client disconnesso")); });
    const chunk = (delta, finish_reason = null) => res.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
    const message = { role: "assistant", content: null }, called = [];
    let ping, open = false;
    const ownAnswer = async (_request, { emit }) => {
      emit({ text: await answerCommand(command, { source: engine.source, request, textOf }) });
      return { finish: "stop", usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } };
    };
    // Headers wait for the first output, so that a failure can still have its own HTTP status.
    const begin = () => { if (open) return; open = true; res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" }); chunk({ role: "assistant", content: "" }); };
    active += 1;
    try {
      if (request.stream) ping = setInterval(() => { begin(); res.write(": attendi\n\n"); }, PING_MS);
      const { finish, usage } = await (command ? ownAnswer : engine.run)(request, { signal: ac.signal, emit: (part) => {
        if (part.toolCalls) called.push(...part.toolCalls.map((c) => c.function.name));
        if (request.stream) {
          begin();
          if (part.text) chunk({ content: part.text });
          if (part.reasoning) chunk({ reasoning_content: part.reasoning });
          if (part.toolCalls) chunk({ tool_calls: part.toolCalls.map((c, index) => ({ index, ...c })) });
        } else {
          if (part.text) message.content = (message.content ?? "") + part.text;
          if (part.reasoning) message.reasoning_content = (message.reasoning_content ?? "") + part.reasoning;
          if (part.toolCalls) message.tool_calls = part.toolCalls;
        }
      } });
      if (request.stream) {
        begin(); chunk({}, finish);
        if (request.includeUsage) res.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [], usage })}\n\n`);
        res.end("data: [DONE]\n\n");
      } else json(res, 200, { ...base, object: "chat.completion", choices: [{ index: 0, message, finish_reason: finish }], usage });
      if (command) return log(`comando mpo ${command.name} ${Date.now() - started}ms, nessun modello chiamato`);
      log(`${label} ${finish} ${Date.now() - started}ms ${usage.total_tokens} token`);
      // mpo/agent uses OpenCode's own instructions and tools: the client's part would say little.
      if (!request.spec.remote) {
        const size = measure(request.messages, request.tools, textOf), names = size.heavy.map((t) => t.name).sort().join();
        log(`   ingresso ${describe(size, usage.prompt_tokens)}`);
        if (usage.prompt_tokens > HEAVY_TOKENS && Date.now() - hinted > HINT_EVERY_MS) { hinted = Date.now(); log("   richiesta pesante: scrivi `mpo tips` in quella chat per sapere cosa ridurre"); }
        if (names && names !== lastTools) log(`   ${heaviest(size, usage.prompt_tokens)}`);
        lastTools = names || lastTools;
        try { record({ target: request.target, size, usage, called }); } catch (e) { log(`   statistica non salvata: ${e.message}`); }
      }
    } catch (e) {
      if (ac.signal.aborted) return log(`${label} annullata dal client`);
      log(`${label} errore: ${e.message}`);
      if (!open) throw e;
      res.end(`data: ${JSON.stringify(errorBody(e))}\n\n`);
    } finally { clearInterval(ping); active -= 1; }
  }

  return http.createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname.replace(/\/+$/, "");
      if (path === "/health") return json(res, 200, { ok: true });
      const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || "")?.[1];
      if (!token || !timingSafeEqual(sha(token), expected)) throw new ApiError(401, "Chiave API MPO assente o errata", "invalid_api_key", "authentication_error");
      if (req.method === "GET" && path === "/v1/models") return json(res, 200, { object: "list", data: modelsFor(isLoopback(req.socket.remoteAddress)).map((id) => ({ id, object: "model", created: 0, owned_by: "mpo" })) });
      if (req.method === "POST" && path === "/v1/chat/completions") return await chat(req, res);
      if (req.method === "POST" && path === "/v1/fim/completions") return await complete(req, res, true);
      if (req.method === "POST" && path === "/v1/completions") return await complete(req, res, false);
      throw new ApiError(404, `Percorso non disponibile: ${req.method} ${path}`, "not_found");
    } catch (e) {
      if (!(e instanceof ApiError)) log(`errore: ${e.message}`);
      if (!res.headersSent) json(res, e.status || 500, errorBody(e)); else res.end();
    }
  });
}

const isDisconnection = (e) => e.code === "opencode_disconnected" || !(e instanceof ApiError) && /transport|fetch failed|ECONNREFUSED|ECONNRESET|socket/i.test(`${e.name} ${e.message}`);
/** Runs requests on the live OpenCode. One that met a closed OpenCode starts again on the new one, unless work may have been done already. */
export function createResilientEngine(supervisor) {
  const unavailable = () => new ApiError(503, "OpenCode non è disponibile: il servizio sta provando a riavviarlo, riprova tra poco", "opencode_unavailable");
  return { async source() { const live = await supervisor.get(); if (!live) throw unavailable(); return live.source; }, async hasAgent(name) { const live = await supervisor.get(); if (!live) throw unavailable(); return live.hasAgent(name); }, async run(request, { emit, signal }) {
    let sent = false;
    const options = { signal, emit: (part) => { sent = true; emit(part); } };
    const live = await supervisor.get();
    if (!live) throw unavailable();
    try { return await live.run(request, options); }
    catch (e) {
      if (signal.aborted || !isDisconnection(e)) throw e;
      const again = supervisor.recheck();
      // The agent may already have changed files: repeating is the user's choice.
      if (sent || request.spec.remote && e.prompted) throw new ApiError(502, "OpenCode si è chiuso durante la risposta e viene riavviato: controlla cosa ha già fatto e ripeti la richiesta", "opencode_disconnected");
      await again;
      const next = await supervisor.get();
      if (!next) throw unavailable();
      signal.throwIfAborted();
      return next.run(request, options);
    }
  } };
}

/** Uses this OpenCode for the folder; fails when the MPO agents are not there. */
async function connectEngine({ OpenCode, headers, endpoint, rpcDefinition, directory, autoApprove, conversations }) {
  const client = OpenCode.make({ baseUrl: endpoint.url, headers }), location = { directory }, wanted = Object.values(MODELS).filter((m) => !m.completion).map((m) => m.agent).filter(Boolean);
  // The first access to a folder answers before its plugins are loaded.
  let missing = wanted;
  for (let i = 0; i < 40 && missing.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 500));
    const agents = (await client.agent.list({ location })).data.map((a) => a.id);
    missing = wanted.filter((a) => !agents.includes(a));
  }
  if (missing.length) throw new Error(`in questa cartella mancano gli agenti MPO (${missing.join(", ")}): esegui \`mpo config\` e controlla che il plugin sia installato`);
  const api = client.rpc(rpcDefinition), rpc = Object.fromEntries(["gatewayPrepare", "gatewayRelease"].map((m) => [m, (input) => api[m](input, { location })]));
  // Asked at every key: the answer is kept for a few seconds, so a saved configuration still counts soon.
  let known = null;
  const hasAgent = async (name) => { if (!known || Date.now() - known.at > 10_000) known = { at: Date.now(), ids: (await client.agent.list({ location })).data.map((a) => a.id) }; return known.ids.includes(name); };
  return { hasAgent, ...createEngine({ client, rpc, directory, autoApprove, conversations }), source: { client, usage: () => api.usage({}, { location }), version: async () => (await api.fallbacks({ sessionIDs: [] }, { location })).version ?? null,
    // Read when asked: a configuration saved in the meantime counts.
    context: async (sessionIDs) => ({ config: locateConfig({ directory })?.config ?? null, benchmarks: await loadBenchmarks({ store: benchmarkStore }), fallbacks: (await api.fallbacks({ sessionIDs }, { location })).items }) } };
}

async function startOpenCode() {
  const { file, args } = opencodeExec(["service", "start"]);
  try { await promisify(execFile)(file, args, { timeout: 60_000, windowsHide: true }); }
  catch (e) { throw new Error(e.code === "ENOENT" ? "comando opencode non trovato" : `avvio non riuscito (${String(e.stderr || e.message).trim().split("\n")[0].slice(0, 200)})`); }
}

/** Starts OpenCode if needed, keeps it running, and listens. */
export async function startGateway({ host = "127.0.0.1", port = DEFAULT_PORT, directory = process.cwd(), autoApprove = false, keyHash = readKeyHash(), log = console.log, record = recordStats }) {
  const [{ OpenCode }, { Service }, { UsageRpc }] = await Promise.all([import("@opencode/client"), import("@opencode/client/service"), import("./usage.mjs")]);
  const conversations = new Map(); // sessions outlive a restart of OpenCode, and so do the chats
  const supervisor = createSupervisor({
    discover: () => Service.discover(), start: startOpenCode, log,
    onConnect: (endpoint) => connectEngine({ OpenCode, headers: Service.headers(endpoint), endpoint, rpcDefinition: UsageRpc, directory, autoApprove, conversations }),
  });
  const engine = createResilientEngine(supervisor);
  // On a network address this computer keeps its own door, the only one that offers mpo/agent.
  const hosts = isLoopback(host) || ["0.0.0.0", "::"].includes(host) ? [host] : [host, "127.0.0.1"], servers = [];
  const close = () => { supervisor.close(); for (const s of servers) { s.close(); s.closeAllConnections(); } };
  try {
    // The port first: a second copy must not start anything.
    for (const h of hosts) {
      const server = createGatewayServer({ engine, keyHash, log, record });
      servers.push(server);
      await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, h, resolve); });
    }
    await supervisor.open();
  } catch (e) { close(); throw e.code === "EADDRINUSE" ? new Error(`La porta ${port} è già in uso: l'API è forse già attiva, oppure scegline un'altra con --port`) : e; }
  return { port, close };
}
