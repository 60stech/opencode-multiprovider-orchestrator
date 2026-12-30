// Deterministic orchestrator runtime (plugin side).
// The LLM "orchestrator agent" may propose/classify, but THIS runtime owns:
// routing, cascade/fallback, budgets, state, verification gates and merge. No prompt/code in logs.
import { agentFor, cascadeFor, executeCascade, CooldownStore, sanitizeEvent } from "./core.mjs";
import { switchToAccount } from "./accounts.mjs";
import { opencodeCommand } from "./opencode-command.mjs";

export const TASK_CONTRACT = {
  input: { id: "string", request: "string (user/CLI)", kind: "feature|bug|research|docs|question|gis|auto", constraints: "string[]", filesHint: "string[]" },
  stepResult: { agent: "string", taskType: "string", status: "ok|failed|blocked", summary: "string", filesChanged: "string[]", tests: "[{name,passed}]", findings: "[{severity,title,file?,line?}]", costUsd: "number?" },
  report: { id: "string", kind: "string", status: "done|needs_fix|blocked|failed", steps: "stepResult[]", conflicts: "string[]", synthesis: "string", spentUsd: "number", events: "sanitized[]" },
};

export function classifyRequest(request = "", hint) {
  if (hint && hint !== "auto") return hint;
  const s = request.toLowerCase();
  if (/\b(bug|errore|crash|fix|debug|non funziona|regressione)\b/.test(s)) return "bug";
  if (/\b(postgis|gis|proiezion|coordinate|oracle spatial|geometr)/.test(s)) return "implementation";
  if (/\b(documenta|readme|guida|changelog|docs)\b/.test(s)) return "docs";
  if (/\b(cerca|ricerca|confronta|versioni|documentazione ufficiale|come funziona)\b/.test(s)) return "research";
  if (/\b(implementa|aggiungi|crea|feature|sviluppa|refactor)\b/.test(s)) return "feature";
  return "question";
}

// Groups run sequentially; steps inside a group are independent and may run in parallel.
const PIPELINES = {
  feature: [["researcher", "planner"], ["coder"], ["tester", "reviewer"]],
  bug: [["debugger"], ["tester", "reviewer"]],
  docs: [["docs"], ["reviewer"]],
  research: [["researcher"]],
  question: [["researcher"]],
};
const AGENT_TASK = { orchestrator: "orchestration", planner: "planning", coder: "implementation", debugger: "debugging", reviewer: "review", researcher: "research", tester: "testing", docs: "documentation" };

/** With a configuration the steps name the agents it really creates; without, one per task. */
export function planDelegation(request, hint, config = null) {
  const kind = classifyRequest(request, hint);
  const groups = (PIPELINES[kind] || PIPELINES.question).map(g => g.map(agent => ({ agent: config ? agentFor(config, AGENT_TASK[agent]) : agent, taskType: AGENT_TASK[agent] })));
  return { kind, groups, parallelRule: "parallel only inside a group (independent, read-mostly); writers are single per group" };
}

export function validateStepResult(r) {
  const errors = [];
  if (!r || typeof r !== "object") return ["result must be object"];
  if (!["ok", "failed", "blocked"].includes(r.status)) errors.push("status ok|failed|blocked");
  if (typeof r.summary !== "string") errors.push("summary string required");
  if (r.filesChanged && !Array.isArray(r.filesChanged)) errors.push("filesChanged array");
  if (r.tests && !Array.isArray(r.tests)) errors.push("tests array");
  return errors;
}

export function detectFileConflicts(results) {
  const seen = new Map(), conflicts = [];
  for (const r of results) for (const f of r.filesChanged || []) {
    if (seen.has(f) && seen.get(f) !== r.agent) conflicts.push(`${f}: ${seen.get(f)} vs ${r.agent}`);
    seen.set(f, r.agent);
  }
  return conflicts;
}

export function synthesize({ kind, steps, conflicts }) {
  const lines = [`Task ${kind}: ${steps.filter(s => s.status === "ok").length}/${steps.length} step ok.`];
  for (const s of steps) lines.push(`- ${s.agent} (${s.provider || "?"}/${s.model || "?"}): ${s.summary}`);
  const findings = steps.flatMap(s => s.findings || []);
  if (findings.length) lines.push(`Findings: ${findings.map(f => `[${f.severity}] ${f.title}`).join("; ")}`);
  const tests = steps.flatMap(s => s.tests || []);
  if (tests.length) lines.push(`Test: ${tests.filter(t => t.passed).length}/${tests.length} passati.`);
  if (conflicts.length) lines.push(`CONFLITTI FILE: ${conflicts.join("; ")} — merge bloccato, decisione umana.`);
  return lines.join("\n");
}

