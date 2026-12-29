import { Plugin } from "@opencode/plugin";

// Server entrypoint for OpenCode V2.
// The interactive configuration wizard remains the companion `mpo` CLI:
// OpenCode installs this package as a plugin, while `mpo config` writes the
// provider cascades and agent pack after preview/confirmation.
export default Plugin.define({
  id: "60stech.multiprovider-orchestrator",
  async setup(ctx) {
    await ctx.storage.set("loaded", true);
    await ctx.storage.set("version", "0.1.0");
    await ctx.command.transform((editor) => {
      editor.add({
        name: "mpo",
        description: "MultiProvider Orchestrator: configure providers/cascades from a terminal with `mpo config` (CLI/Web choice).",
        async execute() {
          await ctx.storage.set("lastCommandAt", new Date().toISOString());
          throw new Error("MultiProvider Orchestrator è installato. Per configurarlo apri un terminale ed esegui: npx --yes github:60stech/opencode-multiprovider-orchestrator config  (oppure `mpo config` se hai installato la CLI globale).");
        },
      });
    });
  },
});
