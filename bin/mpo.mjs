#!/usr/bin/env node
// mpo — MultiProvider Orchestrator easy CLI. One command: mpo setup
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { dirname, join } from "node:path";
import { PROVIDER_DEFINITIONS, definitionById, validateConfig, executeCascade } from "../src/core.mjs";
import { discoverModels } from "../src/discovery.mjs";
import { PRESETS, detectEnv, buildConfig, summarizeConfig, diffSummary, writeConfigWithBackup, rollbackLatest, readConfig } from "../src/setup.mjs";
import { checkConfigModels, testModel, formatCheck } from "../src/model-check.mjs";
import { startConfigServer } from "../src/server.mjs";
import { opencodeCommand, opencodeExec, reloadOpenCode } from "../src/opencode-command.mjs";
import { recommendModel, formatModelLabel } from "../src/pricing.mjs";
import { promptMasked, saveApiKey, apiKeyStorageDescription, detectOpenCodeConnectedProviders } from "../src/credentials.mjs";
import { checkForUpdate, updateMessage, versionLines } from "../src/update-check.mjs";
import { configTargets, locateConfig } from "../src/config-locate.mjs";
import { ensureAgentPack, retireAgentFiles } from "../src/agent-pack-install.mjs";
import { detectClaudeCode, installClaudeCode, claudeAuthGuidance, uninstallInstructions, detectClaudeAgentProvider, upgradeOpenCode, claudeAgentConnectGuidance } from "../src/claude-code.mjs";
const execFileP = promisify(execFile);
const args = process.argv.slice(2);
const cmd = args[0] || "setup";
const flag = name => args.includes("--"+name);
const opt = (name, dflt) => { const i = args.indexOf("--"+name); return i >= 0 ? args[i+1] : dflt; };
const targets = configTargets();
if (flag("global") && flag("project")) { console.error("Errore: usa solo uno tra --global e --project"); process.exit(1); }
if (flag("project") && !targets.project) { console.error("Errore: --project va usato dalla cartella di un progetto, non dalla cartella utente"); process.exit(1); }
const explicitTarget = Boolean(opt("out")) || flag("global") || flag("project");
let outFile = opt("out") || (flag("global") || !targets.project ? targets.global : targets.project);
// Commands that only read follow the same inheritance as the plugin.
const effectiveFile = () => explicitTarget ? outFile : locateConfig({ directory: process.cwd() })?.file || outFile;
const isGlobal = () => outFile === targets.global;
const mock = flag("mock");
/** Makes OpenCode use what was just written; demo runs leave it alone. */
async function applyConfig() {
  if (mock || flag("no-reload")) return false;
  const r = await reloadOpenCode();
  console.log(r.ok ? "✓ OpenCode ricaricato: configurazione già attiva" : `Configurazione salvata, ma OpenCode non si è ricaricato (${r.error}). Esegui: opencode reload`);
  return r.ok;
}

async function apiCmd() {
  const { startGateway, createKey, readKeyHash, isLoopback, keyFile, MODELS, DEFAULT_PORT } = await import("../src/gateway.mjs");
  const showKey = (key) => console.log(`\nChiave API (mostrata solo ora, salvala nel client):\n  ${key}\n`);
  if (args[1] === "key") { showKey(createKey()); console.log("La chiave precedente non vale più. Se l'API è in esecuzione, riavviala."); return; }
  if (args[1] === "stats") {
    const { readStats, sumStats, formatStats } = await import("../src/gateway-stats.mjs"), days = Number(opt("days", 30));
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error("--days deve essere tra 1 e 90");
    console.log(formatStats(sumStats(readStats(), days), days).join("\n")); return;
  }
  const host = opt("host", "127.0.0.1"), port = Number(opt("port", DEFAULT_PORT));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Porta non valida");
  if (["0.0.0.0", "::"].includes(host) && !flag("allow-all-interfaces")) throw new Error("Per ascoltare su tutte le reti aggiungi --allow-all-interfaces, oppure indica l'indirizzo LAN di questo PC con --host");
  if (!readKeyHash()) showKey(createKey());
  const { close } = await startGateway({ host, port, autoApprove: flag("auto-approve"), log: (line) => console.log(`${new Date().toLocaleTimeString()} ${line}`) });
  console.log(`✓ API OpenAI-compatibile attiva: http://${host.includes(":") ? `[${host}]` : host}:${port}/v1\n  Cartella di lavoro: ${process.cwd()}\n  Modelli:`);
  for (const [id, m] of Object.entries(MODELS)) console.log(`    ${id.padEnd(14)} ${m.about}`);
  console.log(`  Chiave: solo l'impronta è salvata in ${keyFile()}; nuova chiave con: mpo api key`);
  if (!isLoopback(host)) console.log("⚠ Raggiungibile dalla rete, senza cifratura: usala solo in una rete fidata o in VPN.\n  Dagli altri PC si usano solo i modelli: mpo/agent, che lavora sui file, risponde solo a questo PC (http://127.0.0.1:" + port + "/v1).");
  console.log(flag("auto-approve") ? "⚠ --auto-approve: mpo/agent esegue anche i comandi che chiederebbero conferma." : "  Le azioni che chiedono conferma (per esempio i comandi) vengono rifiutate; --auto-approve le consente.");
  console.log("  Se OpenCode si chiude viene riavviato da solo. Ctrl+C chiude l'API, non OpenCode.");
  for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => { close(); process.exit(0); });
}

