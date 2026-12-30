import { Plugin } from "@opencode/plugin";
import { checkForUpdate, updateMessage, CURRENT_VERSION } from "./update-check.mjs";
import { ensureAgentPack } from "./agent-pack-install.mjs";
import { AGENT_MARKER, buildAgentDefinitions } from "./core.mjs";
import { locateConfig } from "./config-locate.mjs";

const log = (message, error) => console.error(`[MultiProvider Orchestrator] ${message}${error ? `: ${error?.message || error}` : ""}`);

/** Applies the configured model to each agent; creates agents missing from this location. */
export function applyAgents(editor, definitions, scope) {
  for (const def of definitions) {
    const existing = editor.get(def.name);
    const managed = !existing || !!existing.description?.includes(AGENT_MARKER);
    // The global config must not alter agents that belong to the project.
    if (!managed && scope === "global") continue;
    editor.update(def.name, (agent) => {
      if (!existing) {
        agent.description = def.description;
        agent.mode = def.mode;
        agent.permissions.push(...def.permissions);
      }
      if (managed) agent.system = def.system;
      // Our own agent files may be older than the config: clear a model it no longer sets.
      if (def.model) agent.model = { ...def.model };
      else if (managed) delete agent.model;
    });
  }
  editor.default("orchestrator");
}

/** Keeps the orchestrator on its configured model. Subagents and other agents are left alone. */
export async function governOrchestratorModel(session, sessionID, model) {
  const info = await session.get({ sessionID });
  if (info.parentID || (info.agent && info.agent !== "orchestrator")) return false;
  if (info.model?.providerID === model.providerID && info.model?.id === model.id) return false;
  await session.switchModel({ sessionID, model: { ...model } });
  return true;
}

async function setupRouting(ctx) {
  const found = locateConfig(ctx.location ?? { directory: process.cwd() });
  if (!found) return;
  if (!found.config) return log(`Configurazione non leggibile (${found.file})`, found.error);
  if (found.scope === "project") {
    try {
      const r = ensureAgentPack(found.directory);
      if (r.installed.length) log("Agent-pack installato/aggiornato nel progetto: " + r.installed.join(", "));
    } catch (e) { log("Agent-pack non installato", e); }
  }
  const definitions = buildAgentDefinitions(found.config);
  await ctx.agent.transform((editor) => applyAgents(editor, definitions, found.scope));
  const model = definitions.find((d) => d.name === "orchestrator")?.model;
  if (!model) return log("Orchestrator senza modello configurato: usa il modello selezionato in OpenCode");
  await ctx.session.hook("prompt", async (event) => {
    try { await governOrchestratorModel(ctx.session, event.sessionID, model); }
    catch (e) { log("Modello orchestrator non applicato", e); }
  });
}

// Server entrypoint for OpenCode V2.
// The interactive configuration wizard remains the companion `mpo` CLI:
// OpenCode installs this package as a plugin, while `mpo config` writes the
// provider cascades and agent pack after preview/confirmation.
export default Plugin.define({
  id: "60stech.multiprovider-orchestrator",
  async setup(ctx) {
    await ctx.storage.set("loaded", true);
    await ctx.storage.set("version", CURRENT_VERSION);
    try { await setupRouting(ctx); } catch (e) { log("Configurazione agenti non applicata", e); }
    try {
      const ac = new AbortController();
      (async () => {
        for await (const event of ctx.event.subscribe({ types: ["session.created"], signal: ac.signal })) {
          const u = await checkForUpdate();
          if (u.updateAvailable) {
            await ctx.storage.set("updateAvailable", u.latest);
            console.error("[MultiProvider Orchestrator] " + updateMessage(u));
          }
        }
      })().catch((e) => log("Controllo aggiornamenti interrotto", e));
    } catch (e) { log("Controllo aggiornamenti non avviato", e); }
    await ctx.command.transform((editor) => {
      editor.add({
        name: "mpo",
        description: "MultiProvider Orchestrator: configure providers/cascades from a terminal with `mpo config` (CLI/Web choice).",
        async execute() {
          await ctx.storage.set("lastCommandAt", new Date().toISOString());
          throw new Error("MultiProvider Orchestrator è installato. Per configurarlo apri un terminale ed esegui: npx @60stech/opencode-multiprovider-orchestrator config  (oppure `mpo config` se hai installato la CLI globale).");
        },
      });
    });
  },
});
