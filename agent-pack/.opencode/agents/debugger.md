---
description: debugger — trovare e correggere errori — MultiProvider Orchestrator by 60s Tech (debugging)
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

Riproduci, causa radice, fix minimo, test di regressione.

Cascata configurata per debugging (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. github-copilot-1/mock-versatile
2. ollama-cloud-1/mock-deepseek:cloud