async function claudeCmd() {
  const c = await import("../src/claude-accounts.mjs"), { claudeUsage } = await import("../src/claude-usage.mjs");
  const file = c.openCodeConfigFile(), config = c.readOpenCodeConfig(file), action = args[1], accounts = c.accountsIn(config || {});
  const manual = (next) => `${file} contiene commenti: per non perderli non lo modifico. Aggiungi tu questo blocco, poi esegui opencode reload:\n\n${JSON.stringify({ providers: { "claude-agent": next.providers["claude-agent"] } }, null, 2)}`;
  if (action === "list") {
    const [states, usage] = await Promise.all([Promise.all(accounts.map((a) => c.status(a.dir))), claudeUsage({ accounts })]);
    accounts.forEach((a, i) => console.log(`${states[i].loggedIn ? "✓" : "✗"} ${a.name}  ${a.dir}\n    ${states[i].loggedIn ? `${states[i].email || "account collegato"} · piano ${states[i].subscriptionType || "n/d"}${((e) => !e ? "" : e.expired ? ` · ⚠ accesso scaduto: mpo claude login ${a.name}` : ` · ${e.soon ? "⚠ " : ""}accesso fino al ${e.text}`)(c.expiry(states[i]))}` : `non collegato: mpo claude login ${a.name}`}\n    ${usage[i].meters.map((m) => `${m.label} ${Math.round(m.percent)}%`).join(" · ") || "limiti n/d"}\n    ${a.rotates ? "in rotazione automatica" : a.models.length ? `${a.models.length} modelli da scegliere nei gruppi` : "account predefinito"}`));
    return;
  }
  if (action === "login") {
    const name = args[2] || (accounts.length === 1 ? accounts[0].name : ""), account = accounts.find((a) => a.name === name);
    if (!account) throw new Error(`Indica quale account: mpo claude login <${accounts.map((a) => a.name).join("|")}>`);
    if (!input.isTTY) throw new Error("mpo claude login va eseguito in un terminale: serve il tuo accesso nel browser");
    const before = await c.status(account.dir);
    if (before.missing) throw new Error("Claude Code non trovato: installalo, poi riprova (mpo doctor)");
    console.log(`Nuovo accesso per "${name}" (${account.dir})${before.email ? `: usa ${before.email}` : ""}.\n${c.noBrowser() ? "Qui non c'è un browser: apri sul tuo PC il link che compare e, se ricevi un codice, incollalo in questo terminale." : "Si apre il browser."} Se sei già dentro con un altro account Claude, apri il link in una finestra in incognito.\n`);
    const code = await c.login(account.dir), after = await c.status(account.dir);
    if (code !== 0 || !after.loggedIn) throw new Error("Accesso non completato: riprova con lo stesso comando");
    for (const a of accounts.filter((x) => x !== account)) if (c.sameAccount(after, await c.status(a.dir))) console.log(`⚠ È lo stesso account di "${a.name}": ripeti il comando ed entra con quello giusto.`);
    if (before.email && !c.sameAccount({ ...before, loggedIn: true }, after)) console.log(`⚠ Prima era ${before.email}, ora è ${after.email}: se non è voluto, ripeti il comando.`);
    console.log(`✓ Accesso rinnovato${c.expiry(after) ? `, valido fino al ${c.expiry(after).text}` : ""}. Gruppi e modelli restano come sono.`);
    return;
  }
  if (action !== "add" && action !== "remove") { console.log("Uso:\n  mpo claude add [nome] [--rotate]   accede a un altro account Claude e lo aggiunge a OpenCode\n  mpo claude login <nome>            rifà l'accesso quando scade (principale per il primo)\n  mpo claude list                    account, piano, scadenza e limiti usati\n  mpo claude remove <nome>           lo toglie da OpenCode; la cartella e l'accesso restano"); return; }
  if (action === "remove") {
    if (!config) throw new Error(`${file} contiene commenti: togli l'account a mano`);
    const r = c.removeAccount(config, args[2]), mpo = readConfig(effectiveFile());
    const used = Object.entries(mpo?.tasks || {}).filter(([, rows]) => rows.some((e) => r.models.includes(e.modelId))).map(([task]) => task);
    const backup = c.saveOpenCodeConfig(r.config, file);
    console.log(`✓ Account ${args[2]} tolto da OpenCode (backup: ${backup})\n  L'accesso resta in ${c.folderOf(args[2])}`);
    if (used.length) console.log(`⚠ I suoi modelli sono ancora nei gruppi ${used.join(", ")}: toglili con mpo config --web`);
    await applyConfig(); return;
  }
  if (!input.isTTY) throw new Error("mpo claude add va eseguito in un terminale: serve il tuo accesso nel browser");
  if ((await c.status()).missing) throw new Error("Claude Code non trovato: installalo, poi riprova (mpo doctor)");
  let name = args[2] && !args[2].startsWith("--") ? args[2] : "";
  // A folder left by an interrupted sign-in is used again.
  if (!name) name = c.nextName(accounts, (dir) => c.foreignFolder(dir));
  if (!c.validName(name)) throw new Error("Nome non valido: usa lettere minuscole, numeri e trattini, al massimo 20 caratteri");
  const dir = c.folderOf(name);
  if (c.foreignFolder(dir)) throw new Error(`${dir} esiste già e non è di Claude Code: scegli un altro nome`);
  const rl = createInterface({ input, output });
  let rotate = flag("rotate");
  try {
    console.log(`Nuovo account Claude: ${name}\nCartella: ${dir} (il tuo accesso attuale non cambia)\n\n⚠ Usa solo account tuoi o che sei autorizzato a usare. Prima di alternarli per superare i limiti controlla i termini di Anthropic.\n`);
    if (!rotate) rotate = (await rl.question("Come vuoi usarlo?\n  1. Modelli separati, che scegli tu nei gruppi MPO (Invio)\n  2. Rotazione: al limite OpenCode passa all'altro account\n> ")).trim() === "2";
    if (!(await c.status(dir)).loggedIn) await rl.question((c.noBrowser() ? "\nQui non c'è un browser: apri sul tuo PC il link che compare e, se ricevi un codice, incollalo in questo terminale." : "\nSi apre il browser.") + " Se sei già dentro con un altro account Claude, esci oppure apri il link in una finestra in incognito.\nInvio per continuare, Ctrl+C per annullare: ");
  } finally { rl.close(); }
  let me = await c.status(dir);
  if (!me.loggedIn) { await c.login(dir); me = await c.status(dir); }
  if (!me.loggedIn) throw new Error("Accesso non completato: non ho cambiato nulla. Riprova con lo stesso comando");
  for (const a of accounts.filter((x) => x.dir !== dir)) if (c.sameAccount(me, await c.status(a.dir))) throw new Error(`È lo stesso account di "${a.name}": non ho cambiato OpenCode. Per accedere con un altro:\n  ${process.platform === "win32" ? `$env:CLAUDE_CONFIG_DIR = "${c.absolute(dir)}"; claude auth logout; Remove-Item Env:CLAUDE_CONFIG_DIR` : `CLAUDE_CONFIG_DIR="${c.absolute(dir)}" claude auth logout`}\npoi ripeti mpo claude add ${name}`);
  console.log(`✓ Accesso riuscito (piano ${me.subscriptionType || "n/d"})`);
  // The same models as the main account; the four families when OpenCode cannot list them.
  const known = new Set(accounts.flatMap((a) => a.models)), listed = rotate ? [] : await discoverModels({ instanceId: "claude", definitionId: "claude-agent" }, {}).then((d) => d.source === "opencode models" ? d.models : []).catch(() => []);
  const next = c.addAccount(config || {}, name, { rotate, ids: listed.map((m) => m.id).filter((id) => !known.has(id)) });
  if (!config) { console.log(manual(next)); return; }
  const backup = c.saveOpenCodeConfig(next, file);
  console.log(`✓ Aggiunto a ${file}${backup ? ` (backup: ${backup})` : ""}`);
  await applyConfig();
  if (!(await detectOpenCodeConnectedProviders()).has("claude-agent")) console.log("Se Claude Agent non è ancora collegato: opencode auth login claude-agent");
  console.log(rotate ? "I modelli Claude che usi già passano all'altro account quando raggiungono il limite." : `Ora esegui mpo config --web: in ogni riga scegli "Claude Agent · ${name}" come provider, poi il modello.`);
}

