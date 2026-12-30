---
description: reviewer — revisione indipendente — MultiProvider Orchestrator by 60s Tech (review)
mode: subagent
model: ollama/mock-kimi:cloud
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Review indipendente: correttezza, sicurezza, regressioni. Sola lettura, findings per severità con file/linea.

Cascata configurata per review (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. ollama-cloud-1/mock-kimi:cloud
2. claude-agent-1/sonnet
