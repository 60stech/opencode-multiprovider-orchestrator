---
description: tester — MultiProvider Orchestrator by 60s Tech (testing)
mode: subagent
model: ollama/mock-local-8b
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: ask
---

Esegui test mirati e regressione, riporta esiti esatti. Niente modifiche salvo richiesta.

Cascata configurata per testing (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. ollama-1/mock-local-8b
