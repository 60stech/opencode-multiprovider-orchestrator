import { Plugin } from "@opencode/plugin";
import { checkForUpdate, updateMessage } from "./update-check.mjs";
import { ensureAgentPack } from "./agent-pack-install.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { definitionById } from "./core.mjs";

// Server entrypoint for OpenCode V2.
// The interactive configuration wizard remains the companion `mpo` CLI:
// OpenCode installs this package as a plugin, while `mpo config` writes the
// provider cascades and agent pack after preview/confirmation.
export default Plugin.define({
  id: "60stech.multiprovider-orchestrator",
  async setup(ctx) {
    await ctx.storage.set("loaded", true);
    await ctx.storage.set("version", "0.1.27");
    try { const r = ensureAgentPack(process.cwd()); if (r.installed.length) console.error("[MultiProvider Orchestrator] Agent-pack installato nel progetto: " + r.installed.join(", ")); } catch {}
    let routing=null; try { const cfg=JSON.parse(readFileSync(join(process.cwd(),"multiprovider-orchestrator.json"),"utf8")); const byId=new Map((cfg.providers||[]).map(p=>[p.instanceId,p])); const firstReal=(task)=>{ for(const e of cfg.tasks?.[task]||[]){ const p=byId.get(e.providerInstanceId); const d=p&&definitionById(p.definitionId); if(d&&d.id!=="opencode"&&e.modelId&&e.modelId!=="current-session") return {providerID:d.opencodeProviderId,id:e.modelId}; } return null; }; routing={orchestration:firstReal("orchestration"),orchestrationOpenCode:(cfg.tasks?.orchestration?.[0]&&byId.get(cfg.tasks.orchestration[0].providerInstanceId)?.definitionId==="opencode"),planning:firstReal("planning"),implementation:firstReal("implementation"),debugging:firstReal("debugging"),review:firstReal("review"),research:firstReal("research"),testing:firstReal("testing"),documentation:firstReal("documentation")}; } catch {}
    if (routing?.orchestrationOpenCode) { try { const models=await ctx.model.list(); const list=models.data||models||[]; const m=list.find(x=>(x.providerID==="opencode"||x.providerId==="opencode")&&x.enabled!==false); if(m) routing.orchestration={providerID:"opencode",id:m.id}; } catch {} }
    if (routing?.orchestration) {
      try { await ctx.agent.transform((editor)=>{ editor.default("orchestrator"); const names={orchestration:"orchestrator",planning:"planner",implementation:"coder",debugging:"debugger",review:"reviewer",research:"researcher",testing:"tester",documentation:"docs"}; for(const [task,name] of Object.entries(names)){ const m=routing[task]; if(m) editor.update(name,(agent)=>{ agent.model=m; }); } }); } catch {}
      try { await ctx.session.hook("prompt", async (event)=>{ try { await ctx.session.switchAgent({sessionID:event.sessionID,agent:"orchestrator"}); await ctx.session.switchModel({sessionID:event.sessionID,model:routing.orchestration}); } catch {} }); } catch {}
    }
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
      })().catch(() => {});
    } catch {}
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
