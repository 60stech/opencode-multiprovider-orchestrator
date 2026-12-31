// What a client's request is made of, for the `mpo api` log: sizes and tool names only, never the content.
export const compact = (n) => n >= 999_500 ? `${(n / 1e6).toFixed(1).replace(".", ",").replace(",0", "")}M` : n >= 950 ? `${(n / 1000).toFixed(n < 9950 ? 1 : 0).replace(".", ",").replace(",0", "")}k` : String(Math.round(n));

/** Characters of each part, and the tools from the heaviest. */
export function measure(messages, tools, textOf) {
  const parts = { istruzioni: 0, strumenti: 0, conversazione: 0, "risultati strumenti": 0 };
  for (const m of messages) {
    const key = m.role === "system" || m.role === "developer" ? "istruzioni" : m.role === "tool" ? "risultati strumenti" : "conversazione";
    parts[key] += textOf(m.content).length + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0);
  }
  const heavy = tools.map((t) => ({ name: t.function.name, size: JSON.stringify(t.function).length })).sort((a, b) => b.size - a.size);
  parts.strumenti = heavy.reduce((sum, t) => sum + t.size, 0);
  return { parts, heavy };
}

/** Tokens per character: the provider's own count spread on the text, or 4 characters per token without it. */
export function rateOf({ parts }, promptTokens) {
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return total && promptTokens > 0 ? promptTokens / total : 0.25;
}

/** The input tokens counted by the provider, split by the size of each part. */
export function describe(size, promptTokens) {
  const { parts, heavy } = size, rate = rateOf(size, promptTokens);
  if (!Object.values(parts).some(Boolean)) return "";
  return "~ " + Object.entries(parts).filter(([, v]) => v).map(([name, v]) => `${name} ${compact(v * rate)}${name === "strumenti" ? ` (${heavy.length})` : ""}`).join(" · ");
}

/** Said only when the client's set of tools changes. */
export function heaviest(size, promptTokens, count = 5) {
  const { heavy } = size, rate = rateOf(size, promptTokens);
  return heavy.length ? `strumenti più pesanti: ${heavy.slice(0, count).map((t) => `${t.name} ${compact(t.size * rate)}`).join(", ")}` : "";
}
