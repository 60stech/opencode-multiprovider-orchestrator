// Which group answers a request made to mpo/auto: rules on the user's own words, in Italian and
// English. No model is asked, so it costs nothing and adds no wait. Unclear = Sviluppo.

// Editors wrap what the user typed (Copilot: userRequest, Cline: user_input, task, feedback) in long contexts.
const TYPED = /<(userRequest|user_query|user_input|user_message|task|feedback)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
const TOOL_RESULT = /^\s*\[[\w-]+(?: for [^\n]*)?\] Result:/;

/** What the user typed in a message, without the editor's context, quoted code and tool results. */
function plainText(text) {
  const typed = [...text.matchAll(TYPED)].at(-1);
  return { typed, plain: typed ? typed[3] : TOOL_RESULT.test(text) ? "" : text.replace(/<([\w-]+)\b[^>]*>[\s\S]*?<\/\1>/g, " ") };
}
/** What the user may have written, code and quotes included: each block a client marks as typed, or all the text outside its blocks. */
export function writtenTexts(text) {
  const blocks = [...text.matchAll(TYPED)].map((m) => m[3].replace(/<([\w-]+)\b[^>]*>[\s\S]*?<\/\1>/g, " "));
  return (blocks.length ? blocks.reverse() : [plainText(text).plain]).map((t) => t.replace(/\s+/g, " ").trim());
}
export function typedText(text) {
  const { typed, plain } = plainText(text);
  return { text: plain.replace(/```[\s\S]*?(```|$)/g, " ").replace(/`[^`\n]*`/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000), plan: /mode="plan"/.test(typed?.[2] || "") };
}

const words = (list) => `(?:${list.trim().split(/\s+/).join("|")})`;
const B = "(?<![\\p{L}\\d_-])", E = "(?![\\p{L}\\d_-])";
const re = (body) => new RegExp(body, "iu");
const EDIT = words(`crea creami aggiungi aggiungimi correggi correggilo correggila sistema sistemalo modifica modificalo cambia cambialo implementa scrivi scrivimi riscrivi rinomina elimina
  rimuovi togli sposta aggiorna converti sostituisci completa installa configura esegui lancia genera ottimizza semplifica documenta traduci risolvi sviluppa usa metti
  fix add create write rewrite implement update remove delete rename move change build make replace convert refactor install configure run generate optimize simplify document translate solve develop use put set`);
const EDIT_LATER = words(`creare aggiungere correggere sistemare modificare cambiare implementare scrivere riscrivere rinominare eliminare rimuovere togliere spostare aggiornare convertire sostituire risolvere generare sviluppare refactoring`);
const REVIEW = words(`review revisiona rivedi controlla ricontrolla verifica valuta check verify audit`);
const EXPLAIN = words(`spiega spiegami descrivi descrivimi riassumi riassumimi cerca cercami trova trovami analizza confronta elenca elencami mostra mostrami dimmi leggi
  explain describe summarize summarise search find analyze analyse compare list show tell read investigate`);
const ASK = words(`perché perche come cosa cos'è che quale quali quanto quanti quanta quante dove quando chi c'è esiste
  why how what what's where which when who is are does do did should`);
const DONE = words(`procedi vai fallo falla fai continua ok okay sì si va confermo proceed go continue yes do`);
const POLITE = /^(?:(?:ciao|hey|hi|hello|per favore|perfavore|please|allora|ora|adesso|poi|now|then|puoi|potresti|riesci a|can you|could you|vorrei che|voglio che|i want you to)[\s,!:.]+)+/iu;

const starts = (list) => re(`^${list}${E}`), has = (list) => re(`${B}${list}${E}`);
// "la modifica", "the change": here the word is a thing, not an order.
const NOUN = "(?<!(?:la|una|un|il|lo|questa|questo|ultima|ultimo|della|del|sulla|sul|the|this|that|last|a|an|my|your|each)\\s)";
const R = {
  edit: re(`${B}${NOUN}${EDIT}${E}`), thenEdit: re(`${B}(?:e|ed|poi|quindi|and|then)\\s+(?:poi\\s+|then\\s+)?${EDIT}${E}`), editLater: has(EDIT_LATER),
  startReview: starts(REVIEW), review: re(`${B}(?:${REVIEW}|revisione|code review)${E}`), startExplain: starts(EXPLAIN), explain: has(EXPLAIN),
  ask: starts(ASK), bug: re(`${B}(?:bug|errore|errori|crash|eccezione|non (?:funziona|parte|compila|va)|error|errors|exception|broken|fails|failing|doesn't work|not working)${E}`),
  go: re(`^(?:${DONE}(?:[\\s,.!]+|$))+(?:(?:pure|avanti|così|ahead|on|it|bene)[\\s.!]*)*$`),
};

/** Model for one text, or null when it says nothing about the kind of work ("grazie"). */
export function routeText(raw) {
  const s = raw.replace(POLITE, "").trim();
  if (!s) return null;
  if (R.go.test(s)) return "mpo/coding";
  if (R.thenEdit.test(s)) return "mpo/coding";
  if (R.startReview.test(s)) return "mpo/review";
  if (R.startExplain.test(s)) return "mpo/research";
  if (R.ask.test(s)) return R.bug.test(s) ? "mpo/coding" : "mpo/research";
  if (R.edit.test(s) || R.bug.test(s)) return "mpo/coding";
  if (R.review.test(s)) return "mpo/review";
  if (R.explain.test(s)) return "mpo/research";
  if (R.editLater.test(s)) return "mpo/coding";
  return s.endsWith("?") ? "mpo/research" : null;
}

/** The latest message that says something decides; so a request keeps its group while the client runs its tools. */
export function routeMessages(messages, textOf) {
  for (const m of [...messages].reverse()) {
    if (m.role !== "user") continue;
    const { text, plan } = typedText(textOf(m.content)), model = routeText(text);
    // Cline's Plan mode never changes files.
    if (model) return plan && model === "mpo/coding" ? "mpo/research" : model;
  }
  return "mpo/coding";
}
