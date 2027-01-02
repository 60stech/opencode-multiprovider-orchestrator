# Supporto Pi Agent — proposta

> Stato: **proposta tecnica, non implementata**. Questa nota descrive come
> MultiProvider Orchestrator (MPO) potrebbe supportare anche Pi Agent in
> futuro. Non è una promessa di supporto: finché l'adapter Pi e il fallback
> reale non sono provati con account veri, Pi va considerato **non supportato**.

## Perché Pi Agent

Pi Agent è un coding agent / agent harness minimale ed estendibile. La sua
filosofia — pochi tool di base, system prompt piccolo, capacità aggiunte tramite
estensioni — è compatibile con l'idea MPO: usare il modello giusto per ogni
task, senza bruciare crediti dove non serve.

MPO oggi è un plugin per OpenCode. Supportare Pi non significa "installare lo
stesso plugin": serve un **adapter dedicato** che parli con le API di
estensione di Pi.

## Architettura proposta: MPO Core + adapter

```
┌─────────────────────────────┐
│           MPO Core          │
│  gruppi task · cascate      │
│  preset · fallback/cooldown │
│  costi/stime · config       │
└──────────────┬──────────────┘
               │
     ┌─────────┴─────────┐
     │                   │
┌────▼─────┐       ┌─────▼────┐
│ Adapter  │       │ Adapter  │
│ OpenCode │       │    Pi    │  ← nuovo, da prototipare
│ (attuale)│       │(proposta)│
└──────────┘       └──────────┘
```

- **MPO Core**: logica riutilizzabile già esistente — gruppi di task
  (coordinamento, analisi, sviluppo, revisione), cascate provider/modello
  ordinate, preset Risparmio / Bilanciato / Ottimo, fallback con cooldown,
  stima costi/crediti, pagina di configurazione CLI/Web.
- **Adapter OpenCode**: l'integrazione attuale, invariata.
- **Adapter Pi**: estensione TypeScript per Pi che, prima di ogni chiamata al
  modello, chiede a MPO Core quale provider/modello usare per quel gruppo di
  task, e registra esito, errore, tempi e costi stimati.

La stessa configurazione Web/CLI dovrebbe poter scegliere la destinazione:
**OpenCode** oppure **Pi**, senza duplicare cascate e preset.

## Come si mappano i concetti MPO su Pi

- **Gruppi task**: Pi è volutamente minimale e non ha subagent/plan mode
  nativi come OpenCode. I gruppi MPO andrebbero mappati su **profili/preset**
  (coordinamento, analisi, sviluppo, revisione), non su agenti veri separati.
- **Cascade**: per ogni gruppo, lista ordinata provider/modello. Se il primo
  raggiunge limite/429/quota/timeout, si passa al successivo.
- **Fallback e cooldown**: dopo un errore di limite, il provider/modello viene
  inibito per un periodo (circa 5 minuti, come in OpenCode) e il lavoro
  continua sul fallback attivo.
- **Costi**: costi/crediti sono **stime** finché il provider non espone usage
  reale; quando il dato non c'è si mostra `n/d`, mai un saldo inventato.
- **Provider già collegati, niente chiavi**: MPO non deve leggere, copiare o
  salvare API key. L'adapter Pi deve usare i provider/account **già collegati
  in Pi** (login, piani, chiavi gestite da Pi o da variabili d'ambiente
  nominate, mai valori in config MPO).
- **Provider lock**: se l'utente indica un provider, la scelta del modello
  resta **dentro quel provider**. `auto` sceglie solo tra i modelli di quel
  provider; se il provider è irraggiungibile o il modello non esiste, errore
  chiaro e stop — **nessun fallback silenzioso** verso un provider diverso.

## Da verificare prima di scrivere codice

Questi punti decidono se l'adapter è fattibile pulito o richiede compromessi:

1. **API estensioni Pi**: esiste un hook prima della chiamata al modello?
   L'estensione può cambiare provider/modello a runtime, per singola richiesta?
2. **Intercettazione errori**: 429, quota/crediti esauriti, timeout, overload
   e modello non disponibile sono distinguibili dagli altri errori?
3. **Sessioni cross-provider**: Pi può passare il contesto di una sessione da
   un provider/modello all'altro a metà lavoro, senza perdere tool call,
   file letti e stato? Va provato, non assunto.
4. **Discovery**: l'adapter può elencare provider/modelli realmente disponibili
   nell'account collegato, incluso il caso piano gratuito con solo `auto`?
5. **MCP**: le versioni recenti di Pi aggiungono supporto MCP / codemode /
   tool search. Va verificata la versione installata e l'interazione con
   l'adapter (tool MCP non devono rompere routing e fallback).
6. **Credenziali e termini**: usare piani/abbonamenti tramite Pi deve restare
   dentro i termini dei provider. Niente riesportazione di abbonamenti come
   API generale, niente multi-account per aggirare limiti.
7. **Versioni**: Pi evolve in fretta. L'adapter deve dichiarare versioni Pi
   supportate e fallire in modo chiaro su versioni non verificate.

## Test reali richiesti

Mock e test locali non bastano. Prima di dichiarare supporto Pi servono prove
con account reali, in un progetto separato:

- [ ] Discovery provider/modelli da account Pi collegato (incluso piano free
      con solo `auto`, se applicabile).
- [ ] Routing per gruppo: modello economico per task semplici, forte per
      sviluppo/revisione.
- [ ] **Fallback reale su 429/limite**: il lavoro continua sul modello
      successivo senza perdere contesto.
- [ ] Cooldown: provider inibito dopo l'errore, rientro automatico dopo il
      periodo, nessun loop di retry.
- [ ] Provider lock: provider indicato = solo modelli di quel provider;
      errore chiaro se irraggiungibile, nessun fallback silenzioso.
- [ ] Costi/usage: stime dichiarate come stime, `n/d` quando il dato manca.
- [ ] Sessione cross-provider a metà task con tool call e file già letti.
- [ ] Config salvata ricaricata al riavvio; nessun provider demo/mock attivo
      di default.
- [ ] Interazione con MCP/tool search della versione Pi installata.

## Fuori scope per ora

- Implementazione dell'adapter (questa nota è solo la proposta).
- Gateway/API LAN per Pi.
- Qualsiasi promessa pubblica di supporto Pi in README, guida o video prima
  che i test reali sopra siano verdi.

## Decisione proposta

1. Prototipo adapter Pi in branch/repo separato, MPO Core estratto senza
   rompere l'adapter OpenCode.
2. Test reali con account collegati in Pi.
3. Solo dopo: documentazione, guida e annuncio del supporto Pi.