/**
 * agentRunner({agent, taskType, entry, instruction, context}) -> stepResult (may throw provider errors for fallback)
 * instruction/context are passed to the agent only; never logged.
 */
export async function runOrchestration({ id = `task-${Date.now()}`, request, kind: hint, config, agentRunner, policy = {}, accountSwitcher = switchToAccount }) {
  const plan = planDelegation(request, hint, config);
  const cooldown = new CooldownStore();
  const events = [], steps = [];
  let spentUsd = 0;
  const mergedPolicy = { maxFallbacks: config.policy?.maxFallbacks ?? 2, budgetUsd: config.policy?.budgetUsd, ...policy };

  async function runStep({ agent, taskType }) {
    const cascade = cascadeFor(config, taskType);
    if (!cascade.length) return { agent, taskType, status: "blocked", summary: `Nessuna cascata configurata per ${taskType}`, filesChanged: [], tests: [], findings: [] };
    const context = steps.map(s => ({ agent: s.agent, summary: s.summary, filesChanged: s.filesChanged || [] }));
    const out = await executeCascade({
      task: taskType, cascade, policy: { ...mergedPolicy, budgetUsd: mergedPolicy.budgetUsd == null ? undefined : mergedPolicy.budgetUsd - spentUsd },
      cooldown, log: events,
      runner: async (entry) => {
        const instance = (config.providers || []).find(p => p.instanceId === entry.providerInstanceId);
        if (instance?.accountLabel) { const sw = await accountSwitcher(instance); events.push(sanitizeEvent({ type: "account_switch", task: taskType, provider: entry.providerInstanceId, account: instance.accountLabel, switched: !!sw?.switched })); }
        const r = await agentRunner({ agent, taskType, entry, instruction: request, context });
        const errs = validateStepResult(r);
        if (errs.length) throw Object.assign(new Error(`invalid step result: ${errs.join(",")}`), { status: 422 });
        return { costUsd: r.costUsd ?? entry.estimatedCostUsd ?? 0, result: { ...r, agent, taskType, provider: entry.providerInstanceId, model: entry.modelId } };
      },
    });
    spentUsd += out.spentUsd;
    if (!out.ok) return { agent, taskType, status: "failed", summary: `Cascata esaurita (${out.reason})`, filesChanged: [], tests: [], findings: [] };
    return out.result;
  }

  for (const group of plan.groups) {
    const results = await Promise.all(group.map(runStep)); // independent steps only
    steps.push(...results);
    if (results.some(r => r.status === "blocked")) break;
  }

  // Verification gate: failing tests -> one repair loop if configured
  let tests = steps.flatMap(s => s.tests || []);
  if (tests.some(t => !t.passed) && policy.repairOnce && plan.kind !== "research") {
    events.push(sanitizeEvent({ type: "repair_loop", task: plan.kind }));
    steps.push(await runStep({ agent: agentFor(config, "implementation"), taskType: "implementation" }));
    steps.push(await runStep({ agent: agentFor(config, "testing"), taskType: "testing" }));
    tests = steps.flatMap(s => s.tests || []);
  }

  const conflicts = detectFileConflicts(steps);
  const status = conflicts.length ? "blocked"
    : tests.some(t => !t.passed) ? "needs_fix"
    : steps.some(s => s.status === "failed") ? "failed"
    : steps.some(s => s.status === "blocked") ? "blocked" : "done";
  return { id, kind: plan.kind, plan, status, steps, conflicts, synthesis: synthesize({ kind: plan.kind, steps, conflicts }), spentUsd, events };
}

/** Real OpenCode execution adapter: builds argv only. Execution is opt-in by caller. */
export function buildOpenCodeRunCommand({ definition, entry, agent, instruction }) {
  return { bin: opencodeCommand(), args: ["run", "--model", `${definition.opencodeProviderId}/${entry.modelId}`, "--agent", agent, instruction],
    note: "Verify flags with `opencode run --help` on installed version; credentials stay in OpenCode auth/env." };
}

export function mockAgentRunner({ failFirst = {} } = {}) {
  const seen = new Set();
  return async ({ agent, taskType, entry }) => {
    if (failFirst[taskType] && !seen.has(taskType)) { seen.add(taskType); throw Object.assign(new Error("rate limit"), { status: 429 }); }
    return { status: "ok", summary: `${agent} completato via ${entry.providerInstanceId}/${entry.modelId} (mock)`,
      filesChanged: ["implementation", "debugging"].includes(taskType) ? ["src/example.mjs"] : taskType === "documentation" ? ["README.md"] : [],
      tests: taskType === "testing" ? [{ name: "mock-test", passed: true }] : [],
      findings: taskType === "review" ? [{ severity: "low", title: "Mock finding" }] : [], costUsd: entry.estimatedCostUsd ?? 0.01 };
  };
}
