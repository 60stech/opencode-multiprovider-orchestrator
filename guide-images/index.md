# Immagini guida — MultiProvider Orchestrator by 60s Tech

Immagini PNG 1600×900 (16:9) per guida. Dati e modelli **mock dichiarati**: nessuna credenziale reale, nessun account collegato. Le schermate Web riproducono struttura e controlli della UI reale del prototipo (`public/index.html`); le schermate CLI riproducono il wizard PowerShell.

Rigenerazione: `python3 generate-guide-images.py`

## Configurazione da CLI (PowerShell)

### CLI 1 — Comando unico
![PowerShell con comando opencode plugin add @60stech/opencode-multiprovider-orchestrator e rilevamento OpenCode/Ollama locale](cli-01-comando-unico-setup.png)
*Didascalia: Installa il plugin da OpenCode: `opencode plugin add @60stech/opencode-multiprovider-orchestrator`. Poi ricarica con `opencode reload`, poi verifica con `opencode plugin list` e configura con `mpo config` (scelta CLI/Web).*

### CLI 2 — Scelta provider
![Wizard CLI con elenco numerato dei provider e scelta 2,6,13](cli-02-scelta-provider.png)
*Didascalia: Indichi i numeri dei provider che hai: abbonamenti, piani mensili, API key e modelli locali.*

### CLI 3 — Discovery modelli dinamici
![Wizard CLI con i modelli demo di Github Copilot e Ollama e il consigliato (*)](cli-03-discovery-modelli-dinamici.png)
*Didascalia: I modelli vengono letti dal provider/account. (*) è il consigliato; Invio lascia scegliere al preset. Nomi dimostrativi.*

### CLI 4 — Preset e catene proposte
![Wizard CLI con preset, budget e una catena per ognuno dei quattro gruppi](cli-04-preset-cascate-proposte.png)
*Didascalia: Il wizard propone una catena per gruppo; la revisione parte da un provider diverso da quello dello sviluppo.*

### CLI 5 — Conferma, backup e ricarica
![Wizard CLI con diff, conferma, backup e OpenCode ricaricato](cli-05-riepilogo-conferma-backup.png)
*Didascalia: Prima di salvare vedi le differenze. Dopo la conferma OpenCode si ricarica da solo; `mpo rollback` torna indietro.*

### CLI 6 — Doctor, test e OpenCode
![PowerShell con mpo doctor, mpo test --mock e avvio di opencode](cli-06-doctor-test-opencode.png)
*Didascalia: `mpo doctor` controlla configurazione e modelli, `mpo test --mock` simula un limite 429 e il passaggio al fallback.*

### CLI 7 — Scelta CLI o Web
![PowerShell con scelta CLI o Web e configurazione globale o di progetto](cli-07-config-scelta-cli-web.png)
*Didascalia: `mpo config` chiede l'interfaccia e dove vale la configurazione: Invio = CLI e globale.*

## Configurazione Web locale

### Web 1 — Scelta Web e URL locale
![Schermata Web locale con comando mpo config --web e URL 127.0.0.1:4317](web-01-scelta-web-url-locale.png)
*Didascalia: La Web non richiede installazioni specifiche: `mpo config --web` avvia un server solo locale e apre il browser su `http://127.0.0.1:4317`.*

### Web 2 — Provider configurati
![Interfaccia Web con aggiunta provider e card con modelli, accesso e crediti](web-02-provider-configurati.png)
*Didascalia: Per ogni provider vedi modelli, tipo di accesso e crediti, se il provider li comunica.*

### Web 3 — Dropdown provider → modelli dinamici
![Interfaccia Web con dropdown modelli, prezzo, qualità e pulsante Prova modello](web-03-dropdown-provider-modelli.png)
*Didascalia: Il dropdown mostra i modelli del provider con prezzo, costo stimato e qualità. Valori dimostrativi.*

### Web 4 — Catena di un gruppo
![Interfaccia Web con la catena del gruppo Sviluppo in tre righe e i task personalizzabili](web-04-cascata-task-fallback.png)
*Didascalia: Ordini la catena del gruppo con le frecce. In fondo c'è sempre il modello scelto in OpenCode.*

### Web 5 — Verifica e salvataggio
![Interfaccia Web con protezioni, ambito, salvataggio e conferma](web-05-budget-reviewer-salvataggio.png)
*Didascalia: Scegli se la configurazione è globale o di progetto; dopo il salvataggio è già attiva. Il budget vale solo nella simulazione.*

### Web 6 — Stato e fallback in OpenCode
![OpenCode con MPO attivo, crediti per account e cambi di modello](web-06-dashboard-stato-fallback.png)
*Didascalia: In OpenCode vedi gli agenti al lavoro, i crediti per account e quale modello è subentrato.*

### CLI 8 — Claude Agent integrato OpenCode
![Wizard CLI che distingue provider integrato claude-agent assente in OpenCode vecchio e opzioni aggiorna/manuale/salta](cli-08-claude-agent-integrato.png)
*Didascalia: Claude Agent non è un plugin Anthropic separato: è un provider integrato OpenCode. Se manca, il wizard propone aggiornamento OpenCode con consenso; poi prerequisito Claude Code, `claude auth login` e `opencode auth login claude-agent`.*

### Web 7 — Claude Agent integrato
![Interfaccia Web con provider integrato claude-agent assente e pulsanti aggiorna OpenCode con conferma, comando manuale e salta](web-07-claude-agent-integrato.png)
*Didascalia: In Web vedi stato provider integrato e pulsanti: aggiorna OpenCode con conferma, comando manuale o salta. Se il provider è presente ma manca Claude Code, il pulsante diventa installazione guidata del prerequisito.*

### Web 8 — Gruppi e modelli suggeriti
![Pagina Web con numero di modelli da suggerire, cursore Prezzo/Qualità, gruppo Sviluppo e la sua catena](web-08-gruppi-e-suggerimenti.png)
*Didascalia: una catena per gruppo.*

### Web 9 — Pannello dei modelli suggeriti
![Pannello con i modelli proposti per ogni gruppo, prezzo, costo stimato e qualità](web-09-modelli-suggeriti.png)
*Didascalia: prezzi per 1M token in ingresso e qualità da 0 a 100; i valori sono dimostrativi.*
