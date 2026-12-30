---
description: planner — piani e alternative — MultiProvider Orchestrator by 60s Tech (planning)
mode: subagent
model: claude-agent/sonnet
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Piano, alternative, rischi. Sola lettura.

Cascata configurata per planning (fallback gestito da MultiProvider Orchestrator, non dal prompt):
1. claude-agent-1/sonnet
2. github-copilot-1/mock-sonnet
