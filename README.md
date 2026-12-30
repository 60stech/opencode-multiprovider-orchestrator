# MultiProvider Orchestrator by 60s Tech

![MultiProvider Orchestrator — plugin per OpenCode](docs/images/social-commenta-mpo.png)

**Plugin/runtime per OpenCode** che coordina agenti di provider diversi: configuri uno o più provider, i modelli vengono letti dinamicamente dall'account/provider, per ogni task definisci una cascata ordinata e, se un provider raggiunge un limite, il lavoro passa al fallback successivo.

> Versione **0.1.30 beta**. Fallback e lettura dei modelli provati in OpenCode 2.7 con account reali (Copilot, OpenRouter, OpenCode). Leggi “Limiti onesti” prima di usarlo su progetti importanti.

## ⚡ Installa il plugin da OpenCode

Prerequisiti: **OpenCode V2**, Node.js 20+, almeno un provider/piano/API key/modello locale.

```powershell
opencode plugin add @60stech/opencode-multiprovider-orchestrator
opencode reload
opencode plugin list
```
Aggiornare all’ultima versione:

```powershell
opencode plugin update @60stech/opencode-multiprovider-orchestrator
opencode reload
opencode plugin list
```


Poi configura provider e cascate. `mpo config` chiede se vuoi wizard **CLI** o interfaccia **Web** locale:

```powershell
npx @60stech/opencode-multiprovider-orchestrator config
```

Se hai installato la CLI globale da npm (`npm install -g @60stech/opencode-multiprovider-orchestrator`) o dal repository clonato (`npm install -g .`), lo stesso comando breve è:

```powershell
mpo config
```

> Pacchetto npm scoped: **`@60stech/opencode-multiprovider-orchestrator`** (organizzazione npm `60stech`). Dopo `plugin add`, esegui prima `opencode reload`: senza reload, `plugin list` può non mostrare ancora il plugin appena installato.
>
> Windows PowerShell: se `opencode` viene bloccato perché `opencode.ps1` non può essere caricato, abilita una volta gli script locali per il tuo utente con `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`, riapri PowerShell, oppure usa `opencode.cmd`.

Alternativa GitHub (sempre disponibile dal repository):

```powershell
opencode plugin add github:60stech/opencode-multiprovider-orchestrator
npx --yes github:60stech/opencode-multiprovider-orchestrator config
```

Oppure clone locale:

```powershell
git clone https://github.com/60stech/opencode-multiprovider-orchestrator.git
cd opencode-multiprovider-orchestrator
.\mpo.ps1 setup        # Windows PowerShell
```

```bash
git clone https://github.com/60stech/opencode-multiprovider-orchestrator.git
cd opencode-multiprovider-orchestrator
./mpo.sh setup         # macOS / Linux
```

