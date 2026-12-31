import { Plugin } from "@opencode/plugin";
import { checkForUpdate, updateMessage, CURRENT_VERSION } from "./update-check.mjs";
import { ensureAgentPack, retireAgentFiles } from "./agent-pack-install.mjs";
import { AGENT_MARKER, buildAgentDefinitions, modelRefFor } from "./core.mjs";
import { locateConfig } from "./config-locate.mjs";
import { createAdvisor } from "./advice.mjs";
import { benchmarkStore } from "./discovery.mjs";
import { loadBenchmarks } from "./pricing.mjs";
import { createFallback, readFallbacks } from "./fallback.mjs";
import { createGatewayBridge } from "./gateway-bridge.mjs";
import { runMpoCommand } from "./mpo-command.mjs";
import { claudeUsage } from "./claude-usage.mjs";
import { createUsageReader, DEFAULT_THRESHOLDS, UsageRpc } from "./usage.mjs";

const log = (message, error) => console.error(`[MultiProvider Orchestrator] ${message}${error ? `: ${error?.message || error}` : ""}`);

/** Applies the configured model to each agent; creates agents missing from this location. */
export function applyAgents(editor, definitions, scope) {
  for (const def of definitions) {
    const existing = editor.get(def.name);
    const managed = !existing || !!existing.description?.includes(AGENT_MARKER);
    // The global config must not alter agents that belong to the project.
    if (!managed && scope === "global") continue;
    editor.update(def.name, (agent) => {
      if (managed) {
        agent.description = def.description;
        agent.mode = def.mode;
        if (def.hidden) agent.hidden = true;
        agent.system = def.system;
        agent.permissions.push(...def.permissions);
      }
      // Our own agent files may be older than the config: clear a model it no longer sets.
      if (def.model) agent.model = { ...def.model };
      else if (managed) delete agent.model;
    });
  }
}

