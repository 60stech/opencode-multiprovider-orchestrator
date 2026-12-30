/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui";
import { createSignal } from "solid-js";
import { checkForUpdate, updateMessage, CURRENT_VERSION } from "./update-check.mjs";

// TUI entrypoint: statusbar indicator + update toast on session open.
export default Plugin.define({
  id: "60stech.multiprovider-orchestrator.tui",
  async setup(ctx) {
    const [update, setUpdate] = createSignal(null);
    const [active, setActive] = createSignal({});
    const [now, setNow] = createSignal(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    let notifiedFor = null;
    const taskIcon = (agent="") => ({ orchestrator:"◈", planner:"◐", coder:"⌨", implementation:"⌨", debugger:"⚠", debugging:"⚠", reviewer:"◎", review:"◎", researcher:"⌕", research:"⌕", tester:"✓", testing:"✓", docs:"✎", documentation:"✎", gis:"⌖" }[String(agent).toLowerCase()] || "◆");
    const status = () => {
      const agents = Object.values(active());
      return (<box flexDirection="column">
        <text><span fg="#00d4ff">MPO-60stech </span><span fg="#22c55e">● attivo</span><span fg="#a78bfa"> v{CURRENT_VERSION}</span>{update()?.updateAvailable ? <span fg="#fb923c"> · update {update().latest} disponibile</span> : null}</text>
        {agents.map(a => { const sec = Math.max(0, Math.floor(((a.running ? now() : a.endedAt || now()) - (a.startedAt || now())) / 1000)); const elapsed = `${String(Math.floor(sec/60)).padStart(2,"0")}:${String(sec%60).padStart(2,"0")}`; return <text><span fg="#f0abfc">  {taskIcon(a.agent)} {a.agent || "agente"}</span><span fg="#facc15"> · {a.providerID || "provider n/d"}/{a.modelID || "modello n/d"}</span>{a.running ? <span fg="#22c55e"> · in esecuzione {elapsed}</span> : <span fg="#94a3b8"> · in attesa {elapsed}</span>}</text>; })}
      </box>);
    };
    const removeActive = (event) => {
      const d = event?.data || event?.properties || event || {};
      const key = d.sessionID || d.sessionId || d.info?.id || d.session?.id || d.agent || d.agentID;
      if (key) setActive(prev => { const next = { ...prev }; delete next[key]; return next; });
    };
    const captureActive = (event, running) => {
      const d = event?.data || event?.properties || event || {};
      const sessionID = d.sessionID || d.sessionId || d.info?.id || d.session?.id;
      const session = sessionID ? ctx.data.session.get(sessionID) : null;
      const current = ctx.ui.model.current();
      const key = sessionID || d.agent || d.agentID || "default";
      setActive(prev => ({ ...prev, [key]: {
        agent: d.agent || d.agentID || session?.agent || session?.agentID || prev[key]?.agent || "agente",
        providerID: d.providerID || d.model?.providerID || session?.model?.providerID || current?.providerID || prev[key]?.providerID,
        modelID: d.modelID || d.model?.modelID || d.model?.id || session?.model?.modelID || session?.model?.id || current?.modelID || prev[key]?.modelID,
        running,
        startedAt: running && !prev[key]?.running ? Date.now() : prev[key]?.startedAt || Date.now(),
        endedAt: running ? null : Date.now(),
      } }));
    };
    const cleanups = [
      ctx.ui.slot({ append: "home.footer.status", render: () => status() }),
      ctx.ui.slot({ append: "prompt.footer.status", render: () => status() }),
    ];
    const notify = async () => {
      const u = await checkForUpdate();
      setUpdate(u);
      if (!u.updateAvailable || notifiedFor === u.latest) return;
      notifiedFor = u.latest;
      ctx.ui.toast.show({
        title: "MultiProvider Orchestrator: aggiornamento disponibile",
        message: `${updateMessage(u)} — oppure esegui mpo config e conferma aggiornamento.`,
        variant: "info",
        duration: 12000,
      });
    };
    const offs = [
      ctx.data.on("session.created", (e) => { captureActive(e, false); notify().catch(() => {}); }),
      ctx.data.on("session.agent.selected", (e) => captureActive(e, false)),
      ctx.data.on("session.model.selected", (e) => captureActive(e, false)),
      ctx.data.on("session.execution.started", (e) => captureActive(e, true)),
      ctx.data.on("session.step.started", (e) => captureActive(e, true)),
      ctx.data.on("session.execution.succeeded", (e) => removeActive(e)),
      ctx.data.on("session.execution.failed", (e) => removeActive(e)),
      ctx.data.on("session.execution.interrupted", (e) => removeActive(e)),
      ctx.data.on("session.idle", (e) => removeActive(e)),
    ];
    notify().catch(() => {});
    return () => { clearInterval(timer); for (const off of offs) try { off?.(); } catch {} for (const c of cleanups) try { c?.(); } catch {} };
  },
});
