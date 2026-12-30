#!/usr/bin/env python3
"""Generate the Italian beginner PDF guide and guide thumbnail (no Vera)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import textwrap

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "guida-multiprovider-orchestrator.pdf"
THUMB = ROOT / "docs" / "images" / "miniatura-guida-mpo.png"
W, H = 1240, 1754
BG = (8, 12, 28); CARD = (17, 25, 52); TEXT = (238, 244, 255); MUTED = (178, 193, 220)
CYAN = (35, 211, 238); FUCHSIA = (232, 72, 199); GREEN = (74, 222, 128); AMBER = (251, 191, 36)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"

def font(size, bold=False, mono=False):
    return ImageFont.truetype(MONO if mono else BOLD if bold else FONT, size)

class Page:
    def __init__(self, title, kicker="MultiProvider Orchestrator · plugin per OpenCode"):
        self.im = Image.new("RGB", (W, H), BG)
        self.d = ImageDraw.Draw(self.im)
        self.y = 72
        self.d.text((72, self.y), kicker, font=font(25, True), fill=CYAN); self.y += 48
        self.wrap(title, 54, TEXT, True, 24); self.y += 18
        self.d.line((72, self.y, W-72, self.y), fill=FUCHSIA, width=5); self.y += 42
    def wrap(self, text, size=31, color=TEXT, bold=False, chars=58, gap=12):
        for para in str(text).split("\n"):
            if not para:
                self.y += gap; continue
            for line in textwrap.wrap(para, width=chars):
                self.d.text((72, self.y), line, font=font(size, bold), fill=color)
                self.y += int(size*1.32)
            self.y += gap
        assert self.y < H-110, f"overflow {self.y}"
    def h(self, text): self.y += 10; self.wrap(text, 38, CYAN, True, 46, 14)
    def p(self, text): self.wrap(text, 31, TEXT, False, 58, 14)
    def muted(self, text): self.wrap(text, 28, MUTED, False, 62, 12)
    def bullets(self, items):
        for item in items:
            lines = textwrap.wrap(item, width=54)
            self.d.text((72, self.y), "•", font=font(32, True), fill=FUCHSIA)
            for i, line in enumerate(lines):
                self.d.text((112, self.y), line, font=font(30), fill=TEXT); self.y += 40
            self.y += 8
        assert self.y < H-110
    def code(self, lines):
        if isinstance(lines, str): lines = lines.strip("\n").split("\n")
        wrapped=[]
        for line in lines:
            while len(line) > 64:
                cut = line.rfind('/', 0, 64)
                if cut < 30: cut = line.rfind(' ', 0, 64)
                wrapped.append(line[:cut+1])
                line = '  ' + line[cut+1:]
            wrapped.append(line)
        lines=wrapped
        box_h = 34 + len(lines)*42
        self.d.rounded_rectangle((72, self.y, W-72, self.y+box_h), 22, fill=(3,7,18), outline=CYAN, width=3)
        y = self.y + 20
        for line in lines:
            self.d.text((98, y), line, font=font(27, mono=True), fill=GREEN); y += 42
        self.y += box_h + 30
        assert self.y < H-110
    def callout(self, title, text, color=AMBER):
        start=self.y; self.y += 24
        self.d.text((104, self.y), title, font=font(32, True), fill=color); self.y += 50
        for line in textwrap.wrap(text, width=54):
            self.d.text((104, self.y), line, font=font(29), fill=TEXT); self.y += 39
        self.y += 24
        self.d.rounded_rectangle((72, start, W-72, self.y), 22, outline=color, width=3)
        self.y += 30
        assert self.y < H-110
    def image(self, rel, caption=None, max_h=560):
        im = Image.open(ROOT/rel).convert("RGB")
        scale = min((W-144)/im.width, max_h/im.height)
        im = im.resize((int(im.width*scale), int(im.height*scale)))
        x=(W-im.width)//2
        self.im.paste(im,(x,self.y)); self.y += im.height + 18
        if caption: self.muted(caption)
        assert self.y < H-110

pages=[]
# 1 cover / install first
p=Page("Un agente si ferma?\nIl lavoro continua.")
p.image("docs/images/social-commenta-mpo.png", max_h=600)
p.h("Installa il plugin da OpenCode")
p.code(["opencode plugin add @60stech/opencode-multiprovider-orchestrator","opencode plugin list","opencode reload"])
p.p("Poi configura provider e cascate: il comando chiede CLI o Web.")
p.code("npx @60stech/opencode-multiprovider-orchestrator config")
pages.append(p)
#2 install details
p=Page("Installazione passo passo")
p.h("Prima di iniziare")
p.bullets(["OpenCode V2 installato e funzionante.","Node.js 20 o superiore.","Almeno un provider: piano mensile, OAuth, API key oppure modello locale.","Un progetto di prova per il primo test."])
p.h("1. Installa da OpenCode")
p.code("opencode plugin add @60stech/opencode-multiprovider-orchestrator")
p.p("OpenCode scarica il pacchetto npm scoped @60stech e aggiunge il plugin alla config globale. Finché la pubblicazione npm beta non è live/verificata, usa alternativa GitHub: opencode plugin add github:60stech/opencode-multiprovider-orchestrator")
p.h("2. Verifica e ricarica")
p.code(["opencode plugin list","opencode reload"])
p.p("Il plugin deve comparire nella lista. Se non lo vedi, riapri OpenCode o esegui opencode service restart.")
p.h("3. Configura")
p.code("npx @60stech/opencode-multiprovider-orchestrator config")
p.p("Scegli 1 CLI o 2 Web. Con CLI globale installata: mpo config")
pages.append(p)
#3 manual/remove/reliability
p=Page("Alternative, rimozione e sicurezza")
p.h("Configurazione manuale")
p.p("In opencode.jsonc globale o di progetto:")
p.code(['{','  "$schema": "https://opencode.ai/config.json",','  "plugins": ["@60stech/opencode-multiprovider-orchestrator"]','}'])
p.h("Rimozione")
p.code(["opencode plugin remove @60stech/opencode-multiprovider-orchestrator","opencode plugin list","opencode reload"])
p.h("Verifica di affidabilità prima dell'uso reale")
p.bullets(["Leggi file sciolti: bin/, src/, public/, agent-pack/.","Controlla strumenti/permessi: Node, OpenCode, Ollama.","Download/script esterni: comandi mostrati, consenso richiesto.","Prova in un progetto separato con --dry-run o --mock.","Export JSON senza password, token o API key."])
p.callout("Regola semplice", "Nessuna credenziale viene chiesta o salvata dal plugin. Login e chiavi restano in OpenCode, nel provider o nelle variabili ambiente.")
pages.append(p)
#4 config choice
p=Page("Configurazione: CLI o Web?")
p.code("mpo config")
p.p("Invio sceglie CLI. Puoi saltare la domanda con mpo config --cli oppure mpo config --web.")
p.image("guide-images/cli-07-config-scelta-cli-web.png", "CLI: domande brevi, proposte consigliate, Invio per accettare.", 300)
p.image("guide-images/web-01-scelta-web-url-locale.png", "Web: server solo locale su 127.0.0.1, nessuna installazione specifica.", 300)
p.bullets(["CLI: più veloce, guidata, ideale al primo setup.","Web: più visiva per dropdown modelli e cascate da riordinare.","Entrambe scrivono la stessa configurazione senza credenziali."])
pages.append(p)
#5 providers
p=Page("Provider: piani, API e locale")
p.p("Puoi configurare uno o più provider insieme. Ogni provider dichiara tipo di accesso, piano e modelli disponibili.")
p.bullets([
"Copilot: OAuth in OpenCode con /connect.",
"ChatGPT Plus/Pro: OAuth in OpenCode.",
"Claude Agent: provider integrato OpenCode.",
"Ollama Pro/Max/Team: piano mensile con crediti inclusi.",
"OpenCode Go: piano OpenCode.",
"API key: Anthropic, OpenAI, Gemini, OpenRouter, custom.",
"Locale senza chiave: Ollama locale, LM Studio, vLLM."])
p.callout("Modelli dinamici", "Il dropdown si popola dai modelli reali del provider/account. Niente lista hardcodata; discovery fallita = errore chiaro, nessun mock silenzioso.")
p.image("guide-images/web-03-dropdown-provider-modelli.png", "Esempio con modelli mock dichiarati.", 340)
pages.append(p)
#6 Copilot Claude
p=Page("Copilot e Claude Agent")
p.h("GitHub Copilot")
p.bullets(["Apri OpenCode e usa /connect → GitHub Copilot.","Completa il device flow nel browser.","Usa /models per vedere i modelli del tuo piano/account.","Nel wizard scegli Copilot: i modelli vengono letti dall'account."])
p.p("I modelli disponibili dipendono da piano, policy organizzazione e abilitazioni GitHub. L'uso consuma i crediti/limiti del piano Copilot.")
p.h("Claude Agent integrato OpenCode")
p.bullets(["Non è un plugin Anthropic da scaricare.","Il wizard verifica versione OpenCode e provider claude-agent.","Se manca, propone aggiornamento OpenCode con consenso esplicito.","Se manca il prerequisito locale/login, propone installazione guidata.","Login sempre dell'utente nel browser: claude auth login.","Collegamento: opencode auth login claude-agent oppure /connect → Claude Agent."])
p.image("guide-images/cli-08-claude-agent-integrato.png", max_h=260)
pages.append(p)
#7 Ollama
p=Page("Ollama Pro: piano mensile")
p.callout("Concetto chiave", "Ollama Pro/Max/Team è un piano mensile con crediti inclusi. L'API key non è un piano separato: è solo un metodo di accesso diretto allo stesso account e agli stessi crediti.")
p.h("Metodo consigliato: signin locale")
p.code(["ollama signin","ollama pull <modello>:cloud"])
p.bullets(["Installi Ollama sul PC una volta.","Fai signin una volta: resta tra sessioni OpenCode diverse sullo stesso PC/utente.","I modelli :cloud girano sui server Ollama e consumano crediti del piano.","Nessuna API key creata o inviata dal plugin."])
p.h("Metodo diretto senza Ollama locale")
p.p("Crea una API key dal tuo account Ollama e mettila solo in variabile ambiente OLLAMA_API_KEY. Il plugin chiama https://ollama.com/api. Consumo: stesso prezzo per token e stessi crediti del piano; cambia solo l'accesso.")
p.h("Ollama locale")
p.p("Modelli senza :cloud girano sul tuo PC: nessun credito cloud, ma servono RAM/VRAM e velocità adeguate.")
pages.append(p)
#8 cascades
p=Page("Cascate per task")
p.p("Per ogni tipo di lavoro ordini provider e modello dal primo tentativo ai fallback.")
p.code(["implementation:","  1. Copilot / modello versatile","  2. Ollama Pro / modello cloud","  3. Ollama locale / modello locale","","review:","  1. Provider diverso dal coder","  2. Fallback indipendente"])
p.image("guide-images/web-04-cascata-task-fallback.png", "Riordina le righe con frecce su/giù; elimina quelle che non servono.", 360)
p.bullets(["Planner: ragionamento e piano.","Coder: implementazione.","Debugger: errori e test rossi.","Reviewer: controllo indipendente, provider diverso dal coder.","Researcher/tester/docs: ricerca, test, documentazione."])
pages.append(p)
#9 fallback
p=Page("Fallback quando un provider si ferma")
p.p("Il runtime passa al successivo elemento della cascata quando l'errore è recuperabile.")
p.bullets(["429: rate limit o troppi richieste.","402/quota/crediti esauriti.","Timeout, overload, concorrenza piena.","Errori temporanei 5xx del provider."])
p.h("Protezioni")
p.bullets(["Cooldown: il provider in limite viene saltato per un periodo.","Budget per task: niente escalation costosa silenziosa.","Max fallback: limite duro ai tentativi.","Reviewer diverso dal coder.","Report con provider, errore, costo stimato e motivo escalation."])
p.callout("Contesto pieno", "Se l'errore è context overflow, cambiare provider non basta: serve compaction o un modello con contesto più grande.")
p.image("guide-images/web-06-dashboard-stato-fallback.png", "Dashboard locale, dati mock.", 240)
pages.append(p)
#10 commands
p=Page("Comandi utili")
p.code(["mpo setup     # primo setup guidato","mpo config    # scelta CLI/Web","mpo doctor    # controlli configurazione","mpo test      # test fallback simulato","mpo rollback  # ripristina backup"])
p.p("Se non hai la CLI globale, sostituisci mpo con:")
p.code("npx @60stech/opencode-multiprovider-orchestrator <comando>")
p.h("Uso quotidiano")
p.bullets(["Nel progetto apri OpenCode normalmente: opencode.","Controlla plugin: opencode plugin list.","Dopo modifiche config: opencode reload.","Se qualcosa non torna: mpo doctor, poi mpo rollback."])
p.image("guide-images/cli-06-doctor-test-opencode.png", max_h=260)
pages.append(p)
#11 example
p=Page("Esempio completo")
p.h("Scenario")
p.p("Hai Copilot Pro e Ollama Pro. Vuoi implementare una feature senza fermarti se Copilot raggiunge un limite.")
p.bullets(["Installi plugin da OpenCode e verifichi con plugin list.","Esegui config e scegli CLI.","Seleziona Copilot Pro e Ollama Pro piano mensile.","Per Ollama scegli signin locale consigliato.","Discovery: scegli i modelli reali dai dropdown.","Preset Bilanciato, budget task prudente.","Cascata implementation: Copilot → Ollama Pro → locale.","Review: provider diverso dal coder.","Anteprima/diff, conferma, backup automatico.","mpo doctor e mpo test prima del progetto vero."])
p.callout("Risultato atteso", "Se il primo provider restituisce 429/quota, il runtime registra cooldown e prova il fallback successivo, poi sintetizza risultato e report. Nella beta questo è testato nel runtime esterno con mock; va verificato nella tua sessione OpenCode reale.")
pages.append(p)
#12 limits checklist
p=Page("Limiti onesti e checklist")
p.h("Cosa è reale, cosa è mock")
p.bullets(["Reale: entrypoint plugin OpenCode V2, wizard CLI/Web, discovery implementata, validazione config senza credenziali, backup/rollback.","Test automatici: mock/locali, inclusi fallback 429 simulato e installer mock.","Da verificare sul campo: installazione npm/GitHub nella tua versione OpenCode, discovery con i tuoi account, fallback dentro sessione OpenCode reale.","Costi/crediti: stime finché non collegati a usage reale; se il dato non c'è, deve comparire n/d."])
p.h("Checklist primo test sicuro")
p.bullets(["Progetto separato, non produzione.","Provider collegati con /connect o signin ufficiale.","Nessuna chiave incollata nel plugin.","Diff letto prima della conferma.","Doctor/test eseguiti.","Rollback provato o backup individuato."])
p.callout("Termini e piani", "Usa solo account, piani e API secondo le regole dei provider. Niente account multipli per aggirare limiti, niente token riusati, niente bypass.")
p.muted("MultiProvider Orchestrator by 60s Tech · 60stech.it · Guida v0.1.1 beta · 30/12/2026")
pages.append(p)

for i,p in enumerate(pages,1):
    p.d.text((W-150,H-72), f"{i}/{len(pages)}", font=font(26,True), fill=MUTED)
    p.d.text((72,H-72), "60s Tech", font=font(26,True), fill=MUTED)
pages[0].im.save(OUT, "PDF", resolution=150, save_all=True, append_images=[p.im for p in pages[1:]], title="Guida MultiProvider Orchestrator", author="60s Tech")

# Thumbnail: simple icon, no Vera, approval required before site publication
im=Image.new("RGB",(1200,675),BG); d=ImageDraw.Draw(im)
for x in range(0,1200,80): d.line((x,0,x-220,675),fill=(20,35,78),width=2)
cx,cy=300,338
nodes=[(150,150),(450,150),(150,525),(450,525)]
for x,y in nodes:
    d.line((cx,cy,x,y),fill=CYAN,width=8)
    d.ellipse((x-62,y-62,x+62,y+62),fill=CARD,outline=FUCHSIA,width=6)
    d.text((x-24,y-28),"</>",font=font(42,True,True),fill=TEXT)
d.ellipse((cx-105,cy-105,cx+105,cy+105),fill=(10,20,48),outline=CYAN,width=8)
d.text((cx-58,cy-34),"MPO",font=font(58,True),fill=TEXT)
d.text((590,120),"PLUGIN",font=font(64,True),fill=TEXT)
d.text((590,195),"OPENCODE",font=font(64,True),fill=CYAN)
d.text((590,300),"Fallback ai limiti",font=font(44,True),fill=FUCHSIA)
d.text((590,370),"Provider in cascata",font=font(38),fill=TEXT)
d.rounded_rectangle((590,465,1085,555),45,fill=FUCHSIA)
d.text((650,488),"GUIDA GRATIS",font=font(40,True),fill=(8,12,28))
THUMB.parent.mkdir(parents=True,exist_ok=True)
im.save(THUMB,optimize=True)
print(OUT, len(pages), "pages")
print(THUMB)
