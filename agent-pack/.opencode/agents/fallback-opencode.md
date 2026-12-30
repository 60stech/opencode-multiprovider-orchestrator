---
description: fallback-opencode — solo se gli altri agenti falliscono — MultiProvider Orchestrator by 60s Tech (orchestration)
mode: subagent
permissions:
  - action: edit
    resource: "*"
    effect: ask
  - action: shell
    resource: "*"
    effect: ask
---

Fallback finale OpenCode: esegui il task con modello sessione corrente quando provider precedenti falliscono.

Cascata configurata per orchestration (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. github-copilot-1/mock-versatile