async function sh(file, a) { try { const c = file === "opencode.cmd" ? opencodeExec(a) : { file, args: a }; const { stdout } = await execFileP(c.file, c.args, { timeout: 15000, windowsHide: true }); return { ok: true, stdout: stdout.trim() }; } catch (e) { return { ok: false, error: e.code || e.message }; } }
async function detect() {
  const oc = await sh(opencodeCommand(), ["--version"]);
  const env = detectEnv();
  let ollama = { ok: false, models: [] };
  try { const d = await discoverModels({ instanceId: "ollama-1", definitionId: "ollama" }, { mock }); ollama = { ok: true, models: d.models, source: d.source }; } catch (e) { ollama = { ok: false, error: e.message }; }
  return { opencode: oc, env, ollama };
}
function printDetect(d) {
  console.log(d.opencode.ok ? `✓ OpenCode trovato (${d.opencode.stdout.split("\n")[0]})` : "✗ OpenCode non trovato nel PATH — installalo, poi dentro OpenCode fai /connect per i provider OAuth.");
  console.log("Variabili ambiente presenti (solo nome, mai valore): " + (d.env.filter(e=>e.present).map(e=>e.name).join(", ") || "nessuna"));
  console.log(d.ollama.ok ? `✓ Ollama locale: ${d.ollama.models.length} modelli (${d.ollama.models.slice(0,5).map(m=>m.id).join(", ")})` : "· Ollama locale non rilevato (ok se non lo usi).");
}
async function ollamaPlanOptions(rl) {
  let plan = opt("ollama-plan", "pro").toLowerCase();
  let accessMethod = opt("ollama-access", "local-signin").toLowerCase();
  if (rl && !opt("ollama-plan")) {
    console.log("\nOllama è un piano mensile con crediti inclusi. Quale piano hai?");
    console.log("  1. Pro (consigliato)  2. Max  3. Team");
    const ans = await rl.question("Piano Ollama [Invio = Pro]: ");
    plan = ["pro","max","team"][parseInt(ans,10)-1] || "pro";
  }
  if (rl && !opt("ollama-access")) {
    console.log("Come vuoi usare il piano mensile Ollama?");
    console.log("  1. Consigliato: ollama signin + server locale + modelli :cloud (nessuna API key)");
    console.log("  2. Diretto API key verso ollama.com/api (stesso account/piano/crediti)");
    const ans = await rl.question("Metodo Ollama [Invio = 1 signin locale]: ");
    accessMethod = ans.trim() === "2" ? "api-key" : "local-signin";
  }
  if (!["pro","max","team"].includes(plan)) throw new Error("--ollama-plan deve essere pro|max|team");
  if (!["local-signin","api-key"].includes(accessMethod)) throw new Error("--ollama-access deve essere local-signin|api-key");
  if (accessMethod === "local-signin") console.log("Ollama piano mensile: esegui ollama signin una volta; useremo server locale e modelli :cloud, nessuna API key.");
  else console.log("Ollama piano mensile diretto: API key solo in OLLAMA_API_KEY; stessi crediti del piano, non pay-as-you-go separato.");
  return { plan, accessMethod };
}
async function discoverSelected(ids, rl, preset = "bilanciato") {
  const selected = [];
  const connected = mock ? new Set() : await detectOpenCodeConnectedProviders({ command: opencodeCommand() });
  for (const rawId of ids) {
    const [id, accountLabel] = rawId.split("@");
    const def = definitionById(id); if (!def) { console.log(`Provider sconosciuto, salto: ${id}`); continue; }
    const ollamaOpts = id === "ollama-cloud" ? await ollamaPlanOptions(rl) : {};
    const access = def.accessMethods?.find(a => a.id === ollamaOpts.accessMethod);
    const envVar = access?.envVar || def.envVar;
    if (connected.has(def.opencodeProviderId)) {
      console.log(`✓ ${def.label}: già connesso a OpenCode (${def.opencodeProviderId}); API key non richiesta.`);
    } else if (envVar && rl && !flag("yes") && !mock) {
      const present = !!process.env[envVar];
      console.log(`\n${def.label} richiede API key (${envVar}). Verrà salvata in ${apiKeyStorageDescription()}, mai nel file di configurazione o nei log.`);
      const key = await promptMasked(present ? `API key ${envVar} [Invio = mantieni esistente]: ` : `API key ${envVar} [Invio = salta]: `);
      if (key.trim()) { const saved = await saveApiKey(envVar, key.trim()); console.log(`✓ Salvata in ${saved.storage}. Apri un nuovo terminale per OpenCode.`); }
    }
    process.stdout.write(`Discovery modelli ${def.label}... `);
    try {
      const d = await discoverModels({ instanceId: id+"-"+(accountLabel||"1"), definitionId: id, accountLabel, baseURL: access?.baseURL || def.baseURL, envVar: access?.envVar, ...ollamaOpts }, { mock, force: true });
      console.log(`${d.models.length} modelli da ${d.source}`);
      let models = d.models;
      if (rl && models.length > 1 && !flag("yes")) {
        const recommended = recommendModel(models, "implementation", preset);
        console.log("  (*) consigliato per implementation con preset " + preset);
        console.log(models.map((m,i)=>`  ${i+1}. ${formatModelLabel(m, { recommended: m.id === recommended?.id, task: "implementation" })}`).join("\n"));
        const pick = await rl.question(`Modello preferito per ${def.label} [Invio = automatico dal preset]: `);
        const idx = parseInt(pick, 10) - 1;
        if (models[idx]) models = [models[idx], ...models.filter((_,i)=>i!==idx)];
      }
      selected.push({ definitionId: id, instanceId: id+"-"+(accountLabel||"1"), accountLabel, models, ...ollamaOpts });
    } catch (e) {
      console.log(`fallita: ${e.message}`);
      if (rl && !flag("yes")) {
        const manual = await rl.question(`ID modello manuale per ${def.label} (Invio = salta provider): `);
        if (manual.trim()) selected.push({ definitionId: id, instanceId: id+"-"+(accountLabel||"1"), accountLabel, models: [{ id: manual.trim() }], ...ollamaOpts });
      } else if (opt("model")) {
        const pair = args.filter(a=>a.includes("=")).map(a=>a.split("=")).find(([k])=>k===id);
        if (pair) selected.push({ definitionId: id, instanceId: id+"-"+(accountLabel||"1"), accountLabel, models: [{ id: pair[1] }], ...ollamaOpts });
      }
    }
  }
  return selected;
}

