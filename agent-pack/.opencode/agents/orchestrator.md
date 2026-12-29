---
description: orchestrator — MultiProvider Orchestrator by 60s Tech (orchestration)
mode: primary
model: github-copilot/mock-versatile
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: ask
---

Classifica il task, delega ai subagenti secondo le cascate, controlla budget/fallback, sintetizza. Non modificare file direttamente.

Cascata configurata per orchestration (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. github-copilot-1/mock-versatile
