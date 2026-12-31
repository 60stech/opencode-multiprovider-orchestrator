# Usare MPO da VS Code (modalità API)

VS Code usa i modelli scelti da MPO, con i provider già collegati a OpenCode, le cascate e il fallback. I file li legge e li modifica l'editor, **sul PC dove lavori**. Serve MPO 0.1.31 o successivo.

## 1. Avvia l'API

Sul PC dove girano OpenCode e MPO:

```bash
mpo api                                # VS Code è sullo stesso PC
mpo api --host <IP-Tailscale>          # VS Code è su un altro PC, con Tailscale
mpo api --host <IP-LAN-di-questo-PC>   # VS Code è su un altro PC della rete, senza Tailscale
```

- Al primo avvio compare la **chiave API**: copiala subito, non viene più mostrata. Se la perdi creane una nuova con `mpo api key`, riavvia l'API e aggiorna i client.
- Lascia aperto il terminale. Se OpenCode si chiude, l'API lo riavvia.
- Puoi avviarla da qualsiasi cartella che usi la configurazione MPO globale. In una cartella con una configurazione propria vale quella.
- Il traffico non è cifrato: usala solo in una rete fidata o in VPN.

### Da un altro PC: con o senza Tailscale

| | Con Tailscale (consigliato) | Senza Tailscale |
|---|---|---|
| Trova l'indirizzo sul PC di MPO | `tailscale ip -4` (inizia con `100.`) | `ipconfig` in Windows, `hostname -I` in Linux |
| Avvio | `mpo api --host <IP-Tailscale>` | `mpo api --host <IP-LAN>` |
| Da dove funziona | ovunque, se entrambi i PC sono nella stessa rete Tailscale | solo dalla stessa rete |
| Traffico | cifrato da Tailscale | **non cifrato**: solo in una rete fidata |

Per averli entrambi: `mpo api --host 0.0.0.0 --allow-all-interfaces`. Ascolta su tutte le reti del PC, quindi non usarlo su reti pubbliche o su un server esposto a Internet.

Verifica dall'altro PC (in Linux e macOS `curl` al posto di `curl.exe`):

```powershell
curl.exe http://<IP>:4318/health
```

Se non risponde, controlla che Tailscale sia connesso su entrambi i PC e che il firewall consenta la porta 4318.

Nei passi seguenti `<IP>` è `127.0.0.1` sullo stesso PC, oppure l'indirizzo passato a `--host`.

## 2a. Copilot in VS Code

Provato con VS Code 1.151. Se non trovi **Custom Endpoint**, aggiorna VS Code.

1. `Ctrl+Shift+P` → **Chat: Manage Language Models**.
2. **Add Models** → **Custom Endpoint**, poi inserisci un nome, la chiave MPO e il tipo **Chat Completions**.
3. Nel file che si apre compila il modello:

```json
"models": [
  {
    "id": "mpo/auto",
    "name": "MPO Auto",
    "url": "http://<IP>:4318/v1/chat/completions",
    "toolCalling": true,
    "vision": false,
    "maxInputTokens": 128000,
    "maxOutputTokens": 16000
  }
]
```

4. Salva, apri la cartella del progetto, apri la chat e scegli **MPO Auto**.

Un solo indirizzo serve sia per la chat sia per la modalità Agent, che richiede `"toolCalling": true`. Su un altro PC ripeti la procedura e inserisci lì la chiave: la riga `apiKey` del file è un riferimento valido solo sul PC dove è stata creata.

## 2b. Cline

| Campo | Valore |
|---|---|
| API Provider | OpenAI Compatible |
| Base URL | `http://<IP>:4318/v1` |
| API Key | la chiave MPO |
| Model ID | `mpo/auto` |

In Cline l'indirizzo finisce con `/v1`; in Copilot è completo, con `/chat/completions`.

## 3. Prova

| Scrivi | Nel terminale dell'API |
|---|---|
| Spiegami a cosa serve questa cartella | `mpo/auto → mpo/research` |
| Crea un file ciao.txt con scritto ciao | `mpo/auto → mpo/coding` |
| Controlla il file ciao.txt | `mpo/auto → mpo/review` |