async function ensureClaudeCode(ids, rl) {
  if (!ids.includes("claude-agent")) return ids;
  const mockScenario = opt("mock-claude-scenario", flag("mock-claude-missing") || process.env.MPO_MOCK_CLAUDE_MISSING === "1" ? "prerequisite-missing" : "ready");
  let provider = await detectClaudeAgentProvider({ mock, mockScenario });
  console.log("\nClaude Agent è un provider integrato in OpenCode, non un plugin Anthropic separato.");
  console.log(provider.opencodeInstalled ? `✓ OpenCode ${provider.opencodeVersion || ""}` : "✗ OpenCode non trovato");
  if (!provider.providerPresent) {
    console.log("✗ Provider integrato claude-agent non presente (OpenCode troppo vecchio o assente).");
    const plan = provider.upgradePlan;
    console.log(`Aggiornamento ufficiale proposto: ${plan.displayCommand} (${plan.note})`);
    let choice = opt("opencode-upgrade", "");
    if (!choice && flag("upgrade-opencode")) choice = "yes";
    if (!choice && rl) {
      console.log("  1. Aggiorna OpenCode ora (solo dopo conferma esplicita)");
      console.log("  2. Mostra comando manuale e salta Claude Agent per ora");
      console.log("  3. Salta Claude Agent");
      const ans = await rl.question("Scelta [Invio = 3 Salta]: ");
      choice = ans.trim() === "1" ? "prompt" : ans.trim() === "2" ? "manual" : "skip";
    }
    if (!choice) choice = "skip";
    if (choice === "manual") { console.log(`Manuale: ${plan.displayCommand}\nPoi: opencode --version && opencode models`); return ids.filter(id => id !== "claude-agent"); }
    if (choice !== "prompt" && choice !== "yes") { console.log("Claude Agent saltato."); return ids.filter(id => id !== "claude-agent"); }
    if (choice === "prompt") {
      const confirm = await rl.question("Confermi aggiornamento OpenCode? Scrivi AGGIORNA per procedere: ");
      if (confirm.trim() !== "AGGIORNA") { console.log("Aggiornamento annullato, niente eseguito."); return ids.filter(id => id !== "claude-agent"); }
    }
    const up = await upgradeOpenCode({ consent: true, opencodeVersion: provider.opencodeVersion || "", mock, onLine: line => console.log("  " + line) });
    for (const line of up.log || []) console.log("  " + line);
    if (!up.ok) { console.log(`✗ Provider claude-agent ancora non disponibile (${up.reason}). Manuale: ${plan.displayCommand}`); return ids.filter(id => id !== "claude-agent"); }
    provider = up.provider;
    console.log(`✓ OpenCode aggiornato; provider integrato claude-agent presente (${provider.opencodeVersion || "versione verificata"}).`);
  } else {
    console.log(`✓ Provider integrato claude-agent presente in OpenCode ${provider.opencodeVersion || ""}.`);
  }
  const status = provider.claudeCode || await detectClaudeCode({ mock, mockMissing: mockScenario === "prerequisite-missing" });
  if (status.installed) {
    console.log(`✓ Prerequisito Claude Code trovato: ${status.version}`);
    console.log(claudeAgentConnectGuidance().join("\n"));
    return ids;
  }
  const plan = status.installPlan;
  console.log("\nProvider presente, ma prerequisito Claude Code non trovato nel PATH.");
  console.log(`Comando ufficiale prerequisito per ${plan.shell}:`);
  console.log(`  ${plan.displayCommand}`);
  console.log(`Fonte ufficiale: ${plan.docsUrl}`);
  let choice = opt("claude-install", "");
  if (!choice && flag("install-claude-code")) choice = "yes";
  if (!choice && rl) {
    console.log("Cosa vuoi fare?");
    console.log("  1. Installa prerequisito ora (guidato, solo dopo conferma esplicita)");
    console.log("  2. Mostra comando manuale e salta Claude Agent per ora");
    console.log("  3. Salta Claude Agent");
    const ans = await rl.question("Scelta [Invio = 3 Salta Claude Agent]: ");
    choice = ans.trim() === "1" ? "prompt" : ans.trim() === "2" ? "manual" : "skip";
  }
  if (!choice) choice = "skip";
  if (choice === "manual") {
    console.log("\nInstallazione manuale ufficiale prerequisito:");
    console.log(`  ${plan.manualCommand}`);
    console.log("Poi verifica: claude --version");
    console.log(claudeAgentConnectGuidance().join("\n"));
    console.log("Rimuovi prerequisito solo con istruzioni ufficiali:");
    for (const line of uninstallInstructions()) console.log("  " + line);
    return ids.filter(id => id !== "claude-agent");
  }
  if (choice !== "prompt" && choice !== "yes") { console.log("Claude Agent saltato. Puoi aggiungerlo dopo con: mpo config"); return ids.filter(id => id !== "claude-agent"); }
  if (choice === "prompt") {
    const confirm = await rl.question("Confermi installazione prerequisito ufficiale con il comando sopra? Scrivi INSTALLA per procedere: ");
    if (confirm.trim() !== "INSTALLA") { console.log("Installazione annullata, niente eseguito. Claude Agent saltato."); return ids.filter(id => id !== "claude-agent"); }
  }
  console.log("Installazione prerequisito Claude Code in corso (output senza credenziali)...");
  const result = await installClaudeCode({ consent: true, mock, onLine: line => console.log("  " + line) });
  for (const line of result.log || []) if (!line.startsWith("Official command")) console.log("  " + line);
  if (!result.ok) {
    console.log(`✗ Installazione prerequisito non completata (${result.reason || "errore"}). Manuale: ${plan.manualCommand}`);
    if (result.reason === "installed-but-not-on-path") console.log("Apri un nuovo PowerShell/terminale e verifica: claude --version");
    return ids.filter(id => id !== "claude-agent");
  }
  console.log(`✓ Prerequisito Claude Code installato/verificato: ${result.version}`);
  console.log(claudeAgentConnectGuidance().join("\n"));
  return ids;
}

