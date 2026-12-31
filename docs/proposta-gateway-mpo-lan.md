# Specifica dettagliata — Gateway MPO LAN OpenAI-compatible

Data: 30/12/2026  
Stato: prima versione realizzata con impostazione diversa, vedi riquadro  
Prodotto: MultiProvider Orchestrator by 60s Tech

> ## Decisione del 31/12/2026: l'API passa da OpenCode
>
> La prima versione è realizzata (`mpo api`, vedi README) con un'impostazione diversa da quella descritta sotto. Il gateway **non chiama i provider direttamente**: usa OpenCode in esecuzione, con i suoi account e le cascate MPO. Dove questo riquadro e il resto del documento non coincidono, vale questo riquadro.
>
> | Argomento | Prima versione |
> |---|---|
> | Modelli | `mpo/agent` (OpenCode completo, solo per programmi dello stesso PC: dalla rete è bloccato), `mpo/auto` (sceglie il gruppo a ogni richiesta), `mpo/coding`, `mpo/research`, `mpo/review` (solo il modello: strumenti e file sono del client) |
> | Provider | tutti quelli collegati a OpenCode; nessuna chiave da configurare a parte |
> | Fallback e pause | quelli già attivi in OpenCode, uguali per API e uso normale |
> | OpenCode chiuso | `mpo api` lo avvia e, se si chiude, lo riavvia |
> | Sessioni | una per ogni chat del client con `mpo/agent`; una per richiesta con gli altri modelli |
> | Chiave | unica, in `~/.mpo/api.json` solo come impronta SHA-256, non nella configurazione |
> | Statistiche | `mpo api stats`; dalla chat `mpo costs`, `mpo usage`, `mpo stats`. Solo conteggi e nomi degli strumenti |
> | Azioni con conferma | rifiutate; `--auto-approve` le consente |
> | Autocompletamento | `mpo/autocomplete` su `/v1/fim/completions` e `/v1/completions`, con un gruppo di modelli facoltativo |
> | Non ancora presenti | immagini, `response_format`, `tool_choice` obbligatorio, budget in dollari, limiti al minuto, pannello Web, HTTPS |
>
> Uso previsto: personale, sui propri dispositivi. Gli abbonamenti (per esempio Copilot o Claude) hanno condizioni proprie: non condividere l'API con altre persone.

## 1. Obiettivo

Aggiungere a MPO un gateway HTTP locale/LAN che esponga un endpoint OpenAI-compatible unico, configurabile sempre tramite URL API e token MPO.

Usi obiettivo, entrambi supportati:

1. **Dentro VS Code come API OpenAI-compatible**: Continue, Cline o Custom Endpoint VS Code puntano a `http://<host>:4318/v1`, usano token MPO e modelli virtuali `mpo/coding` per agenti/chat e `mpo/autocomplete` per completamento inline dove l'estensione lo supporta.
2. **Da OpenCode configurando URL API**: OpenCode registra MPO Gateway come provider custom OpenAI-compatible con `settings.baseURL = http://<host>:4318/v1`; agenti OpenCode selezionano modelli `mpo-gateway/coding`, `mpo-gateway/review` o `mpo-gateway/fast` e il gateway applica routing/fallback centralizzati. Utile soprattutto da un secondo PC/dispositivo LAN o per usare stessa cascata MPO senza duplicare chiavi provider su ogni client.

AskMyDocs e altre applicazioni OpenAI-compatible possono usare lo stesso endpoint.

Il gateway deve:

- ricevere richieste con un solo base URL e una sola **chiave API di sicurezza MPO** configurata dall'utente;
- scegliere provider/modello secondo profili e cascate MPO;
- applicare account prioritari, fallback, cooldown, budget e tracciamento costi;
- supportare chat/agenti con streaming e tool calling;
- supportare autocomplete FIM a bassa latenza con route separata;
- restare privato: default localhost, LAN solo su abilitazione esplicita;
- non riesportare abbonamenti personali come API generale.

