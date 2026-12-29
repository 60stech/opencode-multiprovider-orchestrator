# Runtime orchestratore

## Due orchestatori distinti
1. **Agente LLM orchestratore** (`.opencode/agents/orchestrator.md`): capisce la richiesta, propone classificazione/piano in linguaggio naturale. Non è deterministico.
2. **Runtime deterministico plugin** (`src/orchestrator.mjs`): riceve azioni/richieste dalla CLI, classifica, costruisce piano di delega, invia compiti agli agenti secondo cascata provider/modello, gestisce fallback/retry/cooldown/budget, raccoglie risposte strutturate, verifica test/conflitti, sintetizza/merge, report finale. Le decisioni di routing e sicurezza stanno qui, non nel prompt.

## Flusso
```text
CLI / OpenCode request
  -> classifyRequest (feature|bug|gis|docs|research|question)
  -> planDelegation: gruppi sequenziali, parallelismo solo dentro gruppo indipendente
       feature: [researcher+planner] -> [coder] -> [tester+reviewer]
       bug:     [debugger] -> [tester+reviewer]
       docs:    [docs] -> [reviewer]
  -> per step: executeCascade (primary -> fallback su 429/402/quota/timeout/overload/concorrenza)
  -> agentRunner (mock | adapter OpenCode run | futuro plugin in-session)
  -> validateStepResult (contratto JSON)
  -> gate: test falliti -> repair loop opzionale (coder->tester, 1 volta)
  -> detectFileConflicts: stesso file da agenti diversi -> merge bloccato
  -> synthesize: merge deterministico summary/findings/test/conflitti
  -> report {status: done|needs_fix|blocked|failed, steps, spentUsd, events sanitizzati}
```

## Contratti JSON
Vedi `TASK_CONTRACT` in `src/orchestrator.mjs`. Input task, risultato step (`status/summary/filesChanged/tests/findings/costUsd`), report finale. Prompt/codice mai nei log/eventi.

## Parallelismo e conflitti
- Parallelo solo step indipendenti e prevalentemente read-only (researcher+planner, tester+reviewer).
- Un solo writer per gruppo (coder/debugger/docs).
- Se due agenti dichiarano modifiche allo stesso file: conflitto, status `blocked`, decisione umana. Niente merge automatico cieco.
- Reviewer provider diverso dal coder: vincolo in config validation.

## Stati
`done` test ok e nessuno step fallito · `needs_fix` test falliti dopo repair · `blocked` cascata mancante/conflitti · `failed` cascata esaurita.

## Adapter reale OpenCode
`buildOpenCodeRunCommand()` costruisce argv `opencode run --model provider/model --agent <agent> <istruzione>` (verificare `opencode run --help` sulla versione installata). Esecuzione reale opt-in, non nel prototipo mock. Alternativa futura: plugin V2 in-session se hook/server API permettono switch modello deterministico (da provare, vedi opencode-verification.md).