Configurazione manuale in `opencode.jsonc` globale o di progetto:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["@60stech/opencode-multiprovider-orchestrator"]
}
```

Rimozione:

```powershell
opencode plugin remove @60stech/opencode-multiprovider-orchestrator
opencode reload
opencode plugin list
```

📘 **Guida beginner scaricabile (PDF):** [docs/guida-multiprovider-orchestrator.pdf](docs/guida-multiprovider-orchestrator.pdf)  
English README: [README.en.md](README.en.md)

## Prima di installare: verifica di affidabilità

1. Leggi i file sciolti nel repository, in particolare `bin/mpo.mjs`, `src/`, `public/` e `agent-pack/`: il codice è visibile, non solo uno ZIP.
2. Controlla strumenti e permessi richiesti: Node.js, OpenCode, eventuale Ollama locale; il server Web ascolta solo su `127.0.0.1`.
3. Cerca script/download esterni: installazioni/aggiornamenti proposti dal wizard vengono mostrati prima e richiedono consenso esplicito; niente installazione silenziosa.
4. Prova prima in un progetto separato/di test, con `--dry-run` o `--mock`, e verifica il diff prima di confermare.
5. Controlla che la configurazione esportata non contenga credenziali: deve contenere solo provider, modelli, endpoint e nomi di variabili ambiente.

Il wizard fa tutto lui, domande minime:
1. rileva OpenCode, Ollama locale e variabili ambiente presenti (**solo nome, mai valore**);
2. chiede **quali provider hai** (Muse, Muse API, Ollama piano mensile Pro/Max/Team, ChatGPT, Claude Code, OpenCode Go, API key, locale…); se scegli Ollama chiede piano e metodo: **consigliato `ollama signin` locale + modelli `:cloud`** oppure diretto API key;
3. **discovery dinamica modelli** per provider (dropdown/selezione dai modelli reali account, mai lista hardcodata; mock solo se richiesto con `--mock`);
4. preset **Bilanciato / Risparmio / Qualità / Locale** + budget per task;
5. cascate per task precompilate, anteprima + diff, conferma;
6. scrive config + agent-pack con **backup automatico** (rollback: `mpo rollback`), niente edit manuale JSON.

**Attivare MPO:** ogni sessione parte con MPO spento. `/mpo on` lo attiva: da quel momento ogni messaggio passa dall'orchestrazione configurata. `/mpo off` lo spegne e ripristina agente e modello di prima; `/mpo usage` mostra i token usati da ogni task con la percentuale sul totale, `/mpo usage all` fa lo stesso su tutto lo storico; `/mpo costs` confronta la spesa di ogni task con i prezzi dei modelli configurati; `/mpo` mostra lo stato. Sotto il prompt vedi gli agenti in esecuzione con modello e durata; nella barra laterale la cronologia della sessione, con il totale per modello.

**Globale o per progetto:** la configurazione globale sta nella cartella utente e vale per tutti i progetti. Per personalizzarne uno, avvia `mpo config --project` dalla sua cartella (o scegli "Solo questo progetto" nella Web): quella del progetto sostituisce per intero la globale. Senza configurazione propria il progetto eredita la globale. Dopo ogni modifica: `opencode reload`.

Alla fine, nel progetto da PowerShell: `opencode`. Controlli: `mpo doctor` · `mpo test`.

Per modificare la configurazione: `mpo config` chiede l’interfaccia — **1 CLI** wizard con domande/proposte (Invio = scelta consigliata) oppure **2 Web** locale nel browser. Puoi saltare la domanda con `mpo config --cli` o `mpo config --web`. La Web non richiede installazioni specifiche: avvia un server solo su `127.0.0.1`, prova ad aprire il browser già presente e mostra comunque l’URL (default `http://127.0.0.1:4317`; opzioni `--port` e `--no-open`).
Dopo il salvataggio OpenCode viene ricaricato da solo, senza interrompere le sessioni al lavoro (`--no-reload` per evitarlo dalla CLI).
Varianti: `mpo setup --dry-run` (anteprima senza scrivere) · `mpo setup --mock --yes` (demo senza account) · `mpo setup --providers github-copilot,ollama-cloud,ollama --preset bilanciato --budget 2`.

Prima dei provider OAuth: apri OpenCode una volta e fai `/connect` (Copilot/ChatGPT/Claude Agent). **Ollama Pro/Max/Team è un piano mensile con crediti inclusi**: percorso principale `ollama signin` una volta, server Ollama locale e modelli `:cloud`, **nessuna API key creata/inviata**. Solo se scegli accesso diretto senza installazione locale, imposta `OLLAMA_API_KEY` in env: stessa account/piano/crediti, non un piano pay-as-you-go separato; wizard non la chiede e non la salva.


Orchestratore multi-provider per OpenCode: configuri **1+ provider**, i modelli si scoprono **dinamicamente** dal provider/account (dropdown), per ogni task definisci una **cascata ordinata provider/modello** con fallback su limiti (429/402/quota/crediti/timeout/overload/concorrenza), cooldown, budget e reviewer diverso dal coder.

**Nessuna credenziale salvata**: config contiene solo provider, modelli, endpoint e *nome* variabile ambiente. Login OAuth/API key restano in OpenCode auth / env / secure storage. Niente aggiramento termini, account multipli o token riusati. Claude Agent è un **provider integrato in OpenCode**, non un plugin Anthropic separato: wizard verifica versione OpenCode e presenza provider `claude-agent`; se manca offre aggiornamento OpenCode con consenso esplicito, se presente ma manca prerequisito Claude Code/login offre installazione guidata prerequisito, poi `claude auth login` utente e collegamento `opencode auth login claude-agent` o `/connect` → Claude Agent.