## 2. Non obiettivi

- Non esporre il gateway su Internet.
- Non fare port forwarding sul router.
- Non usare token OAuth di Claude Pro/Max, Github Copilot o ChatGPT come backend API.
- Non aggirare limiti free tier con multi-account.
- Non sostituire OpenCode: OpenCode resta agente e può anche essere client del gateway tramite provider custom; gateway fornisce routing modelli a VS Code, OpenCode e altre app.
- Non implementare nella prima versione billing multiutente, organizzazioni o chiavi per cliente.
- Non salvare prompt, codice o risposte nei log.

## 3. Architettura

```text
VS Code / Continue / Cline / OpenCode / AskMyDocs
                |
                | HTTP LAN o Tailscale, Bearer token MPO
                v
        MPO Gateway (processo separato)
  auth | validazione | routing | fallback | costi
                |
      +---------+----------+-----------+
      |         |          |           |
    Groq     Gemini    OpenRouter   Ollama
   Mistral  Cerebras   Anthropic API locale
```

### Processo separato

Il gateway è un processo Node separato dalla sessione OpenCode e dalla Web config:

- continua a funzionare se OpenCode viene chiuso;
- può essere avviato manualmente, da script o come servizio utente;
- riusa moduli MPO esistenti per provider, discovery, pricing, credenziali e classificazione errori;
- non richiede dipendenze runtime aggiuntive nella MVP: Node `http`, `fetch`, stream Web/Node.

Moduli proposti:

- `src/gateway.mjs`: server HTTP, routing endpoint, auth, limiti.
- `src/gateway-router.mjs`: profili, selezione cascata, cooldown, budget.
- `src/gateway-adapters.mjs`: adapter OpenAI-compatible, Anthropic Messages, Ollama/FIM.
- `src/gateway-state.mjs`: stato cooldown/uso/costi senza prompt.
- `test/gateway.test.mjs`: test mock end-to-end.

La Web config resta su porta separata localhost. Il gateway non espone endpoint admin/config.

## 4. Avvio e CLI

Comandi proposti:

```powershell
mpo gateway
mpo gateway --host 127.0.0.1 --port 4318
mpo gateway --host 192.168.1.50 --port 4318
mpo gateway --config .\multiprovider-orchestrator.json
mpo gateway token rotate
mpo gateway doctor
```

Regole:

- default host `127.0.0.1`, porta `4318`;
- host LAN diverso da loopback richiede `gateway.enabled: true` e token configurato;
- bind `0.0.0.0` consentito solo con flag esplicito `--allow-all-interfaces` e warning;
- se porta occupata, errore chiaro senza scegliere porta casuale in silenzio;
- `doctor` verifica config, token, provider ammessi, discovery e una richiesta mock/test controllata;
- output avvio mostra base URL, profili disponibili e provider esclusi, mai token completo.

## 5. Configurazione

Sezione proposta in `multiprovider-orchestrator.json`:

```json
{
  "gateway": {
    "enabled": false,
    "host": "127.0.0.1",
    "port": 4318,
    "tokenHash": "sha256:...",
    "allowedOrigins": [],
    "maxBodyBytes": 8388608,
    "requestTimeoutMs": 120000,
    "rateLimit": {
      "requestsPerMinute": 120,
      "autocompletePerMinute": 300
    },
    "profiles": {
      "auto": { "task": "implementation" },
      "coding": { "task": "implementation" },
      "review": { "task": "review" },
      "fast": { "task": "docs" },
      "autocomplete": {
        "task": "autocomplete",
        "timeoutMs": 800,
        "maxTokens": 128
      }
    },
    "allowedProviderTypes": [
      "api-key",
      "local",
      "custom-openai-compatible"
    ]
  }
}
```

Token:

- generato con almeno 32 byte casuali;
- mostrato una sola volta in Web config/CLI;
- in config salvato solo hash SHA-256;
- rotazione invalida token precedente;
- confronto timing-safe;
- token provider restano in variabili ambiente/credenziali esistenti, mai copiati nella config gateway.

