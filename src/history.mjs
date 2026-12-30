// History of agents and models of a session family, derived from the messages
// OpenCode already stores: nothing extra is saved, and past sessions work too.

/** sessions: [{ id, parentID?, agent?, running?, messages }]. One row per agent+model stretch, oldest first. */
export function buildHistory(sessions, now = Date.now()) {
  const rows = [];
  for (const session of sessions) {
    let row = null;
    const replies = (session.messages || []).filter(m => m.type === "assistant" && m.time?.created).sort((a, b) => a.time.created - b.time.created);
    replies.forEach((m, i) => {
      const model = m.model ? `${m.model.providerID}/${m.model.id}` : "n/d";
      const agent = m.agent || session.agent || "n/d";
      if (!row || row.agent !== agent || row.model !== model) rows.push(row = { sessionID: session.id, subagent: !!session.parentID, agent, model, startedAt: m.time.created, durationMs: 0, steps: 0, costUsd: 0, running: false, failed: false });
      // Only the last reply can be in progress; an older one without an end was interrupted.
      const running = !m.time.completed && !!session.running && i === replies.length - 1;
      const end = m.time.completed ?? (running ? now : m.time.streamed ?? m.time.created);
      row.durationMs += Math.max(0, end - m.time.created);
      row.steps += 1; row.costUsd += m.cost || 0;
      row.running = running; row.failed = !!m.error;
    });
  }
  return rows.sort((a, b) => a.startedAt - b.startedAt);
}

export function totalsByModel(rows) {
  const totals = new Map();
  for (const r of rows) {
    const t = totals.get(r.model) || { model: r.model, durationMs: 0, steps: 0, costUsd: 0 };
    t.durationMs += r.durationMs; t.steps += r.steps; t.costUsd += r.costUsd; totals.set(r.model, t);
  }
  return [...totals.values()].sort((a, b) => b.durationMs - a.durationMs);
}

export function formatDuration(ms) {
  const sec = Math.max(0, ms) / 1000;
  if (sec < 60) return `${sec.toFixed(1).replace(".", ",")}s`;
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}
