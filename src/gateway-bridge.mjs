// Plugin side of the OpenAI-compatible API. The API server (src/gateway.mjs) runs in its own
// process: before each chat request it hands over the client's messages and tools, and this
// module puts them in place of OpenCode's own just before the model is called.
const TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/;
// OpenCode adds this one by itself, without listing it.
const RESERVED = ["execute"];
const PLACEHOLDER = "Strumento del client API (MPO)";
const STATE_TTL_MS = 60 * 60_000;
// Parameters clients send by habit (Copilot: temperature) and some models refuse.
const OPTIONS = { temperature: /\btemperature\b/i, topP: /\btop_?p\b/i, maxTokens: /\bmax_?(?:completion_|output_)?tokens\b/i };

/** Options a model refused with this error; none when the error is about something else. */
export function refusedOptions(error) {
  const text = String(error?.message || "");
  if (error?.status !== 400 || !/unsupported|not supported|does not support|deprecated|not allowed/i.test(text)) return [];
  return Object.keys(OPTIONS).filter((k) => OPTIONS[k].test(text));
}

export const GATEWAY_METHODS = {
  gatewayPrepare: { input: {}, output: { type: "object" } },
  gatewayRelease: { input: {}, output: { type: "object" } },
};

/** Names stay as the client wrote them, except those OpenCode already uses: replacing its own tools would break the folder. */
export function toolAliases(names, taken) {
  const used = new Set(), aliases = {};
  for (const name of names) {
    if (!TOOL_NAME.test(name)) throw new Error(`Nome di strumento non valido: ${String(name).slice(0, 80)}`);
    let alias = taken.has(name) ? `client_${name}`.slice(0, 64) : name;
    for (let i = 2; used.has(alias) || taken.has(alias); i++) alias = `client${i}_${name}`.slice(0, 64);
    used.add(alias); aliases[name] = alias;
  }
  return aliases;
}

/** OpenAI messages -> OpenCode request messages. System and developer messages are returned apart. */
export function convertMessages(messages, aliases = {}) {
  const system = [], out = [], callNames = new Map();
  const text = (content) => typeof content === "string" ? content : (content || []).map((p) => p.text ?? "").join("");
  for (const m of messages) {
    if (m.role === "system" || m.role === "developer") { system.push(text(m.content)); continue; }
    if (m.role === "tool") {
      const part = { type: "tool-result", id: m.tool_call_id, name: callNames.get(m.tool_call_id) ?? "tool", result: { type: "text", value: text(m.content) } };
      const last = out.at(-1);
      if (last?.role === "tool") last.content.push(part); else out.push({ role: "tool", content: [part] });
      continue;
    }
    const content = text(m.content) ? [{ type: "text", text: text(m.content) }] : [];
    for (const call of m.tool_calls || []) {
      const name = aliases[call.function.name] ?? call.function.name;
      let input; try { input = JSON.parse(call.function.arguments || "{}"); } catch { input = {}; }
      callNames.set(call.id, name);
      content.push({ type: "tool-call", id: call.id, name, input });
    }
    if (content.length) out.push({ role: m.role, content });
  }
  return { system: system.filter(Boolean).join("\n\n"), messages: out };
}

export async function createGatewayBridge(ctx, { now = Date.now } = {}) {
  const sessions = new Map(), registered = new Set(), refused = new Map();
  const modelKey = (m) => m ? `${m.providerID}/${m.id}` : "";
  await ctx.tool.transform((editor) => {
    for (const name of registered) editor.add({
      name, description: PLACEHOLDER, input: { type: "object" }, options: { codemode: false, permission: "mpo_client" },
      // Runs on the client: the API server stops the session as soon as the call is complete.
      execute: (_input, context) => new Promise((_, reject) => {
        const { signal } = context, stop = () => reject(new Error("Eseguito dal client"));
        if (signal.aborted) stop(); else signal.addEventListener("abort", stop, { once: true });
      }),
    });
  });
  await ctx.session.hook("context", (event) => {
    const state = sessions.get(event.sessionID);
    if (!state?.chat) {
      for (const name of registered) delete event.tools[name];
      if (state) delete event.tools.question; // nobody can answer through the API
      return;
    }
    const { chat } = state, 
      // Anything but our own placeholder would run on this computer: refuse the request instead.
      missing = chat.tools.filter((t) => event.tools[t.alias]?.description !== PLACEHOLDER);
    if (missing.length) throw new Error(`Strumenti del client non disponibili: ${missing.map((t) => t.alias).join(", ")}`);
    for (const name of Object.keys(event.tools)) if (!chat.tools.some((t) => t.alias === name)) delete event.tools[name];
    for (const t of chat.tools) Object.assign(event.tools[t.alias], { description: t.description, input: t.input });
    event.system.splice(0, event.system.length, ...(chat.system ? [{ type: "text", text: chat.system }] : []));
    event.messages.splice(0, event.messages.length, ...structuredClone(chat.messages));
    state.model = modelKey(event.model);
    const skip = new Set([...(refused.get(state.model) || []), ...state.skip]);
    Object.assign(event.options, Object.fromEntries(Object.entries(chat.options).filter(([k]) => !skip.has(k))));
  });
  // A refused option is left out, for this request and the next ones to that model, and the same model is asked again.
  await ctx.session.hook("retry", (event) => {
    const state = sessions.get(event.sessionID); if (!state?.chat) return;
    const names = refusedOptions(event.error).filter((k) => k in state.chat.options && !state.skip.has(k));
    if (!names.length) return;
    for (const k of names) state.skip.add(k);
    // Routers (Copilot auto) report the model they picked: remember the one that was asked for too.
    for (const key of new Set([state.model, modelKey(event.model)])) if (key) refused.set(key, new Set([...(refused.get(key) || []), ...names]));
    event.decision = { retry: true, delay: 0 };
  });
  return {
    async gatewayPrepare({ sessionID, chat }) {
      for (const [id, s] of sessions) if (now() - s.at > STATE_TTL_MS) sessions.delete(id);
      if (!chat) { sessions.set(sessionID, { at: now() }); return { aliases: {} }; }
      const tools = chat.tools || [];
      const taken = new Set([...RESERVED, ...(await ctx.tool.list()).map((t) => t.id).filter((id) => !registered.has(id))]);
      const aliases = toolAliases(tools.map((t) => t.function.name), taken), before = registered.size;
      for (const alias of Object.values(aliases)) registered.add(alias);
      if (registered.size !== before) await ctx.tool.reload();
      sessions.set(sessionID, { at: now(), skip: new Set(), chat: {
        ...convertMessages(chat.messages, aliases), options: chat.options || {},
        tools: tools.map((t) => ({ alias: aliases[t.function.name], description: t.function.description || t.function.name, input: t.function.parameters || { type: "object", properties: {} } })),
      } });
      return { aliases };
    },
    async gatewayRelease({ sessionID }) { sessions.delete(sessionID); return {}; },
  };
}
