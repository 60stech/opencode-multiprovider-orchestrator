// Pure UI state logic (tested in Node, used by index.html)
export function addProvider(state, definition) {
  const n = state.providers.filter(p => p.definitionId === definition.id).length + 1;
  const instance = { instanceId: `${definition.id}-${n}`, definitionId: definition.id, label: definition.label,
    ...(definition.baseURL ? { baseURL: definition.baseURL } : {}), ...(definition.envVar ? { envVar: definition.envVar } : {}) };
  if (definition.id === "ollama-cloud") {
    instance.plan = definition.defaultPlan || "pro";
    instance.accessMethod = definition.defaultAccessMethod || "local-signin";
    instance.baseURL = "http://127.0.0.1:11434";
    delete instance.envVar;
  }
  return { ...state, providers: [...state.providers, instance] };
}
export function modelsForProvider(state, providerInstanceId) {
  return [...(state.discovered?.[providerInstanceId]?.models || [])].sort((a,b)=>a.id.localeCompare(b.id));
}
export function addCascadeEntry(state, task) {
  const first = state.providers[0];
  const entry = { providerInstanceId: first?.instanceId || "", modelId: modelsForProvider(state, first?.instanceId)[0]?.id || "", maxAttempts: 1, cooldownSec: 300, estimatedCostUsd: 0 };
  return setCascade(state, task, [...(state.tasks[task] || []), entry]);
}
export function setCascade(state, task, cascade) { return { ...state, tasks: { ...state.tasks, [task]: cascade } }; }
export function moveEntry(state, task, index, dir) {
  const c = [...(state.tasks[task] || [])]; const j = index + dir;
  if (j < 0 || j >= c.length) return state;
  [c[index], c[j]] = [c[j], c[index]]; return setCascade(state, task, c);
}
export function removeEntry(state, task, index) {
  return setCascade(state, task, (state.tasks[task] || []).filter((_, i) => i !== index));
}
export function updateEntry(state, task, index, patch) {
  const c = (state.tasks[task] || []).map((e, i) => i === index ? { ...e, ...patch } : e);
  // changing provider resets model to first dynamically discovered model of new provider
  if (patch.providerInstanceId) c[index].modelId = modelsForProvider(state, patch.providerInstanceId)[0]?.id || "";
  return setCascade(state, task, c);
}
export function exportConfig(state) {
  const { discovered, ...rest } = state;
  return { version: 1, providers: rest.providers, tasks: rest.tasks, policy: rest.policy };
}

export function updateProvider(state, index, patch) {
  const providers = state.providers.map((p, i) => {
    if (i !== index) return p;
    const next = { ...p, ...patch };
    if (next.definitionId === "ollama-cloud") {
      if (next.accessMethod === "api-key") { next.baseURL = "https://ollama.com/api"; next.envVar = "OLLAMA_API_KEY"; }
      else { next.accessMethod = "local-signin"; next.baseURL = "http://127.0.0.1:11434"; delete next.envVar; }
    }
    return next;
  });
  return { ...state, providers };
}