Per ogni messaggio è normale vedere più righe: l'editor fa una richiesta ogni volta che usa uno strumento.

## Quale modello scegliere

| Modello | Quando |
|---|---|
| `mpo/auto` | quasi sempre: MPO sceglie il gruppo a ogni richiesta |
| `mpo/coding`, `mpo/research`, `mpo/review` | per usare sempre lo stesso gruppo |
| `mpo/autocomplete` | solo per i suggerimenti mentre scrivi, non per la chat |
| `mpo/agent` | OpenCode completo, sui file del PC dove gira MPO. Risponde solo a quel PC, su `127.0.0.1` |

## Costi, crediti e consumi

Scrivi nella chat solo il comando, senza altro testo e senza `/`:

| Comando | Mostra |
|---|---|
| `mpo costs` | costi per gruppo e per modello |
| `mpo usage` | per ogni account usati / totale e percentuale; per ogni gruppo i token sul totale |
| `mpo models` | fallback suggeriti per gruppo, con punteggi e pesi |
| `mpo tips` | sprechi di token e strumenti in quella chat, e come ridurli |
| `mpo stats` | token inviati, composizione, strumenti mai usati |
| `mpo version` | versione di MPO, aggiornamenti e differenze con il plugin in OpenCode |
| `mpo help` | elenco dei comandi |

Risponde MPO, senza chiamare modelli. Con un numero cambi i giorni: `mpo costs 7`. Funziona da ogni PC collegato: chi ha la chiave API vede anche costi e crediti di tutti i lavori fatti con MPO. I costi sono a prezzo di listino: con un abbonamento indicano il valore, non un addebito.

### Limiti e token usati: `mpo usage`

È uguale a `/mpo usage` in OpenCode. Esempio, ridotto:

| Account | Limite | Usati / totale | % | Si azzera |
|---|---:|---:|---:|---:|
| GitHub Copilot | Chat | 18 / 200 crediti | 9,0% | tra 12h |
| OpenRouter | Modelli gratuiti, oggi | 4 / 1000 richieste | 0,4% | tra 12h |

| Gruppo | Usati / totale | % | Costo |
|---|---:|---:|---:|
| Coordinamento | 1,35M / 2,83M | 47,7% | 0,0114 $ |
| Analisi | 1,27M / 2,83M | 44,9% | 0,0770 $ |
| Sviluppo | 198,4K / 2,83M | 7,0% | 0,0047 $ |

La prima tabella dice quanto manca al limite del provider. La seconda dice chi consuma: conviene ottimizzare il gruppo con la percentuale più alta. `n/d` indica che il provider non comunica un limite. Per Claude Agent i valori li dà Claude Code, senza chiamare modelli.

### Quali fallback conviene usare: `mpo models`

Per ogni gruppo mostra la catena consigliata e la confronta con quella attuale. In OpenCode lo stesso comando è `/mpo models`. Esempio, ridotto:

**Analisi** · qualità 34% · prezzo 36% · affidabilità 20% · velocità 10%

| | Modello | Punteggio | Qualità | Prezzo per lavoro | Errori | Tempo | Ora |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | opencode/muse-ember-1.1-free | 79 | 57 | gratis | 2 su 23 | 1,6 s | 2° |
| 2 | github-copilot/auto | 63 | ~37 | n/d | 0 su 41 | 2,3 s | 1° |
| – | openrouter/z-ai/glm-5.3:free (non suggerito) | 56 | ~47 | gratis | 7 su 9 | 10,2 s | 3° |

Come leggerlo:

- **Pesi:** affidabilità e velocità vengono dai tuoi ultimi 30 giorni. Qualità pubblica e prezzo si dividono il resto, secondo il cursore della pagina Web.
- **Ora:** la posizione attuale nella tua catena. Qui `glm-5.3:free` è terzo ma fallisce 7 volte su 9: conviene toglierlo.
- **`~`:** qualità stimata. Per Copilot `auto` è la media dei modelli scelti da GitHub; il prezzo non esiste e non conta.
- **L'ordine non segue solo il punteggio:** viene prima il migliore di ogni provider, così se uno si ferma si passa subito a un altro.
- **Limiti:** con meno di 20 risposte i dati d'uso contano poco, e non dicono se le risposte erano giuste.