## 6. Endpoint MVP

### `GET /health`

Senza auth solo da loopback; da LAN richiede auth oppure restituisce solo `{ "ok": true }` senza dettagli.

```json
{ "ok": true, "service": "mpo-gateway", "version": "x.y.z" }
```

### `GET /v1/models`

Auth Bearer obbligatoria. Restituisce modelli virtuali e, opzionalmente, modelli espliciti consentiti.

```json
{
  "object": "list",
  "data": [
    { "id": "mpo/auto", "object": "model", "owned_by": "60s-tech" },
    { "id": "mpo/coding", "object": "model", "owned_by": "60s-tech" },
    { "id": "mpo/autocomplete", "object": "model", "owned_by": "60s-tech" }
  ]
}
```

Ogni modello può includere metadata non standard sotto `mpo`: task, tool calling, contesto minimo garantito, streaming, FIM. I client che ignorano metadata continuano a funzionare.

### `POST /v1/chat/completions`

Compatibilità OpenAI Chat Completions:

- `model`: `mpo/auto`, `mpo/coding`, altro profilo o `provider/model` esplicito;
- `messages`: system/user/assistant/tool;
- `stream`: SSE `data: {...}` e `data: [DONE]`;
- `tools`, `tool_choice`: pass-through/validazione;
- `temperature`, `top_p`, `max_tokens`/`max_completion_tokens`, `stop`, `response_format` quando supportati dal provider;
- `usage` nella risposta finale e, se richiesto, chunk usage streaming;
- header risposta `x-mpo-provider`, `x-mpo-model`, `x-mpo-request-id`, `x-mpo-fallback-count`;
- nessun header con account, chiave o dati personali.

Parametri non supportati dal provider selezionato:

- se innocui e rimovibili senza cambiare semantica, rimuoverli e registrarlo in debug senza prompt;
- se essenziali, scegliere altro provider nella cascata o restituire errore 400 chiaro;
- mai fingere supporto tool calling/JSON mode se provider/modello non lo supporta.

### `POST /v1/completions`

Route autocomplete/FIM compatibile con client che usano legacy completions:

```json
{
  "model": "mpo/autocomplete",
  "prompt": "function somma(a, b) {\n  return ",
  "suffix": "\n}",
  "max_tokens": 64,
  "temperature": 0.1,
  "stream": true
}
```

Comportamento:

- usa solo provider/modelli marcati FIM;
- timeout breve configurabile, default 800 ms;
- massimo token limitato;
- cancellazione upstream quando client disconnette;
- niente cascata lunga: al massimo un fallback rapido locale;
- cache breve per prefisso identico, senza salvare codice su disco;
- se nessun modello FIM disponibile, errore 503 esplicito, non usare modello chat lento in silenzio.

### Endpoint successivi

Fase 2/3, fuori MVP:

- `POST /v1/responses`;
- `POST /v1/embeddings`;
- `POST /v1/messages` Anthropic-compatible;
- dashboard costi/uso;
- token separati per dispositivo con revoca singola.

## 7. Profili e routing

Modelli virtuali iniziali:

| Modello | Uso | Routing |
|---|---|---|
| `mpo/auto` | default client | classifica task o usa task implementation |
| `mpo/coding` | agenti/implementazione | cascata implementation |
| `mpo/review` | revisione | cascata review |
| `mpo/fast` | chat breve/docs | provider rapidi/economici |
| `mpo/autocomplete` | inline completion | solo FIM bassa latenza |

Header opzionali:

- `x-mpo-task: implementation|review|debug|test|docs|research|plan`
- `x-mpo-max-cost-usd: 0.05`
- `x-mpo-no-fallback: true`

Precedenza:

1. modello esplicito `provider/model`, se provider ammesso;
2. header task valido;
3. profilo `mpo/...`;
4. cascata task configurata;
5. account prioritari prima, poi rotazione/costo secondo regole MPO;
6. cooldown e budget filtrano candidati;
7. fallback su errori classificati retryable/quota/auth/model unavailable.

