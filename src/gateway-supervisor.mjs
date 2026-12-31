// Keeps OpenCode running for as long as the API does: starts it when it is missing, notices when
// it closes or comes back at another address, and hands every new connection to `onConnect`.
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const id = (e) => e ? `${e.url} ${e.auth?.password ?? ""}` : "";

export function createSupervisor({ discover, start, onConnect, log = () => {}, intervalMs = 2000, startTimeoutMs = 30_000, maxDelayMs = 60_000 }) {
  let current = null, value = null, misses = 0, failures = 0, timer = null, running = null, closed = false, waiting = [];
  const find = () => Promise.resolve().then(discover).catch(() => undefined);

  async function connect(endpoint) {
    if (!endpoint) {
      log("OpenCode non è attivo: lo avvio");
      await start();
      for (const until = Date.now() + startTimeoutMs; !(endpoint = await find());) {
        if (closed) return;
        if (Date.now() > until) throw new Error("OpenCode non si è avviato in tempo");
        await wait(Math.min(500, intervalMs));
      }
    }
    const next = await onConnect(endpoint);
    if (closed) return next?.close();
    value = next; current = endpoint; misses = failures = 0;
    for (const w of waiting.splice(0)) w.resolve(value);
  }
  const drop = () => { const old = value; value = current = null; old?.close(); };

  const check = () => running ??= look().finally(() => { running = null; schedule(); });
  async function look() {
    clearTimeout(timer);
    try {
      const endpoint = await find();
      if (closed) return;
      if (endpoint && id(endpoint) === id(current)) { misses = 0; return; }
      // One missed answer may be a busy moment; two in a row are not.
      if (!endpoint && current && ++misses < 2) return;
      if (current) { log(endpoint ? "OpenCode è stato riavviato: mi ricollego" : "OpenCode si è chiuso"); drop(); }
      await connect(endpoint);
      if (!closed) log("OpenCode attivo: API di nuovo disponibile");
    } catch (e) {
      failures += 1;
      if (!closed) log(`OpenCode non disponibile: ${e.message}. Riprovo tra ${Math.round(delay() / 1000)} s`);
    }
  }
  const delay = () => failures ? Math.min(maxDelayMs, intervalMs * 2 ** failures) : intervalMs;
  const schedule = () => { if (!closed) timer = setTimeout(check, delay()); };

  return {
    /** The first connection: its failure is the caller's to report. */
    async open() { await connect(await find()); schedule(); },
    /** The live connection; while OpenCode restarts, waits for it. Resolves to null when it takes too long. */
    get(timeoutMs = 45_000) {
      if (value || closed) return Promise.resolve(value);
      return new Promise((resolve) => {
        const w = { resolve: (v) => { clearTimeout(t); resolve(v); } }, t = setTimeout(() => { waiting = waiting.filter((x) => x !== w); resolve(null); }, timeoutMs);
        waiting.push(w);
      });
    },
    /** A request could not reach OpenCode: looks now instead of at the next turn. */
    async recheck() { if (running) return running; misses = 1; return check(); },
    close() { closed = true; clearTimeout(timer); for (const w of waiting.splice(0)) w.resolve(null); drop(); },
  };
}
