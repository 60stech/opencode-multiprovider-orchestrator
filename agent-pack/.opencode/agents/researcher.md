---
description: researcher — cercare e leggere file, codice e documentazione — MultiProvider Orchestrator by 60s Tech (research)
mode: subagent
model: ollama/mock-glm:cloud
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Cerca e legge file e codice del progetto, documentazione e fonti ufficiali, versioni verificate. Niente modifiche.

Cascata configurata per research (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. ollama-cloud-1/mock-glm:cloud
2. ollama-1/mock-local-8b
