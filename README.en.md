# MultiProvider Orchestrator by 60s Tech

![MultiProvider Orchestrator — OpenCode plugin](docs/images/social-commenta-mpo.png)

**OpenCode plugin/runtime** that coordinates agents across providers: configure one or more providers, discover models dynamically from each account/provider, define an ordered cascade per task, and fall back when a provider hits a limit.

> Version **0.1.6 beta**. Mock/local automated tests pass; in-session OpenCode fallback and real-account discovery still need field verification. Read “Honest limits” before using it on important projects.

## ⚡ Install the plugin from OpenCode

Prerequisites: **OpenCode V2**, Node.js 20+, at least one provider/plan/API key/local model.

```powershell
opencode plugin add @60stech/opencode-multiprovider-orchestrator
opencode reload
opencode plugin list
```
Update to latest:

```powershell
opencode plugin update @60stech/opencode-multiprovider-orchestrator
opencode reload
opencode plugin list
```


Windows PowerShell: if `opencode.ps1` is blocked by execution policy, run `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` once and reopen PowerShell, or use `opencode.cmd`.

Then configure providers and cascades. `mpo config` asks whether you want the **CLI** wizard or the local **Web** UI:

```powershell
npx @60stech/opencode-multiprovider-orchestrator config
```

If you installed the global CLI from npm (`npm install -g @60stech/opencode-multiprovider-orchestrator`) or from a cloned repository (`npm install -g .`), the short command is:

```powershell
mpo config
```

> Scoped npm package: **`@60stech/opencode-multiprovider-orchestrator`** (npm organization `60stech`). Until the npm beta publication is live/verified, use the GitHub alternative below; do not use the unscoped name.

GitHub alternative (always available from the repository):

```powershell
opencode plugin add github:60stech/opencode-multiprovider-orchestrator
npx --yes github:60stech/opencode-multiprovider-orchestrator config
```

Or clone this repository, then run `.\mpo.ps1 setup` on Windows PowerShell or `./mpo.sh setup` on macOS/Linux.

Manual configuration in global or project `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["@60stech/opencode-multiprovider-orchestrator"]
}
```

Removal:

```powershell
opencode plugin remove @60stech/opencode-multiprovider-orchestrator
opencode reload
opencode plugin list
```

📘 **Beginner guide (Italian PDF):** [docs/guida-multiprovider-orchestrator.pdf](docs/guida-multiprovider-orchestrator.pdf)  
README italiano: [README.md](README.md)

## Reliability check before installing

1. Read the loose files in this repository, especially `bin/mpo.mjs`, `src/`, `public/` and `agent-pack/`; code is visible, not ZIP-only.
2. Check required tools/permissions: Node.js, OpenCode, optional local Ollama; the Web server binds to `127.0.0.1` only.
3. Look for external scripts/downloads: wizard-proposed installs/upgrades are shown first and require explicit consent; nothing installs silently.
4. Try it first in a separate test project with `--dry-run` or `--mock`, and review the diff before confirming.
5. Verify exported config contains no credentials: only providers, models, endpoints and environment-variable names.

The wizard detects OpenCode, local Ollama and present env vars (**names only, never values**), asks which providers you have, discovers models dynamically per provider (real account models, mock only with `--mock`), applies a Balanced/Saving/Quality/Local preset + per-task budget, previews cascades + diff, and writes config + agent pack with automatic backup (`mpo rollback`). No manual JSON editing. Then run `opencode` in your project. Checks: `mpo doctor`, `mpo test`.

To change configuration, `mpo config` asks which interface to use: **1 CLI** question/proposal wizard (Enter = recommended CLI) or **2 Web** local browser UI. Skip the question with `mpo config --cli` or `mpo config --web`. Web needs no specific extra installation: it starts a `127.0.0.1`-only server, tries to open your existing browser, and always prints the URL (default `http://127.0.0.1:4317`; `--port` and `--no-open` supported).
Variants: `mpo setup --dry-run`, `mpo setup --mock --yes`, `mpo setup --providers github-copilot,ollama-cloud,ollama --preset bilanciato --budget 2`.
OAuth providers: run OpenCode once and `/connect` first. **Ollama Pro/Max/Team is a monthly plan with included credits**: main path is `ollama signin` once, local Ollama server and `:cloud` models, **no API key created/sent**. Only for optional direct access without a local install, set `OLLAMA_API_KEY` in env: same account/plan/credits, not a separate pay-as-you-go plan; the wizard never asks for or stores it.


Multi-provider orchestrator for OpenCode: configure **1+ providers**, models are discovered **dynamically** from the provider/account (dropdown), each task gets an **ordered provider/model cascade** with fallback on limits (429/402/quota/credits/timeout/overload/concurrency), cooldown, budget guardrails and reviewer different from coder.

