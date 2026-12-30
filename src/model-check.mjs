// Model verification, two levels:
//  - recognized: the model is listed by `opencode models` (free)
//  - test: a minimal real prompt through `opencode run` (uses a few tokens, on request only)
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { classifyError, isSessionModel, modelRefFor } from "./core.mjs";
import { opencodeExec } from "./opencode-command.mjs";
import { switchToAccount } from "./accounts.mjs";

// The reference goes through cmd.exe on Windows: allow only characters real model ids use.
const SAFE_REF = /^[A-Za-z0-9~][A-Za-z0-9._~:/@+-]*$/;
const REASONS = {
  quota_or_credits: "credito o quota insufficiente", rate_limit: "limite di richieste raggiunto",
  auth_or_entitlement: "accesso negato o login scaduto", model_unavailable: "modello non disponibile in OpenCode",
  timeout_or_network: "timeout o rete non raggiungibile", provider_overload: "provider sovraccarico o non disponibile",
  concurrency: "troppe richieste in parallelo", context_overflow: "contesto troppo lungo", unknown: "errore del provider",
};
export const SESSION_WARNING = "non è automatico: usa il modello selezionato in OpenCode in quel momento";

/** Runs OpenCode with stdin closed (`opencode run` would otherwise wait for it). Never rejects. */
export function runOpenCode(args, { timeoutMs = 30000, cwd } = {}) {
  return new Promise(resolve => {
    const cmd = opencodeExec(args);
    const child = spawn(cmd.file, cmd.args, { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "", timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      // On Windows the child is cmd.exe: kill its tree, or opencode survives it.
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => child.kill());
      else child.kill();
    }, timeoutMs);
    child.stdout.on("data", d => stdout += d); child.stderr.on("data", d => stderr += d);
    child.on("error", e => { clearTimeout(timer); resolve({ ok: false, stdout, stderr: e.message, timedOut }); });
    child.on("close", code => { clearTimeout(timer); resolve({ ok: code === 0 && !timedOut, stdout, stderr, timedOut }); });
  });
}

export async function listOpenCodeModels({ run = runOpenCode } = {}) {
  const r = await run(["models"], { timeoutMs: 30000 });
  const refs = new Set(String(r.stdout).split(/\r?\n/).map(s => s.trim()).filter(s => /^[^\s/]+\/\S+$/.test(s)));
  return r.ok ? { ok: true, refs } : { ok: false, refs: new Set(), error: r.timedOut ? "timeout" : "comando opencode models non riuscito" };
}

/** One result per distinct provider/model used in the cascades. */
export async function checkConfigModels(config, { mock = false, list, run } = {}) {
  const found = new Map();
  for (const [task, cascade] of Object.entries(config?.tasks || {})) for (const entry of cascade || []) {
    const key = `${entry.providerInstanceId}/${entry.modelId}`;
    if (found.has(key)) { if (!found.get(key).tasks.includes(task)) found.get(key).tasks.push(task); continue; }
    const ref = modelRefFor(config, entry);
    found.set(key, { key, ref: ref ? `${ref.providerID}/${ref.id}` : null, session: isSessionModel(entry), tasks: [task] });
  }
  const items = [...found.values()];
  const listed = mock || !items.some(i => i.ref) ? null : list || await listOpenCodeModels({ run });
  const models = items.map(({ session, ...item }) => {
    if (session) return { ...item, status: "session", message: SESSION_WARNING };
    if (mock || item.ref?.startsWith("mock/")) return { ...item, status: "mock", message: "demo, non verificato" };
    if (!item.ref) return { ...item, status: "unrecognized", message: "provider non valido nella configurazione" };
    if (!listed.ok) return { ...item, status: "unknown", message: `non verificabile: ${listed.error}` };
    return listed.refs.has(item.ref)
      ? { ...item, status: "recognized", message: "riconosciuto da OpenCode, non ancora provato" }
      : { ...item, status: "unrecognized", message: "non presente in opencode models: nome errato o provider non collegato (/connect)" };
  });
  return { models, unrecognized: models.filter(m => m.status === "unrecognized") };
}

export function parseRunOutput({ stdout = "", ok = false, timedOut = false } = {}) {
  const events = String(stdout).split(/\r?\n/).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
  const error = events.find(e => e?.type === "error")?.error;
  if (error || timedOut) {
    const kind = timedOut ? "timeout_or_network" : error.type === "provider.no-route" ? "model_unavailable" : classifyError(error).kind;
    return { ok: false, status: "error", kind, message: REASONS[kind] || REASONS.unknown, detail: String(error?.message || "").slice(0, 300) };
  }
  if (ok && events.some(e => e?.type === "text" && e.part?.text?.trim()))
    return { ok: true, status: "verified", message: "verificato: ha risposto", costUsd: events.reduce((n, e) => n + (e?.part?.cost || 0), 0) };
  return { ok: false, status: "error", kind: "unknown", message: "nessuna risposta dal modello", detail: "" };
}

// The OpenCode service remembers every folder it was used in and `opencode reload`
// fails if one is gone: use one fixed, empty folder and never delete it.
const testDirectory = () => join(homedir(), ".cache", "opencode-multiprovider-orchestrator", "model-test");

/** Real call. `--agent build` keeps this plugin from replacing the model under test. */
export async function testModel(config, entry, { mock = false, run = runOpenCode, switchAccount = switchToAccount, cwd = testDirectory() } = {}) {
  if (isSessionModel(entry)) return { ok: false, status: "session", message: SESSION_WARNING };
  if (mock) return { ok: true, status: "mock", message: "demo, nessuna chiamata reale" };
  const model = modelRefFor(config, entry);
  const ref = model && `${model.providerID}/${model.id}`;
  if (!ref || !SAFE_REF.test(ref)) return { ok: false, status: "error", kind: "model_unavailable", message: "identificativo modello non valido", detail: "" };
  mkdirSync(cwd, { recursive: true });
  const provider = config.providers.find(p => p.instanceId === entry.providerInstanceId);
  try { await switchAccount(provider); }
  catch { return { ok: false, status: "error", kind: "auth_or_entitlement", message: `account "${provider.accountLabel}" non attivabile in OpenCode`, detail: "" }; }
  return { ref, ...parseRunOutput(await run(["run", "--model", ref, "--agent", "build", "--archived", "--format", "json", "Rispondi solo: OK"], { timeoutMs: 60000, cwd })) };
}

const MARKS = { verified: "✓", recognized: "✓", session: "⚠", unknown: "·", mock: "·", unrecognized: "✗", error: "✗" };
export function formatCheck(c) { return `${MARKS[c.status] || "·"} ${c.key}: ${c.message}${c.detail ? ` — ${c.detail}` : ""}`; }
