// Multi-account: every provider instance may carry accountLabel (the label/ID
// shown by `opencode auth list` / /connect). Before using that instance MPO
// activates it with `opencode auth switch <provider> <account>`, so cascades
// can fall back from account A (quota exhausted) to account B of ANY provider.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { definitionById } from "./core.mjs";
import { opencodeExec } from "./opencode-command.mjs";
const execFileP = promisify(execFile);
export function accountSwitchCommand(instance) {
  const def = definitionById(instance?.definitionId);
  if (!def || !instance?.accountLabel) return null;
  if (def.authType === "none-local" || def.authType === "mock") return null;
  return ["auth", "switch", def.opencodeProviderId, String(instance.accountLabel)];
}
export async function switchToAccount(instance, { execImpl = execFileP, mock = false } = {}) {
  const args = accountSwitchCommand(instance);
  if (!args) return { switched: false };
  if (mock) return { switched: true, mock: true, provider: args[2], account: args[3] };
  const cmd = opencodeExec(args);
  await execImpl(cmd.file, cmd.args, { timeout: 15000, windowsHide: true });
  return { switched: true, provider: args[2], account: args[3] };
}
