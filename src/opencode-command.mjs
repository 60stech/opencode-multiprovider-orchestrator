// Node execFile/spawn on Windows cannot launch npm's extensionless shim or
// opencode.ps1 reliably. The .cmd shim is the executable entrypoint there.
export function opencodeCommand(platform = process.platform) {
  return platform === "win32" ? "opencode.cmd" : "opencode";
}