Il comando non cambia nulla: per applicare un consiglio usa `mpo config --web`.

### Consumare meno token

Scrivi `mpo tips` nella chat che vuoi controllare: MPO misura ciò che l'editor invia davvero e indica cosa ridurre, senza chiamare modelli. In OpenCode `/mpo tips` controlla invece la sessione aperta. Esempio, con un `AGENTS.md` da 137 KB:

> **Questa chat invia circa 50k token a ogni richiesta:** istruzioni 36k, strumenti 13k (41), conversazione 15, risultati degli strumenti 0.
>
> 1. **Istruzioni lunghe: 36k token a ogni richiesta.** Le parti più pesanti: file: AGENTS.md (34k), elenco delle skill (2,3k). […]
> 2. **41 strumenti attivi: 13k token a ogni richiesta.** […]

| Consiglio | Cosa fare |
|---|---|
| Istruzioni lunghe | accorcia il file indicato e sposta i dettagli in documenti da leggere solo quando servono |
| Strumenti mai usati, o molti strumenti attivi | disattivali dall'icona degli strumenti nella chat |
| Letture ripetute | indica tu il file e la parte che interessa |
| Risultati molto lunghi | chiedi una cartella precisa ed escludi log e file generati |
| Chat lunga | aprine una nuova quando cambi argomento |
| Poca cache | resta nella stessa chat per lo stesso lavoro |

Dopo una modifica scrivi `mpo tips` in una chat nuova e confronta il totale. I token sono stimati: circa 4 caratteri l'uno. Quando una richiesta supera i 50 mila token, il terminale dell'API suggerisce il comando.

Regole generali:

- Togli gli strumenti che non usi, dall'icona degli strumenti nella chat. Dopo 20 richieste `mpo stats` elenca quelli mai usati.
- Apri una chat nuova quando cambi argomento; sullo stesso argomento continua, così sfrutti la cache.
- Tieni breve `AGENTS.md`: alcuni strumenti lo inviano con le richieste.

## Suggerimenti mentre scrivi

Copilot non permette di indirizzare i suoi suggerimenti a MPO. Serve l'estensione **Continue**, che può convivere con Copilot: Continue per i suggerimenti, Copilot per la chat. Funziona anche con altri programmi che usano `/v1/fim/completions` (formato Mistral) o `/v1/completions` (formato OpenAI, con `prompt` e `suffix`). Richiede MPO 0.1.32 o successiva.

1. In `mpo config --web` scegli il gruppo **Autocompletamento**, premi **Solo per questo gruppo** → **Usa questi modelli** e salva. È facoltativo e all'inizio è spento. Se `mpo api` era già in esecuzione prima di aggiornare MPO, riavvialo.
2. In VS Code premi `Ctrl+Shift+X`, cerca l'ID esatto **`Continue.continue`** e installa l'estensione: ce ne sono altre dal nome simile. Da terminale: `code --install-extension Continue.continue`. Poi apri una volta il suo pannello: crea la cartella di configurazione.
3. Apri il file con `Ctrl+Shift+P` → **File: Open File...**. Le impostazioni di Continue mostrano solo una UI, ma la configurazione è in questo file; se manca, crealo:
   - Windows: `C:\Users\<utente>\.continue\config.yaml`
   - macOS e Linux: `~/.continue/config.yaml`
4. Inserisci il modello. Se il file contiene già altri modelli, aggiungi solo la voce sotto `models:`.

```yaml
name: MPO
version: 0.0.1
schema: v1
models:
  - name: MPO Autocomplete
    provider: mistral            # è il formato della richiesta: il modello lo sceglie MPO
    model: mpo/autocomplete
    apiBase: http://<IP>:4318/v1
    apiKey: LA_CHIAVE_MPO
    roles: [autocomplete]
    autocompleteOptions:
      debounceDelay: 350         # attesa dopo l'ultimo tasto, in millisecondi
      modelTimeout: 1000
```