## Alternative (dopo il comando unico)
```bash
npm test          # test core + orchestratore + UI + setup/config wizard + Claude Agent integrato
mpo config        # chiede CLI o Web; Invio = CLI
mpo config --cli  # wizard CLI diretto
mpo config --web  # Web locale, apre browser se possibile e mostra URL
npm start         # alternativa sviluppo: UI locale http://127.0.0.1:4317
node scripts/orchestrate.mjs "Implementa una feature"   # demo orchestratore mock con fallback 429
```
Comandi: `mpo setup|doctor|config|test|rollback`. `mpo config` senza flag chiede CLI/Web; UI browser opzionale, non obbligatoria.

## Provider definibili
Muse OAuth · Muse API (Meta Model API, MODEL_API_KEY) · ChatGPT Plus/Pro OAuth · Claude Agent provider integrato OpenCode (prerequisito Claude Code + login) · **Ollama piano mensile Pro/Max/Team** (`ollama-cloud`: consigliato signin locale `:cloud`, API key solo diretto opzionale) · OpenCode Go · API key pay-as-you-go (OpenRouter/Anthropic/OpenAI/Gemini/custom OpenAI-compatible) · Ollama locale/LM Studio/vLLM senza chiave · Mock demo.

API key: se provider già connesso in OpenCode (`opencode auth list`), config lo mostra e non chiede chiave. Altrimenti CLI chiede chiave mascherata / Web campo password; salvataggio in variabile ambiente utente Windows, su Linux/macOS `~/.config/opencode-multiprovider-orchestrator/credentials.env` 0600 caricata da profilo shell. Mai in config/log.

**Gruppi e modelli suggeriti.** Si configurano 4 gruppi, ognuno con un agente e una catena di modelli: Coordinamento (`orchestrator`), Analisi (`researcher`: ricerca e piani), Sviluppo (`coder`: codice, errori, test, documentazione), Revisione (`reviewer`). "Personalizza un task" dà a un singolo task agente e catena propri. "Suggerisci per tutti" propone il numero di modelli indicato, almeno uno per provider, tra quelli riconosciuti da OpenCode; il cursore decide quanto contano prezzo e qualità. Qualità: indici Artificial Analysis pubblicati da OpenRouter, riletti ogni 24 ore; `~` indica una stima dai voti di Design Arena, `n/d` nessun punteggio. Con OpenCode aperto MPO ripete il controllo ogni 24 ore e mostra un avviso se trova un modello più conveniente: non cambia mai la configurazione da solo.

Prezzi modelli: dopo discovery CLI/Web mostrano prezzo input/output per 1M token, costo task stimato e modello consigliato per task con `(*)`; fonte Models.dev (cache 24h) più prezzi noti provider, `n/d` se non verificabile. Github Copilot Free `auto` non espone prezzo modello e consuma crediti piano; locale costo marginale 0.

Discovery modelli: `opencode models <provider>` (account reale), endpoint OpenAI-compatible `/models`, Ollama locale `/api/tags` (per piano mensile signin filtra modelli `:cloud`), diretto Ollama `https://ollama.com/api/tags`, mock dichiarato. Cache con timestamp; se discovery fallisce, errore chiaro, **nessuna sostituzione mock silenziosa**.

