// `/mpo on|off`: per-session switch. MPO is on exactly when the session runs the
// `orchestrator` agent, so the state survives restarts and follows manual changes.
export const MPO_AGENT = "orchestrator";
export const isMpoActive = (session) => session?.agent === MPO_AGENT;
const key = (sessionID) => `restore/${sessionID}`;
const reference = (m) => m && { providerID: m.providerID, id: m.id, ...(m.variant ? { variant: m.variant } : {}) };
const USAGE = "/mpo on per attivarlo, /mpo off per spegnerlo, /mpo usage per limiti e token usati (30 giorni; /mpo usage 7 per 7 giorni, /mpo usage session per questa sessione, /mpo usage all per tutto lo storico), /mpo costs per confrontare i prezzi dei modelli, /mpo models per i fallback suggeriti, /mpo tips per i token sprecati in questa sessione, /mpo version per la versione";

const VIEWS = { usage: "days", "usage session": "session", "usage all": "all", costs: "costs", models: "models", tips: "tips", version: "version" };

async function turnOn(ctx, sessionID, info, model) {
  if (!isMpoActive(info)) await ctx.storage.set(key(sessionID), { agent: info.agent ?? null, model: reference(info.model) ?? null });
  await ctx.storage.remove(`fallback-from/${sessionID}`);
  await ctx.session.switchAgent({ sessionID, agent: MPO_AGENT });
  if (model) await ctx.session.switchModel({ sessionID, model: { ...model } });
}

async function turnOff(ctx, sessionID, info) {
  const previous = await ctx.storage.get(key(sessionID));
  await ctx.storage.remove(key(sessionID));
  if (!isMpoActive(info)) return;
  await ctx.session.switchAgent({ sessionID, agent: previous?.agent ?? "build" });
  // A session that never had its own model goes back to the OpenCode default.
  const model = previous?.model ?? reference((await ctx.model.default())?.data);
  if (model) await ctx.session.switchModel({ sessionID, model });
}

export async function runMpoCommand(ctx, input, model, { showUsage } = {}) {
  const { sessionID } = input, action = (input.prompt?.text || "").trim().toLowerCase().replace(/\s+/g, " ");
  const days = /^usage (\d{1,2})$/.exec(action)?.[1], view = days ? "days" : VIEWS[action];
  if (view) {
    if (!showUsage) throw new Error("Pannello MPO non disponibile: esegui `opencode reload` e riprova.");
    return showUsage(sessionID, view, Math.min(90, Math.max(1, Number(days || 30))));
  }
  const info = await ctx.session.get({ sessionID });
  if (info.parentID) throw new Error("MPO si attiva dalla sessione principale, non da quella di un subagente.");
  if (action === "on") return turnOn(ctx, sessionID, info, model);
  if (action === "off") return turnOff(ctx, sessionID, info);
  // Commands have no reply channel: an error message is what OpenCode shows to the user.
  throw new Error(action ? `Comando non riconosciuto: ${USAGE}.` : `MPO è ${isMpoActive(info) ? "ATTIVO" : "SPENTO"} in questa sessione. ${USAGE}.`);
}