Il gateway non usa il fallback finale OpenCode current-session: quel fallback appartiene all'agente OpenCode e non è un provider API riesportabile. Se tutta la cascata API fallisce, restituisce errore con tentativi sanitizzati.

## 8. Provider ammessi ed esclusi

Ammessi se configurati con API key o locale:

- Groq;
- Google Gemini API;
- OpenRouter;
- Mistral API;
- Cerebras;
- Anthropic API;
- OpenAI API;
- Muse API;
- OpenCode Console/Go con API key;
- Ollama locale, LM Studio, vLLM;
- FreeLLMAPI locale/custom OpenAI-compatible;
- altri custom OpenAI-compatible dichiarati dall'utente.

Esclusi dal gateway:

- Claude Agent / piano Claude Pro-Max-Team;
- Github Copilot subscription;
- ChatGPT subscription;
- OpenCode modelli free riservati al client OpenCode;
- Ollama modelli `:cloud` basati su piano mensile, salvo verifica termini e decisione separata;
- qualsiasi provider `authType` subscription/OAuth non API.

La Web config deve mostrare chiaramente: «Disponibile in OpenCode, non esportabile dal gateway».

## 9. Adapter provider

### OpenAI-compatible

Per Groq, Gemini OpenAI endpoint, OpenRouter, Mistral OpenAI endpoint, Cerebras, OpenAI, Muse API, custom:

- sostituisce modello virtuale con modello reale;
- sostituisce Bearer token MPO con chiave provider da ambiente;
- inoltra body validato;
- traduce errori in formato OpenAI;
- conserva streaming SSE e tool call;
- rimuove header client non necessari;
- non inoltra cookie, token MPO o header LAN al provider.

### Anthropic Messages

Per Anthropic API key:

- converte messages/system/tools OpenAI in formato Messages;
- converte risposta e stream in Chat Completions;
- gestisce tool use/tool result;
- segnala differenze non convertibili invece di perderle in silenzio.

### Ollama locale

- chat tramite endpoint OpenAI-compatible Ollama se disponibile;
- autocomplete tramite generate/FIM secondo modello;
- discovery modelli locali reali;
- costo marginale zero, latenza misurata.

### FIM

Adapter separati per:

- Ollama/Qwen2.5-Coder o altro modello FIM locale;
- Codestral/Mistral FIM se account API lo consente;
- provider OpenAI-compatible che dichiara suffix/FIM.

Un modello chat generico non viene marcato FIM solo perché accetta prompt.

## 10. Streaming, tool call e fallback

- Fallback trasparente consentito finché nessun byte/token è stato inviato al client.
- Dopo primo token, provider non viene cambiato: duplicazione testo/tool call sarebbe peggio dell'errore.
- Se upstream cade a metà stream, gateway invia evento errore SSE compatibile e chiude; log registra provider/modello/fase, non contenuto.
- Tool call parziali non vengono rieseguite dal gateway: le esegue client VS Code/agente.
- Idempotency: header `Idempotency-Key` opzionale per richieste non-streaming; cache breve risultato per evitare doppia spesa su retry client.
- Timeout separati: connect, primo token, totale.
- Abort client propaga cancellazione upstream.

## 11. Errori

Formato OpenAI:

```json
{
  "error": {
    "message": "Tutti i provider della cascata coding sono in cooldown o hanno fallito.",
    "type": "mpo_upstream_error",
    "code": "cascade_exhausted",
    "param": null
  }
}
```

Codici principali:

- 400 richiesta/parametro non valido;
- 401 token MPO assente/errato;
- 403 provider/modello non esportabile o origine non consentita;
- 404 modello/profilo sconosciuto;
- 408/504 timeout;
- 413 body troppo grande;
- 429 rate limit gateway o cascata in rate limit;
- 502 provider upstream non valido;
- 503 nessun provider disponibile/FIM assente.

