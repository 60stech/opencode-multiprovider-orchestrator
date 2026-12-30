# Changelog

## 0.1.28
- Configurazione globale (cartella utente) ereditata da tutti i progetti, con configurazione propria opzionale per singolo progetto: scelta in Web e CLI (`--global` / `--project`).
- Plugin: usa la cartella del progetto aperto, non quella in cui è partito il servizio OpenCode.
- Plugin: i modelli degli agenti si applicano anche se l'orchestratore non ha un modello reale; i subagenti non vengono più trasformati in orchestrator.
- Plugin: nessun file scritto nei progetti senza configurazione propria; errori riportati nei log invece che ignorati.
- Verifica modelli: riconoscimento al salvataggio (Web e CLI, forzabile), prova reale con "Prova modello" o `mpo doctor --test-models`.
- Discovery compatibile con OpenCode 2.7 (`opencode models` senza argomenti); Copilot non finge più `auto` quando la discovery fallisce.
- Auto-configura: l'orchestratore riceve un modello reale, `current-session` resta fallback finale.
- Orchestratore con OpenCode `current-session` al primo posto: usa il modello selezionato in OpenCode, non il primo modello `opencode/*` dell'elenco (0.1.27) né GitHub/OpenRouter.
- Test: il controllo aggiornamenti non scrive più una falsa versione 0.2.0 nella cache dell'utente.

## 0.1.27
- Orchestration OpenCode risolve modello provider opencode, non fallback GitHub/OpenRouter.

## 0.1.26
- Plugin governa modello orchestratore dalla cascata configurata, non selezione sessione OpenCode.

## 0.1.25
- Web config parte con Mock disabilitato, discovery reale default.

## 0.1.24
- Web ricarica configurazione salvata precedente provider/task/policy.

## 0.1.23
- Agent orchestrator OpenCode current-session: nessuna riga model invalida, usa modello sessione OpenCode.

## 0.1.22
- Cooldown minimo 5 minuti provider/modello fallito, saltato nelle chiamate successive.

## 0.1.21
- Fallback finale OpenCode current-session automatico al salvataggio, nascosto nei task Web.

## 0.1.20
- Web OpenCode current-session sempre disponibile senza discovery, salvataggio non bloccato.

## 0.1.19
- Auto-configura orchestration: OpenCode reale instanceId primario, non OpenRouter.

## 0.1.18
- Discovery OpenCode: current-session senza CLI. Copilot: auto fallback, provider non saltato.

## 0.1.17
- Rilevamento account connessi: riconosce GitHub Copilot anche se auth list mostra nome display invece id.

## 0.1.16
- Github Copilot Free: se discovery modelli fallisce/non espone elenco, modello auto dichiarato invece di errore.

## 0.1.15
- Auto-configura: provider ruotati tra task (OpenRouter/Copilot/Ollama ecc. usati davvero), OpenCode solo orchestrazione/fallback finale; fix instanceId.

## 0.1.14
- Plugin: agent-pack auto-installato nel progetto all avvio se mancante, mai sovrascritto.

## 0.1.13
- Web: sezione Provider collassabile ed elenco modelli di ciascun provider collassabile chiuso di default con conteggio.

## 0.1.12
- Web: pulsante "Auto-configura tutti i task": per ogni task modello suggerito (*), tutti gli N account dello stesso provider in fallback con stesso modello, più un provider diverso come fallback finale.

## 0.1.11
- Modelli sempre in ordine alfabetico (discovery, card, dropdown); se modello cascata assente/non più disponibile viene selezionato automaticamente quello suggerito (*) per task.

## 0.1.10
- Web: pulsante "Salva configurazione" scrive multiprovider-orchestrator.json nella cartella corrente con backup automatico (prima solo Export JSON manuale).

## 0.1.9
- Web fix: UI logic e pricing incorporati inline in index.html (niente import moduli separati che su Windows lasciavano menu provider/task vuoti).