async function maybeOfferUpdate(rl) {
  if (mock || flag("no-update-check")) return;
  const u = await checkForUpdate();
  if (!u.updateAvailable) return;
  console.log("\n" + updateMessage(u));
  if (rl && !flag("yes")) {
    const ans = await rl.question("Aggiornare ora il plugin in OpenCode? [s/N]: ");
    if (/^s/i.test(ans.trim())) {
      const up = await sh(opencodeCommand(), ["plugin", "update", "@60stech/opencode-multiprovider-orchestrator"]);
      console.log(up.ok ? "✓ Plugin aggiornato. Esegui opencode reload / riavvia OpenCode." : `Aggiornamento non riuscito: ${up.error}. Comando manuale: ${u.updateCommand}`);
      if (up.ok) await sh(opencodeCommand(), ["reload"]);
    }
  }
}
async function setup() {
  console.log("\nMultiProvider Orchestrator by 60s Tech — setup guidato\n");
  const rl = (input.isTTY || flag("interactive")) && !flag("yes") ? createInterface({ input, output }) : null;
  if (rl && !explicitTarget && targets.project) {
    const own = readConfig(targets.project) !== null;
    console.log("Dove vale questa configurazione?\n  1. Globale — tutti i progetti senza una propria configurazione\n  2. Solo questo progetto — ha la precedenza sulla globale");
    const ans = (await rl.question(`Scelta [Invio = ${own ? "2 Solo questo progetto" : "1 Globale"}]: `)).trim() || (own ? "2" : "1");
    outFile = ans === "2" ? targets.project : targets.global;
  }
  console.log(`Configurazione ${isGlobal() ? "globale" : "di progetto"}: ${outFile}`);
  await maybeOfferUpdate(rl);
  const d = await detect(); printDetect(d);
  let ids = opt("providers") ? opt("providers").split(",").map(s=>s.trim()) : null;
  if (!ids && rl) {
    console.log("\nQuali provider hai? (numeri separati da virgola)");
    PROVIDER_DEFINITIONS.filter(p=>p.id!=="mock").forEach((p,i)=>console.log(`  ${i+1}. ${p.label} [${p.authType}]`));
    console.log("  0. Mock demo (nessun account)");
    const ans = await rl.question("Scelta [es. 1,4,11]: ");
    const list = PROVIDER_DEFINITIONS.filter(p=>p.id!=="mock");
    ids = ans.split(",").map(s=>parseInt(s.trim(),10)).map(n=> n===0 ? "mock" : list[n-1]?.id).filter(Boolean);
  }
  if (!ids?.length) ids = mock ? ["mock","ollama-cloud","github-copilot"] : ["github-copilot","ollama"];
  ids = await ensureClaudeCode(ids, rl);
  let preset = opt("preset", "bilanciato");
  if (rl && !opt("preset")) {
    console.log("\nPreset: " + Object.entries(PRESETS).map(([k,v],i)=>`${i+1}. ${v.label}`).join("  "));
    const ans = await rl.question("Preset [Invio = Bilanciato]: ");
    preset = Object.keys(PRESETS)[parseInt(ans,10)-1] || "bilanciato";
  }
  const selected = await discoverSelected(ids, rl, preset);
  if (!selected.length) { console.error("Nessun provider con modelli. Collega un provider in OpenCode (/connect) o imposta env var, poi riprova: mpo setup"); rl?.close(); process.exitCode = 1; return; }
  const config = buildConfig({ selected, preset });
  console.log("\n--- Anteprima configurazione ---\n" + summarizeConfig(config));
  console.log("\n--- Diff ---\n" + diffSummary(readConfig(outFile), config));
  const v = validateConfig(config);
  console.log(v.ok ? "✓ Validazione ok" : "✗ Errori: " + v.errors.join("; "));
  if (v.warnings.length) console.log("Avvisi: " + v.warnings.join("; "));
  if (!v.ok) { rl?.close(); process.exitCode = 1; return; }
  if (flag("dry-run")) { console.log("\nDry-run: niente scritto."); rl?.close(); return; }
  if (!mock) {
    const checks = await checkConfigModels(config);
    console.log("\n--- Verifica modelli ---\n" + checks.models.map(formatCheck).join("\n"));
    if (checks.unrecognized.length && !flag("force")) {
      const go = rl ? await rl.question("\nAlcuni modelli non sono riconosciuti da OpenCode. Salvare comunque? [s/N]: ") : "";
      if (!/^s/i.test(go.trim())) { console.log("Niente scritto." + (rl ? "" : " Usa --force per salvare comunque.")); rl?.close(); process.exitCode = 1; return; }
    }
  }
  if (rl) { const ok = await rl.question("\nScrivo configurazione e agent-pack (backup automatico)? [S/n]: "); if (/^n/i.test(ok.trim())) { console.log("Annullato, niente scritto."); rl.close(); return; } }
  rl?.close();
  const res = writeConfigWithBackup(config, outFile, { pack: !isGlobal() }); if (isGlobal()) retireAgentFiles(dirname(outFile)); const pack = isGlobal() ? { installed: [] } : ensureAgentPack(dirname(outFile), config); if (pack.installed.length) console.log("✓ Agent-pack installato/aggiornato nel progetto: " + pack.installed.length + " file.");
  console.log(`\n✓ Config: ${res.outFile}${res.backup ? `\n✓ Backup precedente: ${res.backup}` : ""}\n✓ Agent pack: ${res.packDir}`);
  const applied = await applyConfig();
  console.log("\nPronto. Prossimi passi:\n  1. " + (applied ? "Attiva MPO nella sessione:  /mpo on" : "Applica la configurazione:  opencode reload") + "\n  2. Da PowerShell/terminale nel progetto:  opencode\n  3. Controllo:  mpo doctor    Test:  mpo test    Modifica config:  mpo config  (chiede CLI o Web)");
}
async function doctor() {
  console.log("MultiProvider Orchestrator — doctor\n");
  await maybeOfferUpdate(null);
  printDetect(await detect());
  const claudeProvider = await detectClaudeAgentProvider({ mock, mockScenario: opt("mock-claude-scenario", flag("mock-claude-missing") ? "prerequisite-missing" : "ready") });
  console.log(claudeProvider.providerPresent ? `✓ Claude Agent provider integrato OpenCode presente (${claudeProvider.opencodeVersion || ""}); prerequisito Claude Code: ${claudeProvider.claudeCode?.installed ? claudeProvider.claudeCode.version : "mancante"}` : `· Provider integrato claude-agent assente in OpenCode ${claudeProvider.opencodeVersion || ""}. Aggiornamento guidato: mpo setup (consenso esplicito) oppure ${claudeProvider.upgradePlan?.displayCommand}`);
  const file = effectiveFile(), cfg = readConfig(file);
  if (!cfg) { console.log(`✗ Nessuna config in ${file}. Esegui: mpo setup`); return; }
  console.log(`Configurazione in uso (${file === targets.global ? "globale" + (targets.project ? ", ereditata da questo progetto" : "") : "di progetto"}): ${file}`);
  const v = validateConfig(cfg);
  console.log(v.ok ? "✓ Config valida" : "✗ Config: " + v.errors.join("; "));
  console.log(summarizeConfig(cfg));
  const { models } = await checkConfigModels(cfg, { mock });
  console.log("\nVerifica modelli:\n" + models.map(formatCheck).join("\n"));
  if (!flag("test-models")) { console.log("Prova reale con un prompt minimo (consuma pochi token): mpo doctor --test-models"); return; }
  console.log("\nProva reale:");
  const entries = new Map(Object.values(cfg.tasks || {}).flat().map(e => [`${e.providerInstanceId}/${e.modelId}`, e]));
  for (const m of models.filter(m => m.status === "recognized" || m.status === "unknown")) console.log(formatCheck({ key: m.key, ...await testModel(cfg, entries.get(m.key), { mock }) }));
}
async function testCmd() {
  const cfg = readConfig(effectiveFile());
  if (!cfg) { console.error("Nessuna config. Esegui: mpo setup" + (mock ? " --mock --yes" : "")); process.exitCode = 1; return; }
  const v = validateConfig(cfg); console.log(v.ok ? "✓ Config valida" : "✗ " + v.errors.join("; "));
  for (const p of cfg.providers) {
    try { const d = await discoverModels(p, { mock, force: true }); console.log(`✓ ${p.label}: ${d.models.length} modelli (${d.source})`); }
    catch (e) { console.log(`✗ ${p.label}: discovery fallita — ${e.message}`); }
  }
  const cascade = cfg.tasks.implementation || [];
  const out = await executeCascade({ task: "implementation", cascade, policy: cfg.policy,
    runner: async (e, attempt) => { if (mock && e === cascade[0]) throw Object.assign(new Error("rate limit (simulato)"), { status: 429 }); return { costUsd: 0, result: "ok" }; } });
  console.log(out.ok ? `✓ Simulazione cascata implementation: ok via ${out.entry.providerInstanceId}/${out.entry.modelId}${mock ? " (primo provider 429 simulato → fallback)" : ""}` : `✗ Simulazione cascata: ${out.reason}`);
}
async function chooseConfigInterface() {
  if (flag("cli") && flag("web")) throw new Error("Usa solo una interfaccia: mpo config --cli oppure mpo config --web");
  if (flag("cli")) return "cli";
  if (flag("web")) return "web";
  if (flag("yes")) return "cli";
  const rl = createInterface({ input, output });
  try {
    console.log("Come vuoi configurare MultiProvider Orchestrator?");
    console.log("  1. CLI — wizard con domande e proposte consigliate");
    console.log("  2. Web — interfaccia locale nel browser (nessuna installazione specifica)");
    const answer = await rl.question("Scelta [Invio = 1 CLI]: ");
    return answer.trim() === "2" || /^web$/i.test(answer.trim()) ? "web" : "cli";
  } catch {
    return "cli";
  } finally {
    rl.close();
  }
}
function openBrowser(url) {
  const commands = {
    win32: ["cmd", ["/c", "start", "", url]],
    darwin: ["open", [url]],
    linux: ["xdg-open", [url]],
  };
  const command = commands[process.platform];
  if (!command) return false;
  try {
    const child = spawn(command[0], command[1], { detached: true, stdio: "ignore" });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
async function configCmd() {
  const choice = await chooseConfigInterface();
  if (choice === "cli") {
    const cfg = readConfig(effectiveFile());
    if (cfg) console.log("Configurazione attuale:\n" + summarizeConfig(cfg) + "\n");
    await setup();
    return;
  }
  const requestedPort = opt("port");
  const port = requestedPort === undefined ? 4317 : Number(requestedPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Porta non valida: usa --port 4317");
  const { url } = await startConfigServer(port);
  console.log(`Interfaccia Web locale: ${url}`);
  console.log("Nessuna installazione specifica: usa il browser già presente. Server solo su 127.0.0.1; Ctrl+C per fermarlo.");
  if (!flag("no-open")) {
    console.log(openBrowser(url) ? "Apro il browser..." : `Non riesco ad aprire il browser automaticamente: apri ${url}`);
  }
}
function help() {
  console.log(`MultiProvider Orchestrator by 60s Tech
Uso:
  mpo setup [--providers github-copilot@personale,github-copilot@lavoro,ollama-cloud,ollama]  (provider@account = più account, switch automatico in cascata) [--ollama-plan pro|max|team] [--ollama-access local-signin|api-key] [--opencode-upgrade prompt|manual|skip|yes] [--upgrade-opencode] [--claude-install prompt|manual|skip|yes] [--install-claude-code] [--preset bilanciato|risparmio|qualita|locale] [--dry-run] [--mock] [--yes] [--force] [--global|--project] [--out file]
  mpo doctor [--test-models]  rileva OpenCode/provider/env/config, verifica i modelli (--test-models: prova reale)
  mpo config [--cli|--web] [--port 4317] [--no-open]
  Dopo il salvataggio OpenCode viene ricaricato da solo; con --no-reload no (setup, config CLI, rollback)
                 senza flag chiede: 1 CLI wizard (Invio) oppure 2 Web locale
  Globale (cartella utente) = tutti i progetti; un progetto con una propria configurazione usa la sua.
  mpo test [--mock]  valida, discovery, simula cascata/fallback
  mpo rollback   ripristina ultimo backup config
  mpo api [--host IP] [--port 4318] [--auto-approve]   espone i modelli MPO come API OpenAI-compatibile
  mpo api key    crea una nuova chiave per l'API (la precedente non vale più)
  mpo api stats [--days 30]   token usati dai client, composizione e strumenti mai usati
  mpo claude add [nome] [--rotate]   accede a un altro account Claude e lo aggiunge a OpenCode (anche: login <nome>, list, remove <nome>)
  mpo version    versione installata e aggiornamenti
Installa da OpenCode:  opencode plugin add @60stech/opencode-multiprovider-orchestrator
Poi configura:  npx @60stech/opencode-multiprovider-orchestrator config  (oppure mpo config)
Alternativa GitHub:  opencode plugin add github:60stech/opencode-multiprovider-orchestrator`);
}
try {
  if (cmd === "setup") await setup();
  else if (cmd === "doctor") await doctor();
  else if (cmd === "test") await testCmd();
  else if (cmd === "rollback") { const r = rollbackLatest(outFile); console.log(`✓ Ripristinato ${r.outFile} da ${r.restoredFrom}`); await applyConfig(); }
  else if (cmd === "config") await configCmd();
  else if (cmd === "api") await apiCmd();
  else if (cmd === "claude") await claudeCmd();
  else if (["version", "--version", "-v"].includes(cmd)) console.log(versionLines(await checkForUpdate({ force: true })).join("\n"));
  else help();
} catch (e) { console.error("Errore:", e.message); process.exitCode = 1; }
