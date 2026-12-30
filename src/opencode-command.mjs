// Windows: Node cannot execFile .cmd/.ps1 shims directly (EINVAL since
// CVE-2024-27980 hardening). Route through cmd.exe with fixed argv.
export function opencodeCommand(platform = process.platform) {
  return platform === "win32" ? "opencode.cmd" : "opencode";
}
export function opencodeExec(args, platform = process.platform) {
  if (platform === "win32") return { file: "cmd.exe", args: ["/d", "/s", "/c", "opencode.cmd", ...args] };
  return { file: "opencode", args };
}
