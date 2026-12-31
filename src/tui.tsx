/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { formatAdvice } from "./advice.mjs";
import { buildHistory, formatDuration, totalsByModel } from "./history.mjs";
import { locateConfig } from "./config-locate.mjs";
import { benchmarkStore } from "./discovery.mjs";
import { formatFailures, formatNow, formatPrice, formatScore, formatSeconds, formatWeights, modelReport, pickedNote } from "./model-report.mjs";
import { loadBenchmarks } from "./pricing.mjs";
import { limitRows, tokenRows } from "./usage-report.mjs";
import { readStats, sumStats } from "./gateway-stats.mjs";
import { sessionTips } from "./gateway-tips.mjs";
import { compact } from "./gateway-size.mjs";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isMpoActive } from "./mpo-command.mjs";
import { DEFAULT_THRESHOLDS, formatUsage, formatUsageShort, mainMeter, openCodeProvider, usageBar, USAGE_COLORS, usageLevel, UsageRpc } from "./usage.mjs";
import { formatPercent, formatSplit, formatTokens, allSessionIDs, compareCosts, readMessages, tokensByTask } from "./token-stats.mjs";
import { checkForUpdate, updateMessage, versionLines, CURRENT_VERSION } from "./update-check.mjs";

const ICONS = { orchestrator: "◈", planner: "◐", coder: "⌨", debugger: "⚠", reviewer: "◎", researcher: "⌕", tester: "✓", docs: "✎" };
const icon = (agent) => ICONS[agent] || "◆";
const HISTORY_ROWS = 10;