Messaggi senza chiavi, token, prompt o risposte provider grezze sensibili.

## 12. Sicurezza LAN

- Default loopback.
- LAN solo opt-in, host specifico consigliato; `0.0.0.0` con warning.
- Bearer token obbligatorio anche in LAN.
- Firewall: consentire porta solo subnet privata/Tailscale.
- Nessun port forwarding; accesso remoto solo VPN/Tailscale.
- HTTP in LAN fidata accettabile per MVP; HTTPS reverse proxy opzionale fase successiva.
- CORS disabilitato di default; origini browser aggiunte esplicitamente.
- Limite body, timeout, rate limit, concorrenza massima.
- Endpoint admin/config non presenti sulla porta gateway.
- Log senza prompt/codice/chiavi; request ID casuale.
- Token per dispositivo in fase successiva; MVP un token personale revocabile/ruotabile.

## 13. Stato, costi e osservabilità

Stato locale separato, per esempio `.mpo/gateway-state.json` o SQLite se già introdotto:

- cooldown provider+modello+account label;
- ultimo errore classificato;
- richieste, token input/output, costo stimato/effettivo;
- latenza primo token/totale;
- fallback count;
- budget giornaliero/mensile opzionale;
- nessun prompt, codice, risposta o chiave.

Dashboard Web config sezione Gateway:

- stato processo/host/porta;
- richieste oggi, costi, errori, cooldown;
- provider ammessi/esclusi;
- profili e cascate;
- rotazione token;
- test chat, test tool call, test autocomplete;
- snippet Continue/Cline/VS Code.

## 14. Integrazione client tramite URL API

In entrambi i casi il client configura sempre **URL API OpenAI-compatible** `http://<host>:4318/v1`, token MPO e modello virtuale. Non servono chiavi dei provider reali sul client.

### VS Code — Continue

Esempio concettuale:

```yaml
models:
  - name: MPO Coding
    provider: openai
    model: mpo/coding
    apiBase: http://192.168.1.50:4318/v1
    apiKey: <token-mpo>
    roles: [chat, edit, apply]
    capabilities: [tool_use]
  - name: MPO Autocomplete
    provider: openai
    model: mpo/autocomplete
    apiBase: http://192.168.1.50:4318/v1
    apiKey: <token-mpo>
    roles: [autocomplete]
    useLegacyCompletionsEndpoint: true
```

### VS Code — Cline

- Provider: OpenAI Compatible
- Base URL: `http://192.168.1.50:4318/v1`
- API Key: token MPO
- Model ID: `mpo/coding`

### VS Code Custom Endpoint

- URL chat completions: `http://192.168.1.50:4318/v1/chat/completions`
- modello `mpo/coding`
- tool calling dichiarato solo se cascata garantisce modelli con tool call; altrimenti profilo separato `mpo/coding-tools`.

Autocomplete nativo Copilot non usa gateway. Per autocomplete MPO serve Continue o estensione equivalente.

### OpenCode — provider custom verso gateway

