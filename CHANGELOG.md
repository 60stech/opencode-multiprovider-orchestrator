# Changelog

## 0.1.36
- Nuovo comando `mpo version`: in OpenCode (`/mpo version`), nella chat dei client API e nel terminale. Mostra la versione, se c'è un aggiornamento e se l'API e il plugin in OpenCode hanno versioni diverse.

## 0.1.35
- Barra di stato e `usage`: una riga per ogni account collegato, anche se il provider non comunica i limiti.
- Limiti del piano Claude (sessione di 5 ore e settimana), chiesti a Claude Code con il suo comando `/usage`: nessun modello chiamato, credenziali mai lette.
- `mpo claude add`: accedi a un altro account Claude e lo aggiunge a OpenCode, in una cartella propria (`~/.mpo-claude-01`, `-02`…), con modelli separati o in rotazione. Anche `mpo claude login` (rinnova un accesso scaduto), `list` e `remove`. Limiti nella barra per ogni account; in `mpo config --web` ogni riga sceglie account e modello.
- Claude Agent: i nomi brevi (`opus`, `sonnet`…) mostrano la versione, per esempio Claude Opus 5.6, e ricevono il suo prezzo e punteggio: prima non venivano mai suggeriti.
- `mpo config --web`: un avviso dice quando il comando è stato chiuso e la pagina è scollegata.
- `mpo config --web`: ogni provider si apre e si chiude; all'avvio sono chiusi e mostrano solo il titolo.
- `mpo config --web`: accanto al modello scelto una card mostra la sua qualità su 100, dal rosso (0) al blu (100).
- Guida: avvio di `mpo api` per altri PC, con e senza Tailscale.
- Windows: Claude Code installato con npm non risulta più mancante in `mpo config --web`.

## 0.1.34
- `/mpo usage` in OpenCode e `mpo usage` nei client API ora mostrano le stesse cose: per ogni account usati / totale e percentuale, e per ogni gruppo i token sul totale. Il periodo è di 30 giorni; in OpenCode la sola sessione è `/mpo usage session`.
- `/mpo tips` in OpenCode: token sprecati nella sessione aperta e nei suoi subagenti (peso fisso, letture ripetute, risultati lunghi, cache).
- API: `mpo tips` nella chat analizza la richiesta di quella chat e indica istruzioni troppo lunghe, strumenti mai usati, letture ripetute e chat da chiudere. Sopra i 50 mila token il terminale lo suggerisce.
- Nuovo comando `/mpo models` in OpenCode e `mpo models` nella chat dei client API: per ogni gruppo i fallback suggeriti, con punteggio, pesi, errori e tempi reali di ogni modello. Per i modelli `auto` contano successi, tempi e la qualità media stimata dei modelli usati dal provider. Non cambia la configurazione.

## 0.1.33
- API: `mpo costs` e `mpo usage` rispondono anche dagli altri PC collegati con la chiave.
- API: i comandi nella chat sono riconosciuti anche tra virgolette o apici e quando il client aggiunge messaggi di contesto; se uno non viene riconosciuto, il terminale lo segnala.

## 0.1.32
- API: autocompletamento mentre scrivi con `mpo/autocomplete`, per Continue e programmi simili (`/v1/fim/completions` e `/v1/completions`). Nuovo gruppo facoltativo **Autocompletamento** con la propria catena; il pulsante dei suggerimenti propone solo modelli di cui è stata misurata la velocità.
- API: una richiesta annullata mentre OpenCode la preparava ora viene fermata.
- Statistiche API: il salvataggio non fallisce più se in Windows un altro programma ha il file aperto.

## 0.1.31
- `mpo api`: espone l'OpenCode in esecuzione come API OpenAI-compatibile, per usare i modelli scelti da MPO da VS Code, da un altro PC o da altri client. `mpo/coding`, `mpo/research` e `mpo/review` lasciano strumenti e file al client; `mpo/agent` fa lavorare gli agenti su questo PC e risponde solo a programmi di questo PC, mai alla rete. Chiave obbligatoria, solo questo PC salvo `--host`. Avvia OpenCode se non è attivo e lo riavvia se si chiude; ogni nuova chat del client ha una propria sessione.
- Crediti: collegando, togliendo o cambiando un account la barra di stato si aggiorna subito, senza riavviare OpenCode. Con più account dello stesso provider gli avvisi di soglia sono separati.
- Più account dello stesso provider con un provider solo: con **Account automatico** (predefinito) MPO passa da solo all'account successivo quando uno fallisce; senza, ogni riga dei task indica il suo account. Il passaggio tra account resta spento finché non si conferma l'avviso sul rischio di sospensione (`policy.accountFallback`). Le configurazioni con una copia del provider per account vengono unite all'apertura della pagina. Le righe duplicate, prima ignorate in silenzio, ora vengono segnalate.
- MPO prova sempre tutta la cascata: tolto "Max fallback", che poteva escludere in silenzio le ultime righe. I valori già salvati vengono ignorati.
- Per ogni modello della cascata si sceglie quanti tentativi fare prima di passare al successivo (predefinito: 1, da 1 a 5). Si riprova solo per errori passeggeri e attese fino a 30 secondi.
- Tolto il budget in dollari da pagina Web, `mpo setup` e guida: non limitava la spesa in OpenCode.
- API: nuovo modello `mpo/auto`, che sceglie il gruppo (Sviluppo, Analisi o Revisione) in base a ogni richiesta, senza costi in più.
- API: se un modello rifiuta un parametro inviato dal client (Copilot in VS Code manda `temperature`), MPO lo toglie e ripete la richiesta invece di fallire.
- API: il terminale mostra da cosa è composto l'ingresso di ogni richiesta (istruzioni, strumenti, conversazione, risultati) e gli strumenti più pesanti, senza registrarne il contenuto.
- `mpo api stats`: token usati dai client negli ultimi giorni, per gruppo e per parte, con gli strumenti più pesanti e quelli mai usati.
- API: `mpo costs`, `mpo usage` e `mpo stats` scritti nella chat del client mostrano costi, crediti e token senza chiamare modelli.
- Documentazione: guida per VS Code (`docs/usare-mpo-da-vscode.md`) e quattro nuove pagine nella guida PDF, su più account, API, Copilot e Cline.
- Pagina Web: il rischio di usare più account resta visibile nella sezione del provider, con un pulsante per ritirare il consenso.

