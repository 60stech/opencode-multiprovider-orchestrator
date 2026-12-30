import { execFile } from "node:child_process";
import { promisify } from "node:util";

// Windows: Node cannot execFile .cmd/.ps1 shims directly (EINVAL since
// CVE-2024-27980 hardening). Route through cmd.exe with fixed argv.
export function opencodeCommand(platform = process.platform) {
  return platform === "win32" ? "opencode.cmd" : "opencode";
}
export function opencodeExec(args, platform = process.platform) {
  if (platform === "win32") return { file: "cmd.exe", args: ["/d", "/s", "/c", "opencode.cmd", ...args] };
  return { file: "opencode", args };
}

/** Applies a saved configuration. Running sessions go on; a failure never undoes the save. */
export async function reloadOpenCode({ run = promisify(execFile) } = {}) {
  const { file, args } = opencodeExec(["reload"]);
  try { await run(file, args, { timeout: 30000, windowsHide: true }); return { ok: true }; }
  catch (e) {
    const line = String(e.stderr || e.message || "").split("\n").map((l) => l.trim()).find(Boolean) || "errore sconosciuto";
    return { ok: false, error: e.killed ? "OpenCode non ha risposto entro 30 secondi" : line.slice(0, 300) };
  }
}
