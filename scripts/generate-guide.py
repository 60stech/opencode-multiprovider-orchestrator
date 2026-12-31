#!/usr/bin/env python3
"""Generate the Italian beginner PDF guide and guide thumbnail (no Vera)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json
import textwrap

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "guida-multiprovider-orchestrator.pdf"
THUMB = ROOT / "docs" / "images" / "miniatura-guida-mpo.png"
W, H = 1240, 1754
BG = (8, 12, 28); CARD = (17, 25, 52); TEXT = (238, 244, 255); MUTED = (178, 193, 220)
CYAN = (35, 211, 238); FUCHSIA = (232, 72, 199); GREEN = (74, 222, 128); AMBER = (251, 191, 36)
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]

def font_dir():
    """DejaVu: system fonts on Linux, the copy shipped with matplotlib elsewhere."""
    system = Path("/usr/share/fonts/truetype/dejavu")
    if (system / "DejaVuSans.ttf").exists(): return system
    try: import matplotlib
    except ImportError: raise SystemExit("Font DejaVu non trovati: installa matplotlib (pip install matplotlib)")
    return Path(matplotlib.get_data_path()) / "fonts" / "ttf"
FONTS = font_dir()
FONT, BOLD, MONO = (str(FONTS / f"{name}.ttf") for name in ("DejaVuSans", "DejaVuSans-Bold", "DejaVuSansMono"))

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
p.code(["opencode plugin add @60stech/opencode-multiprovider-orchestrator","opencode reload","opencode plugin list"])
p.p("Poi configura provider e modelli: il comando chiede CLI o Web.")
p.code("npx @60stech/opencode-multiprovider-orchestrator config")
pages.append(p)
#2 install details
p=Page("Installazione passo passo")
p.h("Prima di iniziare")
p.bullets(["OpenCode V2 installato e funzionante.","Node.js 20 o superiore.","Almeno un provider: piano mensile, OAuth, API key oppure modello locale.","Un progetto di prova per il primo test."])
p.h("1. Installa da OpenCode")
p.code("opencode plugin add @60stech/opencode-multiprovider-orchestrator")
p.p("OpenCode scarica il pacchetto npm scoped @60stech e aggiunge il plugin alla config globale. Alternativa GitHub: opencode plugin add github:60stech/opencode-multiprovider-orchestrator")
p.h("2. Ricarica, poi verifica")
p.code(["opencode reload","opencode plugin list"])
p.p("Senza reload, plugin list può risultare vuoto anche se installazione è riuscita.")
p.h("3. Configura")
p.code("npx @60stech/opencode-multiprovider-orchestrator config")
p.p("Scegli 1 CLI o 2 Web. Dopo il salvataggio OpenCode si ricarica da solo. Windows: se PowerShell blocca opencode.ps1, usa opencode.cmd.")
pages.append(p)
#3 manual/remove/reliability
p=Page("Alternative, rimozione e sicurezza")
p.h("Configurazione manuale")
p.p("In opencode.jsonc globale o di progetto:")
p.code(['{','  "$schema": "https://opencode.ai/config.json",','  "plugins": ["@60stech/opencode-multiprovider-orchestrator"]','}'])
p.h("Aggiornamenti e rimozione")
p.code(["opencode plugin update @60stech/opencode-multiprovider-orchestrator","opencode reload","opencode plugin list"])
p.p(f"Versione precisa: plugin add ...@{VERSION}. Rimozione: plugin remove @60stech/opencode-multiprovider-orchestrator, poi reload/list.")
p.h("Verifica di affidabilità prima dell'uso reale")
p.bullets(["Leggi file sciolti e permessi.","Prova separata con --dry-run/--mock.","Export JSON senza credenziali."])
p.callout("Regola semplice", "Già connesso in OpenCode: nessuna chiave chiesta. Altrimenti chiave in variabile utente Windows o credentials.env 0600 Linux/macOS, mai config/log.")
pages.append(p)
#4 config choice
p=Page("Configurazione: CLI o Web?")
p.code("mpo config")
p.p("Invio sceglie CLI. Puoi saltare la domanda con mpo config --cli oppure mpo config --web.")
p.image("guide-images/cli-07-config-scelta-cli-web.png", "CLI: domande brevi, proposte consigliate, Invio per accettare.", 300)
p.image("guide-images/web-01-scelta-web-url-locale.png", "Web: server solo locale su 127.0.0.1, nessuna installazione specifica.", 300)
p.bullets(["CLI: più veloce, guidata, ideale al primo setup.","Web: più visiva, con i gruppi, i modelli suggeriti e i crediti dei provider.","Entrambe salvano la stessa configurazione, senza credenziali, e ricaricano OpenCode da sole.","Globale: vale per tutti i progetti. Con --project ne personalizzi uno, che non usa più quella globale."])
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
p.callout("Modelli dinamici", "Dropdown dai modelli reali account, con prezzo in ingresso e uscita per 1M token, costo stimato, qualità e (*) sul consigliato. Se un dato non è pubblicato vedi n/d.")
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
#8 groups
p=Page("Quattro gruppi, quattro catene")
p.p("Ogni gruppo ha un agente e una catena di modelli: il primo lavora, gli altri subentrano se si ferma.")
p.bullets([
"Coordinamento (orchestrator): capisce, delega, riassume.",
"Analisi (researcher): ricerca e piani, sola lettura.",
"Sviluppo (coder): codice, errori, test, documentazione.",
"Revisione (reviewer): controllo con un altro provider."])
p.image("guide-images/web-08-gruppi-e-suggerimenti.png", "Pagina Web: gruppi, modelli suggeriti e catena.", 430)
p.callout("Perché pochi agenti", "Ogni delega apre un contesto nuovo, circa 16.000 token nelle nostre prove. Se un lavoro merita un modello suo, usa Personalizza un task.")
pages.append(p)
#9 benchmarks and prices
p=Page("Qualità e costi: come sceglie MPO")
p.p("I modelli e i prezzi cambiano spesso. MPO rilegge i dati pubblici e propone il miglior compromesso per spendere meno.")
p.h("Che cosa controlla")
p.bullets([
"Qualità: indici Artificial Analysis pubblicati da OpenRouter. 100 è il modello migliore di oggi.",
"Se l'indice manca: stima dai voti di Design Arena, con il segno ~. Se manca tutto: n/d, e il modello vale poco.",
"Costi: prezzi di Models.dev e dei provider, per token in ingresso e in uscita.",
"Disponibilità: solo modelli che OpenCode riconosce."])
p.h("Ogni quanto")
p.p("Ogni 24 ore con OpenCode aperto, e quando apri la configurazione. Se trova un modello nettamente migliore allo stesso costo, o meno caro a pari qualità, vedi un avviso:")
p.code(["MPO: modelli più convenienti","Sviluppo: modello B invece di modello A","(qualità 52 → 58, costo stimato -40%)"])
p.callout("Decidi sempre tu", "È solo un avviso, mostrato una volta: i modelli salvati non cambiano. Senza prezzo o punteggio, come per Copilot auto, non c'è confronto.")
pages.append(p)
#10 from scores to suggestions
p=Page("Dai punteggi al suggerimento")
p.h("Come sceglie")
p.bullets([
"Stima il costo di un lavoro tipico del gruppo e lo confronta con la qualità.",
"Il cursore Prezzo / Qualità decide quanto conta ciascuno; al centro contano circa metà e metà.",
"Prende il migliore di ogni provider, poi gli altri. Così nessun provider resta fuori, se chiedi abbastanza modelli."])
p.h("Che cosa devi fare")
p.bullets([
"Indica quanti modelli vuoi per gruppo, da 1 a 10.",
"Sposta il cursore verso Prezzo per spendere meno.",
"Premi Suggerisci per tutti e controlla l'elenco.",
"Premi Prova modello sul primo di ogni gruppo.",
"Salva: OpenCode si ricarica da solo."])
p.callout("Gratis non vuol dire sempre disponibile", "I modelli gratuiti hanno limiti di richieste e possono essere sovraccarichi. Tieni in catena anche un modello a basso costo.")
p.p("Dopo qualche giorno di lavoro, /mpo costs mostra quanto avresti speso con gli altri modelli configurati.")
pages.append(p)
#11 example of suggestions
p=Page("Esempio di suggerimenti")
p.p("Tre modelli per gruppo, con Github Copilot, Ollama piano mensile e Ollama locale.")
p.image("guide-images/web-09-modelli-suggeriti.png", "Valori dimostrativi: i tuoi dipendono da account e giorno.", 616)
p.h("Come leggerlo")
p.bullets(["Il primo modello lavora, gli altri subentrano se si ferma.","Prezzo: dollari per 1M di token in ingresso.","~ qualità stimata; n/d nessun punteggio pubblicato.","Revisione parte da un provider diverso da Sviluppo."])
p.callout("Prima di salvare", "Se un modello non ti convince cambialo a mano, poi usa Prova modello.")
pages.append(p)
#12 daily use
p=Page("Uso quotidiano in OpenCode")
p.p("Ogni sessione parte con MPO spento: lo attivi quando serve.")
p.code(["/mpo on         # attiva l'orchestrazione","/mpo off        # torna ad agente e modello di prima","/mpo            # mostra lo stato","/mpo usage      # limiti e token usati, 30 giorni","/mpo usage session # solo questa sessione","/mpo costs      # spesa a confronto con altri modelli","/mpo version    # versione e aggiornamenti","/mpo models     # fallback suggeriti per gruppo","/mpo tips       # token sprecati in questa sessione"])
p.h("Che cosa vedi mentre lavora")
p.bullets(["Sotto il prompt: agenti in esecuzione, modello e durata.","Barra laterale: cronologia, tempi per modello e cambi di modello con il motivo."])
p.p("Crediti: una riga per account, se il provider li comunica.")
p.code(["● OpenRouter ░░░░ 0% 0/1000 ↻ 7h","● Copilot    █░░░ 7% 14/200 ↻ 31h","○ OpenCode   limite n/d"])
p.p("Verde fino al 70%, poi giallo; arancione dal 90% con un avviso; rosso al 100%.")
p.muted("Crediti dal provider, token da OpenCode, confronti di spesa stimati ai prezzi pubblicati.")
pages.append(p)
#13 fallback
p=Page("Fallback quando un provider si ferma")
p.p("Se il modello di un agente MPO fallisce, la stessa richiesta continua con il successivo della catena. Non devi riscriverla.")
p.h("Quando scatta")
p.bullets(["Troppe richieste (429).","Crediti o quota esauriti (402).","Accesso non valido o modello non disponibile.","Errore del provider o nessuna risposta."])
p.h("Come si comporta")
p.bullets(["Il modello fallito riposa 5 minuti, poi torna primo.","Per ogni modello scegli quanti tentativi fare.","Un avviso dice quale modello è cambiato e perché.","In fondo resta il modello scelto in OpenCode."])
p.callout("Quando non scatta", "Contenuto rifiutato, richiesta non valida o contesto pieno: di solito cambiare modello non basta. Vale solo per gli agenti MPO, non per una sessione con MPO spento.")
p.image("guide-images/web-06-dashboard-stato-fallback.png", "In OpenCode: modelli al lavoro, crediti e cambi.", 270)
pages.append(p)
#14 commands
p=Page("Comandi da terminale")
p.code(["mpo setup     # primo setup guidato","mpo config    # scelta CLI/Web","mpo doctor    # controlla configurazione e modelli","mpo test      # test fallback simulato","mpo api       # usa MPO da VS Code e altri client","mpo rollback  # ripristina backup"])
p.p("Se non hai la CLI globale, sostituisci mpo con:")
p.code("npx @60stech/opencode-multiprovider-orchestrator <comando>")
p.h("Uso quotidiano")
p.bullets(["Nel progetto apri OpenCode normalmente: opencode.","Controlla plugin: opencode plugin list.","Dopo il salvataggio OpenCode si ricarica da solo.","Prova reale dei modelli: mpo doctor --test-models (consuma pochi token).","Se qualcosa non torna: mpo doctor, poi mpo rollback."])
p.image("guide-images/cli-06-doctor-test-opencode.png", max_h=260)
pages.append(p)
#15 several accounts
p=Page("Più account dello stesso provider")
p.p("Se in OpenCode colleghi due account dello stesso provider, per esempio Copilot, MPO li mostra entrambi con i rispettivi crediti.")
p.h("Account automatico")
p.bullets([
"Nella pagina Web il provider ha la casella Account automatico, già attiva.",
"Nei task scegli il provider una volta sola.",
"MPO usa prima l'account attivo e, se si ferma, passa all'altro.",
"Se togli la spunta, scegli tu l'account in ogni riga."])
p.p("Il passaggio da un account all'altro parte solo dopo la tua conferma, che la pagina chiede al salvataggio. Per ritirarla premi Non passare ad altri account e salva.")
p.callout("Leggi le condizioni del provider", "Alcuni provider vietano di usare più account per superare i limiti: rischi la sospensione degli account. La scelta e la responsabilità sono tue.")
p.h("Nella barra di stato")
p.p("Una riga per account. Se ne colleghi, rinomini o togli uno, le righe si aggiornano da sole.")
p.muted("L'account attivo vale per tutte le sessioni di OpenCode, anche quelle con MPO spento.")
pages.append(p)
#16 api
p=Page("VS Code in modalità API")
p.p("VS Code usa i modelli scelti da MPO, con catene e fallback. I file li modifica l'editor, sul PC dove lavori.")
p.h("1. Avvia l'API")
p.code(["mpo api                        # stesso PC","mpo api --host <IP-Tailscale>  # altri PC, con Tailscale","mpo api --host <IP-LAN>        # altri PC, senza Tailscale"])
p.bullets([
"IP-Tailscale: tailscale ip -4. IP-LAN: ipconfig (Linux: hostname -I).",
"Al primo avvio compare la chiave API: copiala, non viene più mostrata. Nuova chiave: mpo api key.",
"Lascia aperto il terminale: se OpenCode si chiude, l'API lo riavvia.",
"Serve MPO 0.1.31 o successivo."])
p.h("2. Scegli il modello")
p.bullets([
"mpo/auto: consigliato, MPO sceglie il gruppo a ogni richiesta.",
"mpo/coding, mpo/research, mpo/review: sempre Sviluppo, Analisi o Revisione.",
"mpo/agent: OpenCode completo. Lavora sui file del PC di MPO e risponde solo a quel PC."])
p.callout("Con o senza Tailscale", "Con Tailscale il traffico è cifrato e funziona anche fuori casa. Senza, non è cifrato: solo in una rete fidata, mai aperta su Internet.")
pages.append(p)
#17 copilot and cline
p=Page("VS Code: Copilot e Cline")
p.h("Copilot")
p.bullets([
"Ctrl+Shift+P, poi Chat: Manage Language Models.",
"Add Models, Custom Endpoint, tipo Chat Completions.",
"Inserisci la chiave MPO e compila il modello:"])
p.code(['"id": "mpo/auto",','"name": "MPO Auto",','"url": "http://<IP>:4318/v1/chat/completions",','"toolCalling": true,','"vision": false,','"maxInputTokens": 128000,','"maxOutputTokens": 16000'])
p.p("Salva e scegli MPO Auto nella chat. Lo stesso indirizzo vale per chat e modalità Agent.")
p.h("Cline")
p.code(["API Provider  OpenAI Compatible","Base URL      http://<IP>:4318/v1","API Key       la chiave MPO","Model ID      mpo/auto"])
p.p("<IP> è 127.0.0.1 sullo stesso PC, altrimenti quello usato con --host. Su ogni PC inserisci di nuovo la chiave.")
p.muted("Provato con VS Code 1.151. Per i suggerimenti mentre scrivi serve Continue: vedi le pagine 19 e 20.")
pages.append(p)
#18 daily use in VS Code
p=Page("VS Code: prova, costi e problemi")
p.h("Prova")
p.code(["Spiegami questa cartella       → mpo/research","Crea ciao.txt con scritto ciao → mpo/coding","Controlla il file ciao.txt     → mpo/review"])
p.p("La scelta compare nel terminale dell'API.")
p.h("Costi e crediti dalla chat")
p.code(["mpo costs   # costi per gruppo e modello","mpo usage   # limiti e token usati, con le %","mpo models  # fallback suggeriti per gruppo","mpo tips    # sprechi di token in questa chat","mpo stats   # token inviati e strumenti mai usati","mpo version # versione e aggiornamenti"])
p.p("Scrivi solo il comando: risponde MPO, senza chiamare modelli, anche da un altro PC. mpo costs 7 mostra gli ultimi 7 giorni.")
p.h("Se qualcosa non va")
p.bullets([
"Percorso non disponibile: in Cline l'indirizzo finisce con /v1, in Copilot con /v1/chat/completions.",
"Un altro PC non si collega: usa --host e apri la porta 4318 nel firewall, solo per la rete privata.",
"File non trovati: apri la cartella del progetto in VS Code.",
"Troppi token: scrivi mpo tips nella chat."])
pages.append(p)
#19 autocomplete setup
p=Page("Suggerimenti mentre scrivi: configurazione")
p.p("Copilot non permette di usare MPO per i suggerimenti. Serve l'estensione Continue, che convive con la chat di Copilot.")
p.h("1. Scegli i modelli in MPO")
p.bullets([
"Con mpo config --web apri il gruppo Autocompletamento.",
"Premi Solo per questo gruppo, poi Usa questi modelli, e salva."])
p.h("2. Installa Continue e apri il suo file")
p.p("In VS Code premi Ctrl+Shift+X, cerca questo ID esatto, installa e apri una volta il pannello. Poi Ctrl+Shift+P, File: Open File.")
p.code(["ID:   Continue.continue", "File: " + r"C:\Users\<utente>\.continue\config.yaml"])
p.h("3. Inserisci il modello")
p.code(["models:","  - name: MPO Autocomplete","    provider: mistral","    model: mpo/autocomplete","    apiBase: http://<IP>:4318/v1","    apiKey: LA_CHIAVE_MPO","    roles: [autocomplete]","    autocompleteOptions: { modelTimeout: 1000 }"])
p.muted("mistral è solo il formato: la chiave è quella di MPO. Richiede MPO 0.1.32.")
pages.append(p)
#20 autocomplete check
p=Page("Suggerimenti mentre scrivi: verifica")
p.bullets([
"Salva il file ed esegui Developer: Reload Window.",
"In Continue, sezione Models, Autocomplete deve indicare MPO Autocomplete. Chat ed Edit vuoti sono normali.",
"Se sono attivi, spegni i suggerimenti di Copilot."])
p.h("Prova")
p.p("In un file di codice salvato scrivi l'inizio di una funzione, vai a capo e aspetta un secondo. Tab accetta il testo in grigio, Esc lo ignora.")
p.p("Nel terminale di mpo api compare una riga per richiesta:")
p.code(["mpo/autocomplete 617ms 713 token"])
p.h("Se non compare nulla")
p.bullets([
"Nessuna riga: esegui Toggle Autocomplete Enabled.",
"In pausa 30 secondi: errore dei modelli, spesso credito finito.",
"Modello troppo lento: metti per primo uno più veloce."])
p.callout("Attenzione ai costi", "Ogni pausa mentre scrivi è una richiesta. Con claude-haiku-5.5 calcola 10-20 centesimi di dollaro ogni 1.000. mpo costs li mostra a parte.")
pages.append(p)
#21 suggestions
p=Page("Suggerimenti: modelli e token")
p.h("mpo models: quali fallback usare")
p.p("In OpenCode scrivi /mpo models. Per ogni gruppo vedi la catena consigliata, con i tuoi errori e tempi:")
p.code(["Analisi        punti  errori  tempo  ora","1. muse-ember     79    2/23  1,6 s   2°","2. copilot auto   63    0/41  2,3 s   1°","-  glm-5.3:free   56     7/9 10,2 s   3°"])
p.bullets(["Qui glm fallisce 7 volte su 9: conviene toglierlo.","Prima il migliore di ogni provider, poi gli altri.","Copilot auto non ha prezzo: qualità stimata, successi e tempi."])
p.h("mpo tips: token sprecati")
p.p("Scrivilo nella chat di VS Code da controllare. In OpenCode, /mpo tips controlla la sessione aperta:")
p.code(["Questa chat invia circa 50k token a richiesta","1. Istruzioni lunghe: 36k","   file: AGENTS.md (34k)","2. 41 strumenti attivi: 13k"])
p.bullets(["Accorcia il file indicato.","Disattiva gli strumenti inutili dall'icona nella chat.","Riscrivi mpo tips in una chat nuova e confronta."])
p.muted("Esempi abbreviati. I comandi consigliano soltanto: non cambiano nulla e non giudicano se le risposte erano giuste.")
pages.append(p)
#22 claude accounts
p=Page("Più account Claude")
p.p("Ogni account ha una propria cartella di Claude Code. Il login lo fai tu nel browser: MPO non vede le credenziali.")
p.code(["mpo claude add        # nuovo account: 01, 02...","mpo claude login 01   # rifà l'accesso scaduto","mpo claude list       # piano, scadenza, limiti","mpo claude remove 01  # lo toglie da OpenCode"])
p.h("Usarlo nei gruppi")
p.bullets(["Apri mpo config --web.","Come provider scegli Claude Agent · 01.","Scegli il modello, per esempio Claude Opus 5.6.","Per il fallback aggiungi una riga con l'altro account."])
p.h("Linux e VPS")
p.bullets(["Entra in SSH con l'utente che avvia OpenCode.","Apri sul tuo PC il link mostrato.","Se ricevi un codice, incollalo nel terminale."])
p.callout("Regole","Usa solo account tuoi o autorizzati. Se il servizio serve ad altri, usa una chiave API e non il tuo abbonamento.")
pages.append(p)
#23 example
p=Page("Esempio completo")
p.h("Scenario")
p.p("Hai Copilot Pro e Ollama Pro. Vuoi implementare una feature senza fermarti se Copilot raggiunge un limite.")
p.bullets(["Installi plugin da OpenCode e verifichi con plugin list.","Esegui config e scegli Web.","Seleziona Github Copilot e Ollama piano mensile.","Per Ollama scegli signin locale consigliato.","Premi Test / aggiorna modelli su ogni provider.","Chiedi 3 modelli per gruppo, cursore verso Prezzo.","Controlla Sviluppo: per esempio Copilot → Ollama.","Revisione: provider diverso da Sviluppo.","Salva: la versione precedente va nel backup.","Scrivi /mpo on nella sessione."])
p.callout("Risultato atteso", "Se Copilot risponde 429 o ha finito i crediti, l'agente continua con Ollama. Vedi un avviso e la voce Cambi di modello nella barra laterale.")
pages.append(p)
#24 limits checklist
p=Page("Limiti onesti e checklist")
p.h("Che cosa sapere")
p.bullets([
"Fallback provato in OpenCode 2.7 con un errore 429 reale; gli altri errori sono stati simulati.",
"MPO non blocca la spesa: usa i limiti di credito del provider.",
"I benchmark non misurano il tuo progetto: prova i modelli prima di fidarti.",
"Copilot auto non ha prezzo né punteggio: GitHub sceglie il modello.",
"I crediti Copilot vengono da un indirizzo non documentato da GitHub e potrebbero sparire."])
p.h("Checklist primo test sicuro")
p.bullets(["Progetto separato, non produzione.","Provider collegati con /connect o signin ufficiale.","Nessuna chiave incollata nel plugin.","Diff letto prima della conferma.","mpo doctor eseguito.","Rollback provato o backup individuato."])
p.callout("Termini e piani", "Usa solo account, piani e API secondo le regole dei provider. Con più account verifica che le condizioni lo permettano. Niente token riusati, niente bypass.")
p.muted(f"MultiProvider Orchestrator by 60s Tech · 60stech.it · Guida v{VERSION} beta · 31/12/2026")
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