// TUI entrypoint: MPO state and running agents under the prompt, history in the
// session sidebar, update toast on session open.
export default Plugin.define({
  id: "60stech.multiprovider-orchestrator.tui",
  async setup(ctx) {
    const [update, setUpdate] = createSignal(null);
    const [now, setNow] = createSignal(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const data = ctx.data.session;
    // The plugin runs once per folder: without this, calls reach the one of the user home.
    const here = () => ({ location: { directory: ctx.location?.directory ?? process.cwd() } });
    const isOn = (sessionID) => !!sessionID && isMpoActive(data.get(sessionID));

    // Messages of subagent sessions are not loaded until asked for.
    const requested = new Set();
    const load = (id) => {
      if (requested.has(id)) return;
      requested.add(id);
      data.message.sync(id).catch(() => requested.delete(id));
    };
    const history = (sessionID) => {
      const family = createMemo(() => sessionID() ? data.family(data.root(sessionID())) : []);
      createEffect(() => family().forEach(load));
      return createMemo(() => {
        const sessions = family().map((id) => ({ id, parentID: data.get(id)?.parentID, agent: data.get(id)?.agent, running: data.status(id) === "running", messages: data.message.list(id) }));
        // Follow the clock only while something runs.
        return buildHistory(sessions, sessions.some((s) => s.running) ? now() : 0);
      });
    };

    // Limits of the connected accounts: the keys stay in the server plugin.
    const [usage, setUsage] = createSignal(null);
    const alerted = new Set();
    const refreshUsage = async (force = false) => {
      const [remote, own] = await Promise.all([
        ctx.client.rpc(UsageRpc).usage({ force }, here()).catch(() => null),
        ctx.client.experimental.usage.limits().then((r) => openCodeProvider(r.data)).catch(() => null),
      ]);
      if (!remote && !own) return;
      const next = { thresholds: remote?.thresholds ?? DEFAULT_THRESHOLDS, providers: [...(remote?.providers ?? []), ...(own ? [own] : [])] };
      setUsage(next);
      for (const p of next.providers) for (const m of p.meters) {
        const level = usageLevel(m, next.thresholds), key = `${p.id}/${p.account ?? ""}/${m.label}`;
        if (level !== "high" && level !== "full") { alerted.delete(key); alerted.delete(key + "/full"); continue; }
        const id = level === "full" ? key + "/full" : key;
        if (alerted.has(id)) continue;
        alerted.add(id);
        ctx.ui.toast.show({ title: level === "full" ? `${p.label}: limite raggiunto` : `${p.label}: limite quasi raggiunto`, message: `${m.label}: ${Math.round(m.percent)}% · ${formatUsage(m)}`, variant: level === "full" ? "error" : "warning", duration: 10000 });
      }
    };
    const usageTimer = setInterval(() => refreshUsage().catch(() => {}), 5 * 60_000);
    refreshUsage().catch(() => {});
    // Connecting an account raises several events together: one refresh is enough.
    let accountsTimer;
    const accountsChanged = () => { clearTimeout(accountsTimer); accountsTimer = setTimeout(() => refreshUsage().catch(() => {}), 1000); };

    // One line per connected account, with the meter closest to its limit.
    const Credits = () => (<For each={usage()?.providers ?? []}>{(p) => {
      const m = mainMeter(p), color = USAGE_COLORS[m ? usageLevel(m, usage().thresholds) : "none"], known = m && m.percent !== null;
      return (<text wrapMode="none" truncate height={1}><span fg={color}>{known ? "●" : "○"} {short(p).padEnd(labelWidth())} {known ? `${usageBar(m.percent, 4)} ${Math.round(m.percent)}%` : ""}</span><span fg="#94a3b8"> {m ? formatUsageShort(m) : "limite n/d"}</span></text>);
    }}</For>);
    const short = (p) => p.label.replace("GitHub ", "");
    const labelWidth = () => Math.max(...usage().providers.map((p) => short(p).length));

    // `/mpo usage`: the command runs on the server, the panel opens where its session is on screen.
    const cost = (v) => `$${v.toFixed(v > 0 && v < 0.01 ? 4 : 2).replace(".", ",")}`;
    const showCosts = async (candidates) => {
      const ids = await allSessionIDs(ctx.client);
      const [messages, models] = await Promise.all([readMessages(ctx.client, ids), ctx.client.model.list()]);
      const { rows: tasks, total } = tokensByTask(messages), { rows, unpriced } = compareCosts(tasks, candidates, models.data);
      const lines = rows.reduce((n, r) => n + 3 + Math.min(5, r.options.length), 0);
      ctx.ui.dialog.show(() => (
        <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingBottom={1}>
          <text><b>MPO · Costi per task</b></text>
          <text fg="#94a3b8">Stessi token con i modelli configurati · {ids.length} sessioni · esc chiude</text>
          <text>Speso finora: <b>{cost(total.costUsd)}</b><span fg="#94a3b8"> per {formatTokens(total.tokens)} token</span></text>
          <text> </text>
          <scrollbox height={Math.min(lines, Math.max(8, (process.stdout.rows || 40) - 16))}>
            <For each={rows} fallback={<text>Nessun token usato finora.</text>}>{(r) => (
              <box flexDirection="column">
                <text wrapMode="none"><span fg={r.mpo ? "#f0abfc" : "#94a3b8"}><b>{r.task}</b></span> {formatTokens(r.tokens)} · {r.replies} risposte · speso <b>{cost(r.costUsd)}</b></text>
                <text wrapMode="none" fg="#94a3b8">  {formatSplit(r)}</text>
                <For each={r.options.slice(0, 5)}>{(o) => (
                  <text wrapMode="none"><span fg={o.costUsd < r.costUsd ? "#22c55e" : o.costUsd > r.costUsd ? "#fb923c" : "#94a3b8"}>  {cost(o.costUsd).padStart(8)}</span><span fg="#facc15"> {o.model}</span><span fg="#94a3b8">{o.free ? " gratis" : ""}</span></text>
                )}</For>
                <text> </text>
              </box>
            )}</For>
          </scrollbox>
          <Show when={unpriced.length}><text fg="#94a3b8">Senza listino, conta lo speso: {unpriced.join(", ")}</text></Show>
          <text fg="#94a3b8">Stima: cache e qualità cambiano da modello a modello.</text>
        </box>
      ));
    };
    const showModels = async () => {
      const config = locateConfig({ directory: ctx.location?.directory ?? process.cwd() })?.config;
      if (!config) throw new Error("configurazione MPO non trovata");
      const days = 30, from = Date.now() - days * 86_400_000, ids = await allSessionIDs(ctx.client, (s) => (s.time?.updated ?? s.time?.created ?? Date.now()) >= from);
      const [messages, models, benchmarks, changes] = await Promise.all([readMessages(ctx.client, ids), ctx.client.model.list(), loadBenchmarks({ store: benchmarkStore }), ctx.client.rpc(UsageRpc).fallbacks({ sessionIDs: ids }, here())]);
      const report = modelReport({ config, benchmarks, models: models.data, messages: messages.filter((m) => (m.time?.created ?? 0) >= from), fallbacks: changes.items.filter((f) => f.at >= from), days });
      const lines = report.groups.reduce((n, g) => n + 3 + 2 * (g.suggested.length + g.others.length), 0);
      const details = (r) => r.missing ? `non più disponibile · ora ${formatNow(r)}` : `qualità ${formatScore(r)} · ${formatPrice(r)} · ${r.replies + r.failures ? `errori ${formatFailures(r)} · ${formatSeconds(r)}` : "mai usato"}${r.now ? ` · ora ${formatNow(r)}` : ""}`;
      ctx.ui.dialog.show(() => (
        <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingBottom={1}>
          <text><b>MPO · Fallback suggeriti per gruppo</b></text>
          <text fg="#94a3b8">Punti su 100 · ora: posizione attuale · esc chiude</text>
          <scrollbox height={Math.min(lines, Math.max(8, (process.stdout.rows || 40) - 18))}>
            <For each={report.groups}>{(g) => (
              <box flexDirection="column">
                <text wrapMode="none"><span fg="#f0abfc"><b>{g.label}</b></span>{g.same ? <span fg="#22c55e"> ✓ già così</span> : ""}</text>
                <text wrapMode="none" fg="#94a3b8">{formatWeights(g.share).replace("affidabilità", "affidab.").replace("velocità", "veloc.")}</text>
                <For each={g.suggested}>{(r, i) => (<box flexDirection="column">
                  <text wrapMode="none"><b>{i() + 1}. {String(r.score).padStart(3)}</b><span fg="#facc15"> {r.ref}</span></text>
                  <text wrapMode="none" fg="#94a3b8">       {details(r)}</text>
                </box>)}</For>
                <For each={g.others}>{(r) => (<box flexDirection="column">
                  <text wrapMode="none" fg="#94a3b8">non suggerito: {r.missing ? "" : `${r.score} `}{r.ref}</text>
                  <text wrapMode="none" fg="#94a3b8">       {details(r)}</text>
                </box>)}</For>
                <text> </text>
              </box>
            )}</For>
          </scrollbox>
          <Show when={pickedNote(report)}><text fg="#94a3b8">{pickedNote(report)}</text></Show>
          <text fg="#94a3b8">Errori e tempi degli ultimi {days} giorni: non dicono se le risposte erano giuste. Per cambiare: mpo config --web</text>
        </box>
      ));
    };
    const showTips = async (sessionID) => {
      const root = data.root(sessionID), ids = [root, ...data.family(root).filter((id) => id !== root)], folder = ctx.location?.directory ?? process.cwd();
      const files = [["AGENTS.md", join(folder, "AGENTS.md")], ["CLAUDE.md", join(folder, "CLAUDE.md")], ["AGENTS.md globale", join(homedir(), ".config", "opencode", "AGENTS.md")]]
        .flatMap(([name, path]) => { try { return [{ name, size: statSync(path).size }]; } catch { return []; } });
      const r = sessionTips(await Promise.all(ids.map((id) => readMessages(ctx.client, [id]))), files), plain = (text) => text.replace(/\*\*|`/g, "");
      ctx.ui.dialog.show(() => (
        <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingBottom={1}>
          <text><b>MPO · Token sprecati in questa sessione</b></text>
          <text fg="#94a3b8">esc chiude</text>
          <Show when={r.steps} fallback={<text>Nessuna richiesta in questa sessione: riprova dopo una risposta.</text>}>
            <text>{r.steps} passaggi{r.sessions > 1 ? ` in ${r.sessions} sessioni, subagenti compresi` : ""}: <b>{compact(r.total)} token</b><span fg="#94a3b8"> in ingresso, {Math.round(r.cached / r.total * 100)}% da cache</span></text>
            <text fg="#94a3b8">Primo passaggio {compact(r.first)} · ultimo {compact(r.last)}</text>
            <For each={r.found} fallback={<text fg="#22c55e">Non vedo sprechi evidenti.</text>}>{(f, i) => (<box flexDirection="column"><text> </text><text>{i() + 1}. {plain(f.text)}</text></box>)}</For>
          </Show>
        </box>
      ));
    };
    const showVersion = async (version) => {
      const [first, ...rest] = versionLines(await checkForUpdate({ force: true }), { name: "MultiProvider Orchestrator", other: { name: "Servizio OpenCode", version, fix: "chiudi e riapri OpenCode" } });
      ctx.ui.dialog.show(() => (
        <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingBottom={1}>
          <text><b>{first}</b></text>
          <For each={rest}>{(line) => <text>{line}</text>}</For>
          <text fg="#94a3b8">esc chiude</text>
        </box>
      ));
    };
    const showTokens = async (sessionID, view, candidates, days = 30, version = null) => {
      if (ctx.ui.router.current().sessionID !== sessionID) return;
      const everything = view === "all";
      try {
        if (view === "costs") return await showCosts(candidates ?? []);
        if (view === "models") return await showModels();
        if (view === "tips") return await showTips(sessionID);
        if (view === "version") return await showVersion(version);
        const from = view === "days" ? Date.now() - days * 86_400_000 : 0;
        const ids = view === "session" ? data.family(data.root(sessionID)) : await allSessionIDs(ctx.client, (s) => (s.time?.updated ?? s.time?.created ?? Date.now()) >= from);
        const [messages] = await Promise.all([readMessages(ctx.client, ids), refreshUsage().catch(() => {})]);
        const completion = view === "session" ? null : sumStats(readStats(), everything ? 90 : days).models["mpo/autocomplete"];
        const { rows, total } = tokenRows(messages.filter((m) => (m.time?.created ?? Date.now()) >= from), completion), limits = limitRows(usage()?.providers);
        const width = Math.max(6, ...rows.map((r) => r.name.length));
        // Long lists scroll instead of leaving the screen; a model line may wrap.
        const height = Math.min(rows.length * 4 + 2, Math.max(8, (process.stdout.rows || 40) - 17 - 2 * limits.length));
        ctx.ui.dialog.show(() => (
          <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingBottom={1}>
            <text><b>MPO · Limiti e token usati</b></text>
            <text fg="#94a3b8">{everything ? `Token: tutto lo storico, ${ids.length} sessioni` : view === "days" ? `Token: ultimi ${days} giorni` : "Token: questa sessione e i suoi subagenti"} · esc chiude</text>
            <text> </text>
            <For each={limits} fallback={<text fg="#94a3b8">Nessun provider comunica i propri limiti.</text>}>{(l) => (<box flexDirection="column">
              <text wrapMode="none"><b>{l.name}</b><span fg="#94a3b8"> {l.label}</span></text>
              <text wrapMode="none"><span fg={USAGE_COLORS[l.meter ? usageLevel(l.meter, usage().thresholds) : "none"]}>  {l.percent === null ? "" : `${usageBar(l.percent)} ${formatPercent(l.percent)} `}</span>{l.used}<span fg="#94a3b8">{l.reset ? ` · ${l.reset}` : ""}</span></text>
            </box>)}</For>
            <text> </text>
            <Show when={rows.length} fallback={<text>Nessun token usato finora.</text>}>
              <text><b>{"Totale".padEnd(width)}</b> {formatTokens(total.tokens)} token · {cost(total.costUsd)}</text>
              <text fg="#94a3b8">{formatSplit(total)}</text>
              <text> </text>
              <scrollbox height={height}>
                <For each={rows}>{(r) => (
                  <box flexDirection="column">
                    <text wrapMode="none"><span fg={r.mpo ? "#f0abfc" : "#94a3b8"}>{r.name.padEnd(width)}</span><span fg="#00d4ff"> {usageBar(r.percent, 5)} {formatPercent(r.percent).padStart(6)}</span> {formatTokens(r.tokens)} / {formatTokens(total.tokens)}</text>
                    <text wrapMode="none" fg="#94a3b8">  {cost(r.costUsd)} · {formatSplit(r)}</text>
                    <text fg="#facc15">  {r.models.join(", ")}</text>
                  </box>
                )}</For>
                <text fg="#94a3b8">Altri periodi: /mpo usage 7 · session · all</text>
              </scrollbox>
            </Show>
          </box>
        ));
      } catch (e) { ctx.ui.toast.show({ title: "MPO", message: `Statistiche non leggibili: ${e?.message || e}`, variant: "error", duration: 8000 }); }
    };

    const Footer = (props) => {
      const running = history(() => props.sessionID);
      return (<box flexDirection="column" flexShrink={0} minWidth={usage() ? 37 : 0}>
        <text>
          <span fg="#00d4ff">MPO-60stech </span>
          {isOn(props.sessionID) ? <span fg="#22c55e">● attivo</span> : <span fg="#94a3b8">○ spento · /mpo on</span>}
          <span fg="#a78bfa"> v{CURRENT_VERSION}</span>
          {update()?.updateAvailable ? <span fg="#fb923c"> · update {update().latest} disponibile</span> : ""}
        </text>
        <For each={running().filter((r) => r.running)}>{(r) => (
          <text><span fg="#f0abfc">  {icon(r.agent)} {r.agent}</span><span fg="#facc15"> · {r.model}</span><span fg="#22c55e"> · {formatDuration(r.durationMs)}</span></text>
        )}</For>
        <Credits />
      </box>);
    };

    // Model changes made after an error: stored by the server plugin, then followed live.
    const [fallbacks, setFallbacks] = createSignal([]);
    const asked = new Set();
    const loadFallbacks = async (ids) => {
      const missing = ids.filter((id) => !asked.has(id));
      if (!missing.length) return;
      missing.forEach((id) => asked.add(id));
      try {
        const { items } = await ctx.client.rpc(UsageRpc).fallbacks({ sessionIDs: missing });
        const key = (f) => `${f.sessionID}/${f.at}`;
        setFallbacks((old) => [...new Map([...old, ...items].map((f) => [key(f), f])).values()].sort((a, b) => a.at - b.at));
      } catch { missing.forEach((id) => asked.delete(id)); }
    };
    const onFallback = (item) => {
      setFallbacks((old) => [...old.filter((f) => f.sessionID !== item.sessionID || f.at !== item.at), item]);
      const current = ctx.ui.router.current().sessionID;
      if (!current || !data.family(data.root(current)).includes(item.sessionID)) return;
      ctx.ui.toast.show({ title: `MPO: ${item.agent} cambia modello`, message: `${item.from}: ${item.reason}. Continua con ${item.to}`, variant: "warning", duration: 8000 });
    };

    const Sidebar = (props) => {
      const rows = history(() => props.sessionID);
      const family = createMemo(() => props.sessionID ? data.family(data.root(props.sessionID)) : []);
      createEffect(() => { loadFallbacks(family()); });
      const changes = createMemo(() => fallbacks().filter((f) => family().includes(f.sessionID)).slice(-5));
      return (<Show when={rows().length}>
        <box flexDirection="column">
          <text><b>MPO · Cronologia modelli</b></text>
          <Show when={rows().length > HISTORY_ROWS}><text fg="#94a3b8">… {rows().length - HISTORY_ROWS} precedenti</text></Show>
          <For each={rows().slice(-HISTORY_ROWS)}>{(r) => (
            <box flexDirection="column">
              <text><span fg={r.failed ? "#f87171" : r.running ? "#22c55e" : "#94a3b8"}>{r.failed ? "✗" : r.running ? "●" : "✓"}</span><span fg="#f0abfc"> {icon(r.agent)} {r.agent}</span><span fg="#22c55e"> {formatDuration(r.durationMs)}</span></text>
              <text fg="#facc15">    {r.model}</text>
            </box>
          )}</For>
          <Show when={changes().length}>
            <text><b>Cambi di modello</b></text>
            <For each={changes()}>{(f) => (<box flexDirection="column">
              <text><span fg="#fb923c">↪ {f.agent}</span><span fg="#94a3b8"> · {f.reason}</span></text>
              <text fg="#94a3b8">    da {f.from}</text>
              <text fg="#facc15">    a {f.to}</text>
            </box>)}</For>
          </Show>
          <text><b>Totale per modello</b></text>
          <For each={totalsByModel(rows())}>{(t) => (
            <text><span fg="#22c55e">{formatDuration(t.durationMs)}</span><span fg="#facc15"> {t.model}</span></text>
          )}</For>
        </box>
      </Show>);
    };

    const cleanups = [
      ctx.ui.slot({ append: "home.footer.status", render: () => <Footer /> }),
      ctx.ui.slot({ append: "prompt.footer.status", render: (input) => <Footer sessionID={input.sessionID} /> }),
      ctx.ui.slot({ append: "sidebar.content", render: (input) => <Sidebar sessionID={input.sessionID} /> }),
    ];
    let notifiedFor = null;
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
    // Better or cheaper models found by the daily check: a warning, nothing else.
    const warnAdvice = async () => {
      const { id, items } = await ctx.client.rpc(UsageRpc).advice({}, here());
      if (!items.length) return;
      ctx.ui.toast.show({ title: "MPO: modelli più convenienti", message: formatAdvice(items), variant: "warning", duration: 20000 });
      await ctx.client.rpc(UsageRpc).advice({ seen: id }, here());
    };
    warnAdvice().catch(() => {});
    const offs = [...["credential.updated", "credential.switched", "integration.updated"].map((type) => ctx.data.on(type, accountsChanged)), ctx.client.rpc(UsageRpc).events.on("advice", () => { warnAdvice().catch(() => {}); }), ctx.client.rpc(UsageRpc).events.on("fallback", (event) => onFallback(event.data)), ctx.client.rpc(UsageRpc).events.on("showUsage", (event) => showTokens(event.data.sessionID, event.data.view, event.data.candidates, event.data.days, event.data.version)), ctx.data.on("session.created", () => { notify().catch(() => {}); warnAdvice().catch(() => {}); }), ctx.data.on("session.step.failed", () => { refreshUsage(true).catch(() => {}); })];
    notify().catch(() => {});
    return () => { clearInterval(timer); clearInterval(usageTimer); clearTimeout(accountsTimer); for (const off of [...offs, ...cleanups]) try { off?.(); } catch {} };
  },
});
