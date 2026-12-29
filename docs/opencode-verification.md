# Verifica OpenCode (fonti ufficiali, 29/12/2026)

Fonti: https://opencode.ai/docs/providers · https://opencode.ai/docs/agents · https://opencode.ai/docs/cli/commands · https://opencode.ai/docs/cli/providers · https://opencode.ai/docs/build/plugins/effect · https://opencode.ai/docs/config

## Reale / documentato
- `/connect` + `/models`: connessione provider e scelta modello dal catalogo account.
- ChatGPT Plus/Pro: connect OpenAI → Sign in with ChatGPT; uso sul piano, non API billing.
- Claude Agent: Claude Code ≥2.1.248 installato + `claude auth login`, poi connect Claude Agent; lista modelli da Claude Code (es. `claude-agent/opus#high`).
- Muse: device OAuth (no API key manuale), GitHub.com/Enterprise; modelli sincronizzati dall'account, serve Copilot Chat access.
- OpenCode Go: abbonamento opzionale, connect account OpenCode.
- Ollama locale: OpenCode sonda `http://127.0.0.1:11434`, scopre modelli completion via `/api/tags`+`/api/show`, nessun account per modelli locali.
- **Ollama Pro/Max/Team piano mensile**: percorso principale `ollama signin` + server Ollama locale + modelli `:cloud`, crediti inclusi piano, nessuna API key creata/inviata. API key solo accesso diretto opzionale a `https://ollama.com/api` senza installazione locale; stessa account/piano/crediti, non pay-as-you-go separato.
- Provider custom OpenAI-compatible in `opencode.jsonc`: `providers.<id>` con `name/env/package/settings.baseURL/models/discovery`.
- Agenti Markdown `.opencode/agents/<name>.md` o `~/.config/opencode/agents/`: frontmatter `description/mode(primary|subagent|all)/model(provider/model#variant)/permissions[] (action/resource/effect)`. Subagenti in child session, permessi propri, parent controlla quali lanciare.
- CLI: `opencode models [provider]`, `opencode auth login/list`, `opencode run --model provider/model`.
- Plugin V2: `Plugin.define` + `setup(ctx)`, domini `ctx.session/provider/model/agent`, hook `session.hook("retry", …)` per decidere retry/delay su errore provider, transform provider/model, eventi sessione.

## Limite chiave (onesto)
L'hook `retry` documentato decide **se/dopo quanto ritentare**, ma **non espone cambio provider/modello** per il tentativo successivo. Quindi fallback deterministico *dentro* la stessa sessione OpenCode non è dimostrato dalle docs: va provato su versione installata (hook http request, session switch model via server API, o agenti fallback duplicati orchestrati). Questo prototipo implementa il fallback nel **runtime orchestratore esterno** (deterministico, testato con mock) e genera agent pack; l'integrazione in-session è il prossimo esperimento, con kill criteria.

## Mock in questo prototipo
- Modelli `mock-*`, agentRunner mock, simulazione 429, costi stimati.
- Discovery reale implementata ma non provata con account Christian (nessuna credenziale usata): OpenCode CLI, `/models` OpenAI-compatible, Ollama locale `/api/tags` filtrato `:cloud` per piano mensile signin, diretto `https://ollama.com/api/tags`.