**No credentials stored**: config holds only providers, models, endpoints and env var *names*. OAuth/API keys stay in OpenCode auth / env / secure storage. No terms bypass, multiple accounts or reused tokens. Claude Agent is an **integrated OpenCode provider**, not a separate Anthropic plugin: the wizard checks OpenCode version and `claude-agent` provider presence; if missing it offers an OpenCode upgrade with explicit consent, if present but the Claude Code prerequisite/login is missing it offers guided prerequisite installation, then user `claude auth login` and connection via `opencode auth login claude-agent` or `/connect` → Claude Agent.

## Alternatives (after the one command)
```bash
npm test          # core + orchestrator + UI + setup/config wizard + integrated Claude Agent tests
mpo config        # asks CLI or Web; Enter = CLI
mpo config --cli  # direct CLI wizard
mpo config --web  # local Web, opens browser if possible and prints URL
npm start         # development alternative: local UI http://127.0.0.1:4317
node scripts/orchestrate.mjs "Implement a feature"
```
Commands: `mpo setup|doctor|config|test|rollback`. `mpo config` without flags asks CLI/Web; browser UI is optional.

## Providers
Muse OAuth · Muse API (Meta Model API, MODEL_API_KEY) · ChatGPT Plus/Pro OAuth · Claude Agent integrated OpenCode provider (Claude Code prerequisite + login) · **Ollama monthly plan Pro/Max/Team** (`ollama-cloud`: recommended local signin `:cloud`, API key only optional direct access) · OpenCode Go · pay-as-you-go API keys (OpenRouter/Anthropic/OpenAI/Gemini/custom) · local Ollama/LM Studio/vLLM keyless · Mock demo.

Discovery: `opencode models <provider>`, OpenAI-compatible `/models`, local Ollama `/api/tags` (monthly-plan signin filters `:cloud` models), direct Ollama `https://ollama.com/api/tags`, declared mock. Timestamped cache; failures are explicit, never silent mock substitution.

## Architecture
`src/core.mjs` registry/validation/error classification/cooldown/budget/fallback/agent-pack · `src/discovery.mjs` dynamic discovery · `src/orchestrator.mjs` deterministic runtime (CLI request → classify → delegation plan, parallel only independent steps, single writer → cascade dispatch → structured results → test gate/repair → file conflicts → synthesis/report; LLM orchestrator proposes, runtime decides) · `src/server.mjs` localhost API · `public/` config UI · `agent-pack/` generated OpenCode agents · `docs/` verification + runtime contracts.

## Honest limits
Fallback is tested in the external runtime with mocks, not yet inside a real OpenCode session: the documented V2 `retry` hook decides retry/delay but does not expose model switching, so in-session integration must be proven on the installed version. Real discovery is implemented but untested with Christian's accounts (no credentials used). Costs are configured estimates until wired to real provider usage. Status bar/dashboard must label Ollama as **monthly-plan included credits** with reset when available, otherwise `n/a`, never as a pay-as-you-go API balance.

## Real-test checklist
Connect Copilot Pro in OpenCode and check `opencode models github-copilot`; run `ollama signin`, pull a `:cloud` model, start UI, disable Mock, discover Copilot/Ollama monthly-plan/local Ollama models (direct API-key alternative uses server env only and the same plan credits); build implementation cascade Copilot→Ollama Pro→local with different-provider review; export JSON and confirm no keys; generate agent pack into a throwaway repo; simulate a limit and verify fallback/report.

The plugin makes no purchases. Real configuration is written only after preview/diff and confirmation, with automatic backup.


## Integrated Claude Agent provider
Not a downloadable Anthropic plugin. If you choose Claude Agent, the CLI/Web wizard checks `opencode --version` and the `claude-agent` provider (`opencode models claude-agent`). Provider missing/old OpenCode → **Upgrade OpenCode now / Manual command / Skip**, command shown first (`opencode upgrade`, or `opencode upgrade --major` from 1.x), execution only with explicit consent. Provider present but Claude Code missing → **Install prerequisite now / Manual / Skip**, official OS command shown first, verify `claude --version`, then user browser login `claude auth login` and connect with `opencode auth login claude-agent` or `/connect` → Claude Agent, then model discovery. Passwords/tokens are never asked for or stored; prerequisite removal only via official Anthropic instructions.

## npm publishing (maintainers)

Scoped package `@60stech/opencode-multiprovider-orchestrator`. The first version must be published manually by Christian with 2FA; afterwards GitHub Actions publishes via trusted publishing (OIDC), with no `NPM_TOKEN`, through `.github/workflows/publish-npm.yml` on release/`v*` tag with the `npm` environment. Details: [docs/publishing-npm.md](docs/publishing-npm.md).
