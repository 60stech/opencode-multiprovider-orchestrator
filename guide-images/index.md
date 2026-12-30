# Immagini guida — MultiProvider Orchestrator by 60s Tech

Immagini PNG 1600×900 (16:9) per guida. Dati e modelli **mock dichiarati**: nessuna credenziale reale, nessun account collegato. Le schermate Web riproducono struttura e controlli della UI reale del prototipo (`public/index.html`); le schermate CLI riproducono il wizard PowerShell.

Rigenerazione: `python3 generate-guide-images.py`

## Configurazione da CLI (PowerShell)

### CLI 1 — Comando unico
![PowerShell con comando opencode plugin add @60stech/opencode-multiprovider-orchestrator e rilevamento OpenCode/Ollama locale](cli-01-comando-unico-setup.png)
*Didascalia: Installa il plugin da OpenCode: `opencode plugin add @60stech/opencode-multiprovider-orchestrator`. Poi ricarica con `opencode reload`, poi verifica con `opencode plugin list` e configura con `mpo config` (scelta CLI/Web).*

### CLI 2 — Scelta provider
![Wizard CLI con selezione multipla Copilot Pro, Ollama Pro piano mensile signin locale, Ollama locale, ChatGPT, Claude Code e OpenRouter](cli-02-scelta-provider.png)
*Didascalia: Configura uno o più provider insieme: abbonamenti OAuth, Ollama Pro/Max/Team piano mensile con signin locale `:cloud` (API key solo diretto opzionale, stessi crediti), altre API key e modelli locali senza chiave.*

### CLI 3 — Discovery modelli dinamici
![Wizard CLI che elenca modelli mock scoperti dinamicamente per Copilot Pro e Ollama Pro piano mensile signin locale](cli-03-discovery-modelli-dinamici.png)
*Didascalia: I modelli vengono letti dinamicamente dal provider/account, non da una lista hardcodata. Nell'immagine i nomi sono mock dichiarati.*

### CLI 4 — Preset e cascate proposte
![Wizard CLI con preset Bilanciato e cascate implementazione/review proposte](cli-04-preset-cascate-proposte.png)
*Didascalia: Scegli il preset e accetta o modifica le cascate per task: implementazione Copilot → Ollama Pro → locale, review con provider diverso dal coder.*

### CLI 5 — Riepilogo, conferma e backup
![Wizard CLI con riepilogo provider, budget, nessuna credenziale salvata, backup e rollback](cli-05-riepilogo-conferma-backup.png)
*Didascalia: Prima di salvare vedi riepilogo e protezioni: nessuna credenziale salvata, backup automatico e rollback con `mpo rollback`.*

### CLI 6 — Doctor, test e OpenCode
![PowerShell con mpo doctor, mpo test con fallback 429 simulato e avvio opencode](cli-06-doctor-test-opencode.png)
*Didascalia: `mpo doctor` verifica la configurazione, `mpo test` prova il fallback su limite simulato, poi lavori normalmente con `opencode`.*

### CLI 7 — Scelta CLI o Web
![PowerShell con mpo config che chiede scelta tra wizard CLI e interfaccia Web locale](cli-07-config-scelta-cli-web.png)
*Didascalia: `mpo config` chiede l'interfaccia: Invio = CLI. Diretto con `mpo config --cli` oppure `mpo config --web`.*

## Configurazione Web locale

### Web 1 — Scelta Web e URL locale
![Schermata Web locale con comando mpo config --web e URL 127.0.0.1:4317](web-01-scelta-web-url-locale.png)
*Didascalia: La Web non richiede installazioni specifiche: `mpo config --web` avvia un server solo locale e apre il browser su `http://127.0.0.1:4317`.*

### Web 2 — Provider configurati
![Interfaccia Web con aggiunta provider e card Copilot Pro, Ollama Pro piano mensile signin locale e Ollama locale](web-02-provider-configurati.png)
*Didascalia: Aggiungi uno o più provider e verifica subito discovery modelli e tipo di autenticazione.*

### Web 3 — Dropdown provider → modelli dinamici
![Interfaccia Web con dropdown provider Ollama Pro piano mensile signin locale e dropdown modelli mock popolato dinamicamente](web-03-dropdown-provider-modelli.png)
*Didascalia: Quando selezioni un provider, il dropdown modelli si popola dinamicamente dai modelli disponibili per quel provider/account.*

### Web 4 — Cascata task e fallback
![Interfaccia Web con cascata implementation in tre righe provider/modello e controlli riordina/elimina](web-04-cascata-task-fallback.png)
*Didascalia: Per ogni task ordini la cascata provider/modello con frecce su/giù: se il primo raggiunge un limite, passa al fallback successivo.*

### Web 5 — Budget, reviewer e salvataggio
![Interfaccia Web con reviewer diverso dal coder, budget, max fallback, valida/export/salva](web-05-budget-reviewer-salvataggio.png)
*Didascalia: Imposta budget, massimo fallback e reviewer diverso dal coder; valida ed esporta JSON senza credenziali.*

### Web 6 — Dashboard stato fallback
![Dashboard Web locale con stato provider, ultimo fallback 429, budget e costo per task riuscito](web-06-dashboard-stato-fallback.png)
*Didascalia: Stato locale di provider, cooldown, ultimo fallback, crediti inclusi piano mensile Ollama/reset quando disponibili e costo per task riuscito.*

### CLI 8 — Claude Agent integrato OpenCode
![Wizard CLI che distingue provider integrato claude-agent assente in OpenCode vecchio e opzioni aggiorna/manuale/salta](cli-08-claude-agent-integrato.png)
*Didascalia: Claude Agent non è un plugin Anthropic separato: è un provider integrato OpenCode. Se manca, il wizard propone aggiornamento OpenCode con consenso; poi prerequisito Claude Code, `claude auth login` e `opencode auth login claude-agent`.*

### Web 7 — Claude Agent integrato
![Interfaccia Web con provider integrato claude-agent assente e pulsanti aggiorna OpenCode con conferma, comando manuale e salta](web-07-claude-agent-integrato.png)
*Didascalia: In Web vedi stato provider integrato e pulsanti: aggiorna OpenCode con conferma, comando manuale o salta. Se il provider è presente ma manca Claude Code, il pulsante diventa installazione guidata del prerequisito.*

### Web 8 — Gruppi e modelli suggeriti
![Pagina Web con numero di modelli da suggerire, cursore Prezzo/Qualità, gruppo Sviluppo e la sua catena](web-08-gruppi-e-suggerimenti.png)
*Didascalia: schermata reale del 30/12/2026. Sostituisce la vista per singolo task dell'immagine Web 4.*

### Web 9 — Pannello dei modelli suggeriti
![Pannello con i modelli proposti per ogni gruppo, prezzo, costo stimato e qualità](web-09-modelli-suggeriti.png)
*Didascalia: schermata reale del 30/12/2026, prezzi e punteggi cambiano. Web 8 e 9 non sono create da `generate-guide-images.py`.*
