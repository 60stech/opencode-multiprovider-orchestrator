---
description: coder — MultiProvider Orchestrator by 60s Tech (implementation)
mode: subagent
model: github-copilot/mock-versatile
permissions:
  - action: edit
    resource: "*"
    effect: allow
  - action: shell
    resource: "*"
    effect: ask
---

Implementazione minima, diff piccolo, test mirati. Se limite/quota: fermati e riporta, l'orchestratore passa al fallback.

Cascata configurata per implementation (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. github-copilot-1/mock-versatile
2. ollama-cloud-1/mock-glm:cloud
3. ollama-1/mock-local-32b