## 0.1.8
- Multi-account per TUTTI i provider: istanza = provider + `accountLabel` (etichetta da OpenCode /connect). Cascate possono contenere stesso provider più account; su quota/429 MPO fa `opencode auth switch <provider> <account>` e riprova account successivo, con cooldown account esaurito. CLI: `--providers github-copilot@personale,github-copilot@lavoro`; Web: campo Account per istanza, aggiungi provider due volte.

## 0.1.7
- Windows fix: OpenCode discovery/auth/version/update commands route `opencode.cmd` through `cmd.exe` (Node execFile on .cmd shims fails EINVAL). Github Copilot model discovery works on Windows.

## 0.1.6 — 2026-12-30

- Config checks `opencode auth list` first: providers already connected in OpenCode are shown as connected and no API key is asked. For API-key providers not connected, CLI asks with masked input and Web shows a password field. Keys are stored in the Windows user environment variable; on Linux/macOS in `~/.config/opencode-multiprovider-orchestrator/credentials.env` (0600) loaded from the shell profile. Keys never enter config files or logs. Opening an OpenCode session checks npm automatically and shows a TUI toast if a newer version exists and a permanent statusbar indicator `MPO ● attivo v<version>` (plus update notice when available) in home/prompt footer, showing active agent and provider/model while OpenCode calls agents; setup/doctor/Web also check npm for a newer version (24h cache, opt-out `MPO_NO_UPDATE_CHECK=1` / `--no-update-check`), show the update command and, in interactive CLI, ask before running `opencode plugin update` + reload.


## 0.1.5 — 2026-12-30

- After model discovery, CLI and Web show input/output prices per 1M tokens, estimated task cost, pricing source and the recommended model for the selected task marked `(*)`. Prices come from Models.dev (24h cache) plus known provider prices; unverifiable prices stay `n/d`. Github Copilot Free `auto` is shown as plan-credit based with no exposed model price; local models show zero marginal cost.


## 0.1.4 — 2026-12-30

- Provider label set to Github Copilot (Free/Pro/Pro+/Max/Business), separate from Muse API.
- GitHub Actions now publishes automatically on push to `main` when `package.json` contains a version not yet on npm; existing versions are skipped. It also creates the matching GitHub Release with guide PDF and ZIP.


## 0.1.3 — 2026-12-30

- Fix Windows OpenCode detection/discovery: Node child processes now launch `opencode.cmd` instead of the extensionless/PowerShell shim, so the wizard finds OpenCode when it is already in PATH. Provider label clarified as Muse (Free/Pro/Pro+/Max/Business), and Muse API (Meta Model API, `MODEL_API_KEY`) added as a separate provider.


## 0.1.2 — 2026-12-30

- Correct installation order in guide/README: run `opencode reload` before `opencode plugin list` after installing or removing the plugin.
- Document Windows PowerShell execution-policy workaround (`RemoteSigned` for current user or `opencode.cmd`).
- Publish workflow now triggers only on GitHub Release publication, avoiding duplicate tag+release runs.


## 0.1.1 — 2026-12-30

- Fix Windows test paths so the CLI test suite runs correctly on Windows.
- First npm package publication completed; this patch validates npm Trusted Publishing through GitHub Actions.


## 0.1.0 — 2026-12-29

- Prima release pubblica beta.
- Wizard `mpo setup` e `mpo config` con scelta CLI/Web.
- Provider piani mensili, OAuth, API key e locali; discovery dinamica modelli.
- Cascate per task, fallback su limiti, cooldown, budget e reviewer diverso dal coder.
- Ollama Pro/Max/Team come piano mensile: signin locale `:cloud` consigliato, API key solo accesso diretto opzionale con stessi crediti.
- Claude Agent come provider integrato OpenCode, con verifica/aggiornamento guidato e consenso esplicito.
- Guida beginner PDF in italiano e immagini CLI/Web.
- Limiti: test mock/locali; fallback in-session OpenCode e account reali da verificare sul campo.
