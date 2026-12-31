import test from "node:test";
import assert from "node:assert/strict";
import { routeText, typedText } from "../src/gateway-route.mjs";
import { parseRequest } from "../src/gateway.mjs";

const groups = {
  "mpo/coding": ["Crea un file ciao.txt con scritto ciao", "puoi aggiungere un test?", "Per favore, correggi il bug nel login", "perché non funziona il login?", "ok procedi", "sì", "Trova e correggi l'errore", "esegui i test",
    "controlla il file e poi correggi gli errori", "spiegami questa funzione e aggiungi i commenti", "Can you fix the build?", "add a README", "why does the build crash", "vorrei che la pagina avesse un pulsante per creare utenti", "ho un errore in console", "go ahead", "sì, vai pure", "do it"],
  "mpo/research": ["Spiegami come funziona questo progetto", "come posso aggiungere un file?", "Cosa fa questa funzione?", "how do I add a file", "explain how to create a plugin", "Quali librerie usa?", "cerca dove si usa fetch", "il file package.json serve?", "What does this change do?", "ciao, mi dici a cosa serve?"],
  "mpo/review": ["Controlla queste modifiche", "rivedi l'ultima modifica", "review the last change", "Fai una code review del modulo", "puoi verificare? controlla il file utils"],
};
for (const [model, texts] of Object.entries(groups)) test(`mpo/auto → ${model}`, () => {
  assert.deepEqual(texts.filter((t) => routeText(t) !== model).map((t) => `${t} → ${routeText(t)}`), []);
});
test("text that says nothing about the work leaves the group as it was", () => { for (const t of ["grazie", "perfetto", ""]) assert.equal(routeText(t), null); });

const user = (content) => ({ role: "user", content }), auto = (...messages) => parseRequest({ model: "mpo/auto", messages });
test("editors' context, code and tool results do not decide", () => {
  const copilot = "<attachments>fix create review</attachments>\n<context>aggiungi</context>\n<reminderInstructions>edit and create files</reminderInstructions>\n<userRequest>\nSpiegami questo file\n</userRequest>";
  assert.equal(typedText(copilot).text, "Spiegami questo file"); assert.equal(auto(user([{ type: "text", text: copilot }])).target, "mpo/research");
  assert.equal(auto(user('<user_input mode="act">Controlla il modulo</user_input>\n<environment_details>create</environment_details>')).target, "mpo/review");
  assert.equal(auto(user('<user_input mode="plan">Aggiungi il login</user_input>')).target, "mpo/research", "Plan mode changes nothing");
  assert.equal(auto(user("Cosa fa?\n```js\n// fix create error\n```")).target, "mpo/research");
  assert.equal(auto(user("Controlla il file"), { role: "assistant", content: "leggo" }, user("[read_file for 'a.js'] Result:\ncreate fix"), { role: "tool", content: "crea" }).target, "mpo/review");
  assert.equal(auto(user("Spiegami il file"), { role: "assistant", content: "…" }, user("grazie")).target, "mpo/research"); assert.equal(auto(user("xyz")).target, "mpo/coding");
});
test("auto keeps its name for the client and never reaches the files of this computer", () => {
  const r = parseRequest({ model: "mpo/auto", messages: [user("Spiegami")], tools: [{ type: "function", function: { name: "read" } }] }, { local: false });
  assert.deepEqual([r.model, r.target, r.spec.agent, !!r.spec.remote], ["mpo/auto", "mpo/research", "researcher", false]);
  assert.equal(parseRequest({ model: "mpo/review", messages: [user("crea")] }).target, "mpo/review");
});