`provider: mistral` indica solo il formato della richiesta: non serve un account Mistral, e `apiKey` è la chiave MPO.

5. Salva ed esegui `Ctrl+Shift+P` → **Developer: Reload Window**.
6. Disattiva i suggerimenti di Copilot, se sono attivi: altrimenti le due estensioni si sovrappongono.

**Cosa mostra la UI di Continue.** Non i valori del file, ma solo il modello assegnato a ogni ruolo. In **Models**, alla voce **Autocomplete**, deve comparire **MPO Autocomplete**. Chat, Edit e Apply restano vuoti: è normale. Se manca anche Autocomplete, scegli la configurazione locale nel menu delle configurazioni: quelle create dalla UI, come `new-config.yaml`, sono file diversi.

**Prova.** Apri un file di codice salvato, scrivi `function somma(a, b) {`, vai a capo e aspetta circa un secondo. Il suggerimento appare in grigio: **Tab** lo accetta, **Esc** lo ignora. Per chiederlo subito: `Ctrl+Shift+P` → **Continue: Force Autocomplete**. Nel terminale di `mpo api` compare una riga per ogni richiesta:

```text
11:56:27 mpo/autocomplete 617ms 713 token
```

**Velocità.** In una prova reale con Continue 2.0.0 le risposte hanno impiegato da 0,6 a 0,95 secondi, più l'attesa di `debounceDelay`. Con 200 invece di 350 i suggerimenti partono prima, ma le richieste, e quindi i costi, aumentano.

**Modelli.** Mentre scrivi conta la velocità. Misurati attraverso MPO su dieci completamenti brevi:

| Modello (OpenRouter) | Corretti | Tempo tipico |
|---|---|---|
| `anthropic/claude-haiku-5.5` | 10/10 | 0,65 s |
| `mistralai/mistral-5-flash` | 10/10 | 1,1 s |
| `openai/gpt-6-luna` | 8/10 | 0,6 s |

I modelli gratuiti e Copilot `auto` sono di solito troppo lenti.

**Costi.** Ogni pausa mentre scrivi è una richiesta. Con `claude-haiku-5.5` calcola 10-20 centesimi di dollaro ogni 1.000 richieste: nella prova reale, di sole 5 richieste, circa 10. `mpo costs` li mostra a parte, senza quelli annullati mentre scrivevi, che il provider può comunque addebitare.

**Se non compare nulla** guarda il terminale dell'API:

| Nel terminale | Cosa fare |
|---|---|
| nessuna riga | Continue non invia richieste: esegui **Toggle Autocomplete Enabled** da `Ctrl+Shift+P` e controlla il modello nella UI |
| `in pausa 30 secondi` | i modelli hanno dato errore: leggi il motivo nella riga, spesso è il credito esaurito |
| `modello troppo lento` | nessuna risposta entro 5 secondi: metti per primo un modello più veloce |
| `nessun suggerimento` | il modello ha risposto, ma senza testo da aggiungere |

Se Continue segnala una chiave errata, inserisci di nuovo la chiave MPO in `apiKey`. Un errore non interrompe la scrittura: MPO non suggerisce nulla e riprova dopo 30 secondi. Oltre 5 secondi rinuncia alla richiesta.

## Se qualcosa non va

| Problema | Soluzione |
|---|---|
| `Chiave API MPO assente o errata` | inserisci di nuovo la chiave nel client |
| `Percorso non disponibile` | controlla l'indirizzo: in Cline `/v1`, in Copilot `/v1/chat/completions` |
| Nessuna risposta da un altro PC | avvia con `--host <IP>` (Tailscale o LAN), controlla che Tailscale sia connesso su entrambi e consenti la porta 4318 nel firewall, solo per la rete privata |
| L'agente non trova i file | apri in VS Code la cartella del progetto |
| Risposte lente | guarda quale modello ha risposto con `mpo costs` e cambia l'ordine con `mpo config` |
| `La porta 4318 è già in uso` | l'API è già attiva, oppure usa `--port` |
| Il modello non compare nella chat | salva il file e riavvia VS Code |

Le modifiche fatte con `mpo config` valgono subito: non serve riavviare l'API.