async function setupRouting(ctx, onSwitch, usage = {}) {
  const found = locateConfig(ctx.location ?? { directory: process.cwd() });
  if (!found) return null;
  if (!found.config) { log(`Configurazione non leggibile (${found.file})`, found.error); return null; }
  if (found.scope === "project") {
    try {
      const r = ensureAgentPack(found.directory);
      if (r.installed.length) log("Agent-pack installato/aggiornato nel progetto: " + r.installed.join(", "));
    } catch (e) { log("Agent-pack non installato", e); }
  } else {
    try {
      const { moved, backupDir } = retireAgentFiles(found.directory);
      if (moved.length) log(`Vecchi file degli agenti spostati in ${backupDir}: ${moved.join(", ")}`);
    } catch (e) { log("Vecchi file degli agenti non spostati", e); }
  }
  const definitions = buildAgentDefinitions(found.config);
  await ctx.agent.transform((editor) => applyAgents(editor, definitions, found.scope));
  // Every model the user put in a cascade: the ones worth comparing.
  const candidates = Object.values(found.config.tasks || {}).flat().map((entry) => modelRefFor(found.config, entry)).filter(Boolean);
  const thresholds = { ...DEFAULT_THRESHOLDS, ...found.config.policy?.usageThresholds };
  const model = definitions.find((d) => d.name === "orchestrator")?.model;
  if (!model) log("Orchestrator senza modello configurato: usa il modello selezionato in OpenCode");
  const fallback = createFallback({ ctx, config: found.config, definitions, onSwitch, exhausted: (id) => usage.reader?.exhausted(id) ?? [] });
  await ctx.session.hook("prompt", async (event) => {
    try { await fallback.onPrompt(event.sessionID); } catch (e) { log("Modello configurato non applicato", e); }
  });
  if (fallback.tracksAccounts) await ctx.session.hook("model.request", async (event) => {
    try { await fallback.onRequest(event); } catch (e) { log("Account in uso non leggibile", e); }
  });
  await ctx.session.hook("retry", async (event) => {
    try { await fallback.onRetry(event); } catch (e) { log("Fallback non riuscito", e); }
  });
  return { model, thresholds, candidates, file: found.file, config: found.config };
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
    const ac = new AbortController();
    const usage = {}; let routing = null, rpc = null;
    const onSwitch = async (item) => {
      log(`${item.agent}: ${item.from} -> ${item.to} (${item.reason})`);
      await rpc?.events.emit("fallback", item);
    };
    try { routing = await setupRouting(ctx, onSwitch, usage); } catch (e) { log("Configurazione agenti non applicata", e); }
    const advisor = routing && createAdvisor({
      storage: ctx.storage, file: routing.file, config: routing.config,
      listModels: async () => (await ctx.model.list()).data, loadScores: () => loadBenchmarks({ store: benchmarkStore }),
      onAdvice: () => rpc?.events.emit("advice", {}),
    });
    const lookForAdvice = () => advisor?.check().catch((e) => { if (!ac.signal.aborted) log("Controllo giornaliero dei modelli non riuscito", e); });
    // Sessions may stay open for days: the check itself runs once every 24 hours.
    const adviceTimer = setInterval(lookForAdvice, 3600e3);
    adviceTimer.unref?.();
    try {
      (async () => {
        for await (const event of ctx.event.subscribe({ types: ["session.created"], signal: ac.signal })) {
          lookForAdvice();
          const u = await checkForUpdate();
          if (u.updateAvailable) {
            await ctx.storage.set("updateAvailable", u.latest);
            console.error("[MultiProvider Orchestrator] " + updateMessage(u));
          }
        }
      })().catch((e) => { if (!ac.signal.aborted) log("Controllo aggiornamenti interrotto", e); });
    } catch (e) { log("Controllo aggiornamenti non avviato", e); }
    let bridge = null;
    try { bridge = await createGatewayBridge(ctx); } catch (e) { log("API OpenAI-compatibile non disponibile", e); }
    try {
      const readUsage = usage.reader = createUsageReader({ integration: ctx.integration, local: { "claude-agent": claudeUsage } });
      const noBridge = async () => { throw new Error("API OpenAI-compatibile non disponibile in questa versione di OpenCode"); };
      rpc = await ctx.rpc.register(UsageRpc, {
        gatewayPrepare: bridge?.gatewayPrepare ?? noBridge, gatewayRelease: bridge?.gatewayRelease ?? noBridge,
        advice: async (input) => { if (input?.seen) await advisor?.seen(input.seen); return await advisor?.pending() ?? { id: "", items: [] }; },
        fallbacks: async (input) => ({ version: CURRENT_VERSION, items: await readFallbacks(ctx.storage, input?.sessionIDs ?? []) }),
        usage: async (input) => ({ ...await readUsage({ force: input?.force === true }), thresholds: routing?.thresholds ?? DEFAULT_THRESHOLDS }),
      });
    } catch (e) { log("Limiti dei provider non disponibili", e); }
    lookForAdvice();
    await ctx.command.transform((editor) => {
      editor.add({
        name: "mpo",
        description: "MPO in questa sessione: /mpo on lo attiva, /mpo off lo spegne, /mpo usage mostra limiti degli account e token per gruppo (/mpo usage session: questa sessione, /mpo usage all: tutto lo storico), /mpo costs confronta i prezzi dei modelli, /mpo models suggerisce i fallback di ogni gruppo, /mpo tips indica i token sprecati in questa sessione, /mpo version mostra la versione, /mpo mostra lo stato",
        async execute(input) {
          await ctx.storage.set("lastCommandAt", new Date().toISOString());
          if (!routing && (input.prompt?.text || "").trim().toLowerCase() !== "version") throw new Error("MultiProvider Orchestrator non è configurato. Da terminale: npx @60stech/opencode-multiprovider-orchestrator config  (oppure `mpo config`), poi `opencode reload`.");
          await runMpoCommand(ctx, input, routing?.model, { showUsage: rpc && ((sessionID, view, days) => rpc.events.emit("showUsage", { sessionID, view, days, version: CURRENT_VERSION, candidates: routing?.candidates ?? [] })) });
        },
      });
    });
    return () => { clearInterval(adviceTimer); ac.abort(); };
  },
});
