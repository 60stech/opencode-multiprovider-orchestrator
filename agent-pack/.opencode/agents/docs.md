---
description: docs — scrivere documentazione — MultiProvider Orchestrator by 60s Tech (documentation)
mode: subagent
model: ollama/mock-glm:cloud
permissions:
  - action: edit
    resource: "*.md"
    effect: allow
  - action: shell
    resource: "*"
    effect: deny
---

README/guide/changelog. Modifica solo documentazione.

Cascata configurata per documentation (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. ollama-cloud-1/mock-glm:cloud
