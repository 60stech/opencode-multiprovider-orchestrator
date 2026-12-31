# Usare MPO da VS Code (modalità API)

VS Code usa i modelli scelti da MPO, con i provider già collegati a OpenCode, le cascate e il fallback. I file li legge e li modifica l'editor, **sul PC dove lavori**. Serve una versione di MPO successiva alla 0.1.30.

## 1. Avvia l'API

Sul PC dove girano OpenCode e MPO:

```bash
mpo api                                # VS Code è sullo stesso PC
mpo api --host <IP-LAN-di-questo-PC>   # VS Code è su un altro PC della rete
```

- Al primo avvio compare la **chiave API**: copiala subito, non viene più mostrata. Se la perdi creane una nuova con `mpo api key`, riavvia l'API e aggiorna i client.
- Lascia aperto il terminale. Se OpenCode si chiude, l'API lo riavvia.
- Puoi avviarla da qualsiasi cartella che usi la configurazione MPO globale. In una cartella con una configurazione propria vale quella.
- Il traffico non è cifrato: usala solo in una rete fidata o in VPN.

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
| `mpo/agent` | OpenCode completo, sui file del PC dove gira MPO. Risponde solo a quel PC, su `127.0.0.1` |

## Costi, crediti e consumi

Scrivi nella chat solo il comando, senza altro testo e senza `/`:

| Comando | Mostra |
|---|---|
| `mpo costs` | costi per gruppo e per modello |
| `mpo usage` | crediti rimasti per account |
| `mpo stats` | token inviati, composizione, strumenti mai usati |
| `mpo help` | elenco dei comandi |

Risponde MPO, senza chiamare modelli. Con un numero cambi i giorni: `mpo costs 7`. Costi e crediti si vedono solo dal PC su cui gira MPO. I costi sono a prezzo di listino: con un abbonamento indicano il valore, non un addebito.

### Consumare meno token

- Togli gli strumenti che non usi, dall'icona degli strumenti nella chat. Dopo 20 richieste `mpo stats` elenca quelli mai usati.
- Apri una chat nuova quando cambi argomento; sullo stesso argomento continua, così sfrutti la cache.
- Tieni breve `AGENTS.md`: alcuni strumenti lo inviano con le richieste.

## Suggerimenti mentre scrivi

L'API non offre ancora l'autocompletamento. Quello di Copilot non si può indirizzare a MPO e richiede l'accesso a GitHub in VS Code.

## Se qualcosa non va

| Problema | Soluzione |
|---|---|
| `Chiave API MPO assente o errata` | inserisci di nuovo la chiave nel client |
| `Percorso non disponibile` | controlla l'indirizzo: in Cline `/v1`, in Copilot `/v1/chat/completions` |
| Nessuna risposta da un altro PC | avvia con `--host <IP>` e consenti la porta 4318 nel firewall, solo per la rete privata |
| L'agente non trova i file | apri in VS Code la cartella del progetto |
| Risposte lente | guarda quale modello ha risposto con `mpo costs` e cambia l'ordine con `mpo config` |
| `La porta 4318 è già in uso` | l'API è già attiva, oppure usa `--port` |
| Il modello non compare nella chat | salva il file e riavvia VS Code |

Le modifiche fatte con `mpo config` valgono subito: non serve riavviare l'API.