## 0.1.30
- Dopo il salvataggio (Web o CLI) e dopo `mpo rollback` OpenCode viene ricaricato da solo: la configurazione è subito attiva e le sessioni al lavoro continuano. Se la ricarica non riesce, il file resta salvato e MPO mostra il comando manuale. `--no-reload` la evita dalla CLI.
- Guida: tutte le immagini di CLI e Web ridisegnate sui testi attuali, nello stile originale.

## 0.1.29
- Interruttore per sessione: `/mpo on` attiva l'orchestrazione MPO, `/mpo off` ripristina agente e modello di prima, `/mpo` mostra lo stato. Le sessioni nuove partono con MPO spento e `orchestrator` non è più l'agente predefinito.
- Barra di stato: mostra se MPO è davvero attivo nella sessione e gli agenti in esecuzione con modello e durata.
- Barra laterale: cronologia di agenti e modelli usati nella sessione, subagenti compresi, con durata e totale per modello.
- Fallback automatico: se il modello di un agente MPO fallisce (quota, troppe richieste, accesso, modello non disponibile, errore o nessuna risposta), la stessa richiesta prosegue con il modello successivo della cascata, fino a `maxFallbacks` cambi. Il modello fallito riposa per `cooldownSec`, poi torna primo. Avviso a schermo e cronologia nella barra laterale.
- Gruppi: 4 catene di modelli e 4 agenti (Coordinamento, Analisi, Sviluppo, Revisione) invece di 8. "Personalizza un task" dà a un singolo task agente e catena propri. Le configurazioni precedenti restano valide: i task con la stessa catena del gruppo si uniscono da soli, per gli altri la pagina Web chiede quale tenere.
- Avviso giornaliero: con OpenCode aperto MPO rilegge benchmark e prezzi ogni 24 ore e avvisa se per un gruppo c'è un modello nettamente migliore allo stesso costo o meno caro a pari qualità. Non cambia la configurazione e non ripete lo stesso avviso.
- Guida PDF aggiornata: gruppi, uso in OpenCode, fallback reale e nuovo capitolo su come MPO rilegge benchmark e prezzi per suggerire il miglior compromesso. Lo script ora funziona anche su Windows.
- Suggerimenti: indichi quanti modelli per gruppo (1-10) e quanto contano prezzo e qualità; MPO propone i migliori riconosciuti da OpenCode, almeno uno per provider. Qualità dagli indici Artificial Analysis pubblicati da OpenRouter, riletti ogni 24 ore, o stimata dai voti di Design Arena (~); non più dal nome del modello.
- Orchestratore: fa da solo solo le letture semplici; per il resto delega solo agli agenti MPO (mai `explore` o `general` di OpenCode), così ogni task usa il modello configurato.
- Configurazione globale: i vecchi file degli agenti MPO nella cartella utente, che avevano la precedenza e bloccavano i modelli scelti, vengono spostati in `.mpo-backups`. Il salvataggio globale non crea più `agent-pack`.
- `/mpo usage`: pannello con i token usati da ogni task nella sessione (subagenti compresi), percentuale sul totale, ingresso, cache e uscita separati, modelli e costo. `/mpo usage all`: lo stesso su tutto lo storico di OpenCode, per tutti i progetti.
- `/mpo costs`: per ogni task, quanto sarebbero costati gli stessi token con i modelli configurati, ai prezzi pubblicati dai provider (cache compresa).
- Crediti: la barra di stato (una riga per account collegato) e la scheda di ogni provider nella pagina Web mostrano usato/totale per OpenRouter, GitHub Copilot e OpenCode Go con gli account già collegati. Verde, giallo dal 70%, arancione dal 90% con avviso, rosso al limite; soglie in `policy.usageThresholds`. Senza un totale comunicato non viene mostrata una percentuale.
- Web: validazione e salvataggio mostrano un pannello con esito, problemi, modelli e passo successivo; messaggi in italiano.
- Web: "+ Aggiungi fallback" aggiunge una riga visibile con un modello reale, anche per `orchestration`.
- Provider OpenCode: oltre a `current-session` si può scegliere un modello OpenCode fisso (es. `big-pickle`).
- "Prova modello" usa una cartella fissa: `opencode reload` non fallisce più con `Directory not found: ...mpo-model-test-*`.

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