## Architettura
- `src/core.mjs` — registry provider, validazione config (rifiuta campi credenziale), classificazione errori, cooldown, budget, fallback engine, generazione agent pack.
- `src/discovery.mjs` — adapter discovery dinamica + cache.
- `src/orchestrator.mjs` — **runtime deterministico**: riceve richieste CLI, classifica, piano di delega (parallelismo solo indipendente, un writer per gruppo), invia compiti agli agenti secondo cascata, raccoglie risultati strutturati, gate test/repair, conflitti file, sintesi/merge, report. L'agente LLM orchestratore propone; il runtime decide routing/sicurezza. Dettagli: `docs/orchestrator-runtime.md`.
- `src/server.mjs` — server locale 127.0.0.1, API discovery/validate/simulate/agent-pack.
- `public/index.html` + `public/ui-logic.mjs` — UI configurazione phone/desktop: aggiungi provider → test/discovery → dropdown provider→modelli dinamico → cascata task aggiungi/rimuovi/riordina → export/import JSON senza credenziali.
- `agent-pack/` — agenti OpenCode generati (orchestrator/planner/coder/debugger/reviewer/researcher/tester/docs, permessi prudenti).
- `docs/opencode-verification.md` — cosa è reale/documentato vs mock, fonti ufficiali.

## Limiti onesti
- Fallback provato dentro OpenCode 2.7 con un errore 429 reale; gli altri errori sono stati simulati. Il budget in dollari vale solo nella simulazione: in OpenCode non blocca la spesa.
- Lettura dei modelli provata con Copilot, OpenRouter e OpenCode; gli altri provider sono da verificare.
- Costi/crediti sono stime configurate finché non collegati a usage reale provider. Status bar/dashboard deve mostrare per Ollama **crediti inclusi piano mensile** e reset quando disponibili, altrimenti `n/d`, mai presentarli come saldo API pay-as-you-go.
- Adapter `opencode run` costruisce argv; esecuzione reale opt-in dopo verifica `opencode run --help`.

## Checklist test reale Christian
1. Installa OpenCode, `/connect` Copilot Pro → `opencode models github-copilot` elenca modelli account.
2. `mpo config --web`, disattiva Mock, aggiungi Copilot Pro → Test/discovery → dropdown modelli reali.
3. Ollama piano mensile: `ollama signin`, avvia server locale, `ollama pull <modello>:cloud`, aggiungi Ollama Pro/Max/Team con metodo consigliato → discovery locale `:cloud`, nessuna API key. Alternativa diretta: `OLLAMA_API_KEY` solo in env del server → `https://ollama.com/api/tags`, stessi crediti piano.
4. Ollama locale avviato → discovery `/api/tags`; LM Studio/vLLM se usati.
5. Definisci cascata implementation Copilot→Ollama Pro→locale, review provider diverso; Export JSON e verifica assenza chiavi.
6. `npm run generate-agents` con la tua config, copia `agent-pack/.opencode` in un repo di prova (backup prima), prova un task piccolo.
7. Simula limite: modello inesistente o quota bassa → verifica fallback/report; poi prova hook retry/plugin in-session sulla tua versione OpenCode.

Nessun acquisto viene fatto dal plugin. La configurazione reale viene scritta solo dopo anteprima/diff e conferma, con backup automatico.


## Claude Agent integrato OpenCode
Non è un plugin Anthropic da scaricare. Se scegli Claude Agent, wizard CLI/Web verifica `opencode --version` e provider `claude-agent` (`opencode models claude-agent`). Provider assente/OpenCode vecchio → opzioni **Aggiorna OpenCode ora / Comando manuale / Salta**, comando mostrato prima (`opencode upgrade`, o `opencode upgrade --major` da 1.x), esecuzione solo con consenso esplicito. Provider presente ma Claude Code assente → opzioni **Installa prerequisito ora / Manuale / Salta**, comando ufficiale OS mostrato prima, verifica `claude --version`, poi login utente `claude auth login` nel browser e collegamento `opencode auth login claude-agent` o `/connect` → Claude Agent, quindi discovery modelli. Mai password/token chiesti o salvati; rimozione prerequisito solo istruzioni ufficiali Anthropic.

## Pubblicazione npm (maintainer)

Pacchetto scoped `@60stech/opencode-multiprovider-orchestrator`. La prima versione va pubblicata manualmente da Christian con 2FA; poi GitHub Actions pubblica con trusted publishing OIDC, senza `NPM_TOKEN`, tramite `.github/workflows/publish-npm.yml` su release/tag `v*` con environment `npm`. Dettagli: [docs/publishing-npm.md](docs/publishing-npm.md).