OpenCode configura MPO Gateway come provider OpenAI-compatible. La chiave API di sicurezza viene letta da variabile ambiente `MPO_GATEWAY_API_KEY`, non scritta in chiaro nel repository/progetto:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "model": "mpo-gateway/coding",
  "providers": {
    "mpo-gateway": {
      "name": "MPO Gateway",
      "env": ["MPO_GATEWAY_API_KEY"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://192.168.1.50:4318/v1"
      },
      "models": {
        "coding": { "name": "MPO Coding", "modelID": "mpo/coding" },
        "review": { "name": "MPO Review", "modelID": "mpo/review" },
        "fast": { "name": "MPO Fast", "modelID": "mpo/fast" }
      }
    }
  }
}
```

Protezione anti-loop obbligatoria: provider `mpo-gateway` è solo client del gateway e non può mai essere selezionato dal gateway come provider upstream. Se OpenCode e gateway sono sullo stesso PC, configurazione resta valida per uniformare routing, ma MPO deve segnalare che è un passaggio locale aggiuntivo rispetto ai provider diretti.

### Chiave API di sicurezza da configurare

- In Web config MPO, sezione Gateway: pulsante **Genera chiave API** oppure campo per impostarne una propria lunga e casuale.
- Gateway salva solo hash della chiave; chiave completa mostrata una sola volta.
- Stessa chiave va configurata nei client: VS Code/Continue/Cline come API Key; OpenCode tramite `MPO_GATEWAY_API_KEY`.
- Ogni richiesta LAN deve inviare `Authorization: Bearer <chiave-api-mpo>`; senza chiave o con chiave errata: HTTP 401.
- Pulsanti **Ruota chiave** e **Revoca chiave**: rotazione invalida immediatamente chiave precedente, quindi client vanno aggiornati.
- Chiave gateway è separata dalle chiavi Groq/Gemini/OpenRouter/ecc.: compromissione chiave gateway non espone chiavi provider, ma va comunque ruotata subito.
- Mai committare chiave in repo, screenshot, log o config progetto condivisa.

## 15. Test e criteri di accettazione MVP

Test automatici con provider mock locali:

1. auth assente/errata → 401;
2. `/v1/models` elenca profili;
3. chat non-streaming provider primario;
4. chat streaming SSE ordinato con `[DONE]`;
5. tool call pass-through;
6. primario 429 → fallback secondario prima del primo token;
7. primario 402 → cooldown e fallback;
8. errore dopo primo token → nessun cambio provider/duplicazione;
9. modello subscription esplicito → 403;
10. body troppo grande/rate limit;
11. autocomplete FIM prompt+suffix;
12. autocomplete senza modello FIM → 503;
13. abort client cancella upstream;
14. log senza prompt/token/chiavi;
15. bind default loopback; LAN richiede opt-in e chiave API di sicurezza;
16. VS Code/Continue/Cline usa gateway solo con URL API + chiave MPO;
17. OpenCode provider custom `mpo-gateway` usa URL API + `MPO_GATEWAY_API_KEY`, senza loop upstream.

Verifica reale prima di dichiarare pronto:

- Groq o Gemini free/API reale;
- OpenRouter reale;
- Ollama locale se disponibile;
- Continue chat + autocomplete;
- Cline agente con tool call su repo di prova;
- secondo dispositivo LAN/Tailscale;
- firewall e token errato;
- costi/usage confrontati con provider.

Mock non equivale a verifica reale: release note e guida devono distinguere.

## 16. Fasi

### Fase 1 — MVP gateway agenti

- CLI gateway;
- auth token;
- models/chat completions;
- streaming/tool call;
- profili/cascate/cooldown/costi;
- provider OpenAI-compatible;
- Web config base e snippet Cline/Continue;
- test mock + verifica reale almeno due provider.

### Fase 2 — Autocomplete

- `/v1/completions` FIM;
- Ollama Qwen Coder e/o Codestral;
- timeout/cache/cancellazione;
- test Continue reale e misura latenza.

### Fase 3 — Compatibilità estesa

- Anthropic adapter completo;
- Responses API;
- embeddings;
- token per dispositivo;
- HTTPS/reverse proxy guidato;
- dashboard costi avanzata.

## 17. Decisioni da confermare prima di costruire

1. Porta default `4318` va bene?
2. MVP solo provider OpenAI-compatible, Anthropic adapter in fase 3?
3. Autocomplete subito in MVP o fase 2 dopo agenti?
4. Token unico personale o token per dispositivo già in MVP?
5. Budget gateway separato o stesso budget task MPO?
6. Modelli espliciti visibili in `/v1/models` o solo profili `mpo/...`?

Raccomandazione: porta 4318, MVP OpenAI-compatible + FIM locale se Ollama già presente, token unico, budget separato giornaliero opzionale, `/v1/models` solo profili di default con modelli espliciti abilitabili.
