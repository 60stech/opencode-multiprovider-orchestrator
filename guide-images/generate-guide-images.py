#!/usr/bin/env python3
"""Genera immagini guida CLI/Web per MultiProvider Orchestrator (mock dichiarato, nessuna credenziale)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
W, H = 1600, 900
BG=(13,15,26); PANEL=(24,27,43); PANEL2=(31,35,56); LINE=(91,80,180); ACC=(124,58,237)
TEXT=(244,246,255); MUTED=(183,190,214); GREEN=(74,222,128); CYAN=(103,232,249); YELLOW=(250,204,21); PINK=(240,171,252)
FONTS=Path("/usr/share/fonts/truetype/dejavu")
if not FONTS.exists():  # Windows/macOS: la copia inclusa in matplotlib
    import matplotlib
    FONTS=Path(matplotlib.get_data_path())/"fonts"/"ttf"
SANS,BOLD,MONO,MONOB=(str(FONTS/f"{n}.ttf") for n in ("DejaVuSans","DejaVuSans-Bold","DejaVuSansMono","DejaVuSansMono-Bold"))
def f(path,size): return ImageFont.truetype(path,size)
def base(kind, step, title, subtitle):
    im=Image.new("RGB",(W,H),BG); d=ImageDraw.Draw(im)
    d.rounded_rectangle((48,38,1552,862),28,fill=PANEL,outline=LINE,width=3)
    d.rounded_rectangle((78,68,300,118),16,fill=ACC)
    d.text((100,80),f"{kind} · STEP {step}",font=f(BOLD,25),fill="white")
    d.text((330,66),title,font=f(BOLD,42),fill=TEXT)
    d.text((82,132),subtitle,font=f(SANS,27),fill=MUTED)
    d.text((82,812),"MultiProvider Orchestrator by 60s Tech",font=f(BOLD,24),fill=PINK)
    d.text((1110,812),"Mock dichiarato · nessuna credenziale",font=f(SANS,22),fill=MUTED)
    return im,d

def terminal(kind,step,title,subtitle,lines,filename,app="Windows PowerShell"):
    im,d=base(kind,step,title,subtitle)
    d.rounded_rectangle((82,190,1518,780),22,fill=(8,11,22),outline=(64,72,110),width=2)
    for i,c in enumerate([(248,113,113),(250,204,21),(74,222,128)]): d.ellipse((112+i*38,216,134+i*38,238),fill=c)
    d.text((245,210),app,font=f(BOLD,25),fill=MUTED)
    y=262
    for text,color,bold in lines:
        d.text((118,y),text,font=f(MONOB if bold else MONO,28),fill=color); y+=42
    im.save(OUT/filename); return filename

def field(d,x,y,w,label,value,accent=False):
    d.text((x,y),label,font=f(BOLD,23),fill=MUTED)
    d.rounded_rectangle((x,y+34,x+w,y+92),14,fill=PANEL2,outline=ACC if accent else (82,90,130),width=3 if accent else 2)
    d.text((x+20,y+48),value,font=f(SANS,27),fill=TEXT)
    d.text((x+w-42,y+48),"⌄",font=f(BOLD,30),fill=CYAN)

def button(d,x,y,w,text,primary=True):
    d.rounded_rectangle((x,y,x+w,y+58),14,fill=ACC if primary else PANEL2,outline=ACC,width=2)
    tw=d.textlength(text,font=f(BOLD,25)); d.text((x+(w-tw)/2,y+14),text,font=f(BOLD,25),fill="white")

def card(d,x,y,w,h,title,body,accent=False):
    d.rounded_rectangle((x,y,x+w,y+h),18,fill=PANEL2,outline=ACC if accent else (82,90,130),width=3 if accent else 2)
    d.text((x+24,y+20),title,font=f(BOLD,29),fill=TEXT)
    yy=y+66
    for line in body:
        d.text((x+24,yy),line,font=f(SANS,25),fill=MUTED); yy+=38

def web(step,title,subtitle,filename,draw):
    im,d=base("WEB",step,title,subtitle)
    d.rounded_rectangle((82,190,1518,780),22,fill=(17,20,35),outline=(64,72,110),width=2)
    d.rounded_rectangle((110,214,1490,268),14,fill=PANEL2)
    d.text((136,228),"●  http://127.0.0.1:4317",font=f(MONO,26),fill=CYAN)
    d.text((1120,228),"solo locale",font=f(SANS,24),fill=MUTED)
    draw(d)
    im.save(OUT/filename); return filename

files=[]
def t(text="",color=TEXT,bold=False): return (text,color,bold)
PS="PS C:\\progetti\\mio-repo> "
# CLI: testi del wizard reale, modelli demo di `mpo setup --mock`
files.append(terminal("CLI",1,"Installa e configura","Tre comandi: installa, ricarica OpenCode, configura.",[
t(PS+"opencode plugin add",CYAN,True),t("  @60stech/opencode-multiprovider-orchestrator",CYAN,True),t(PS+"opencode reload",CYAN,True),t(PS+"mpo config",CYAN,True),t(),
t("MultiProvider Orchestrator by 60s Tech — setup guidato",PINK,True),
t("✓ OpenCode trovato (opencode v2.7.0)",GREEN),t("Variabili ambiente presenti (solo nome, mai valore): nessuna",MUTED),
t("✓ Ollama locale: 2 modelli",GREEN),t(),t("Invio = proposta consigliata",YELLOW)],"cli-01-comando-unico-setup.png"))
files.append(terminal("CLI",2,"Scegli i provider che hai","Piani mensili, abbonamenti, API key e locale insieme.",[
t("Quali provider hai? (numeri separati da virgola)",TEXT,True),
t("  1. OpenCode (sessione corrente o modelli OpenCode)"),t("  2. Github Copilot (Free/Pro/Pro+/Max/Business)",GREEN),
t("  4. ChatGPT Plus/Pro"),t("  5. Claude Agent (provider integrato OpenCode)"),
t("  6. Ollama piano mensile (Pro/Max/Team)",GREEN),t("  7. OpenCode Go"),t("  8. OpenRouter API"),
t("  … altre API key, LM Studio, vLLM",MUTED),t(" 13. Ollama locale",GREEN),t(),t("Scelta [es. 1,4,11]: 2,6,13",YELLOW,True)],"cli-02-scelta-provider.png"))
files.append(terminal("CLI",3,"Modelli letti dal provider","Elenco dal tuo account, con prezzo e consigliato (*).",[
t("Discovery modelli Github Copilot... 3 modelli",TEXT,True),t("  (*) consigliato per implementation",MUTED),
t("  1. mock-sonnet (*)",GREEN),t("  2. mock-versatile"),t("  3. mock-light"),t("Modello preferito [Invio = automatico]:",YELLOW,True),t(),
t("Discovery modelli Ollama piano mensile... 3 modelli",TEXT,True),
t("  1. mock-glm:cloud"),t("  2. mock-deepseek:cloud (*)",GREEN),t("  3. mock-kimi:cloud")],"cli-03-discovery-modelli-dinamici.png"))
files.append(terminal("CLI",4,"Preset e catene proposte","Una catena di modelli per ognuno dei quattro gruppi.",[
t("Preset [Invio = Bilanciato]:",YELLOW,True),t("Budget massimo per task in $ [Invio = 2]:",YELLOW,True),t(),
t("--- Anteprima configurazione ---",TEXT,True),
t("orchestration",CYAN,True),t("  mock-sonnet → mock-deepseek:cloud → mock-local-8b"),
t("research",CYAN,True),t("  mock-light → mock-deepseek:cloud → mock-local-8b"),
t("implementation",CYAN,True),t("  mock-sonnet → mock-deepseek:cloud → mock-local-8b"),
t("review",CYAN,True),t("  mock-deepseek:cloud → mock-local-32b → mock-light")],"cli-04-preset-cascate-proposte.png"))
files.append(terminal("CLI",5,"Conferma, backup e ricarica","Vedi cosa verrà scritto prima di salvare. Poi OpenCode si ricarica da solo.",[
t("--- Diff ---",TEXT,True),t("Nuova configurazione (nessuna precedente).",MUTED),t("✓ Validazione ok",GREEN),t(),
t("Scrivo configurazione e agent-pack (backup automatico)? [S/n]:",YELLOW,True),t(),
t("✓ Config: multiprovider-orchestrator.json",GREEN),t("✓ OpenCode ricaricato: configurazione già attiva",GREEN,True),t(),
t("Pronto. Prossimi passi:",TEXT,True),t("  1. Attiva MPO nella sessione:  /mpo on",CYAN),t("  Per tornare indietro:  mpo rollback",CYAN)],"cli-05-riepilogo-conferma-backup.png"))
files.append(terminal("CLI",6,"Verifica e avvia OpenCode","Doctor controlla configurazione e modelli, test simula un fallback.",[
t(PS+"mpo doctor",CYAN,True),t("✓ OpenCode trovato (opencode v2.7.0)",GREEN),t("✓ Config valida",GREEN),
t("Prova reale dei modelli:  mpo doctor --test-models",MUTED),t(),
t(PS+"mpo test --mock",CYAN,True),t("✓ Simulazione cascata implementation: ok via",GREEN),t("  ollama-cloud-1/mock-deepseek:cloud",GREEN),
t("  (primo provider 429 simulato → fallback)",YELLOW),t(),t(PS+"opencode",CYAN,True)],"cli-06-doctor-test-opencode.png"))
files.append(terminal("CLI",7,"Configura da CLI o Web","mpo config chiede l'interfaccia; Invio sceglie CLI.",[
t(PS+"mpo config",CYAN,True),t(),t("Come vuoi configurare MultiProvider Orchestrator?",TEXT,True),
t("  1. CLI — wizard con domande e proposte consigliate",GREEN,True),t("  2. Web — interfaccia locale nel browser"),t("Scelta [Invio = 1 CLI]:",YELLOW,True),t(),
t("Dove vale questa configurazione?",TEXT,True),t("  1. Globale — tutti i progetti",GREEN,True),t("  2. Solo questo progetto"),t(),
t("Diretto:  mpo config --cli   |   mpo config --web",CYAN)],"cli-07-config-scelta-cli-web.png"))

# WEB
def w1(d):
    card(d,130,320,620,250,"Avvio Web locale",["Da PowerShell:","mpo config --web","","Nessuna installazione specifica."],True)
    card(d,820,320,620,250,"Browser già installato",["Si apre automaticamente","oppure copia l'URL:","","http://127.0.0.1:4317"])
    d.text((130,640),"Server solo sul tuo computer. Ctrl+C nel terminale per fermarlo.",font=f(SANS,27),fill=MUTED)
files.append(web(1,"Scegli Web locale","Interfaccia nel browser, server solo sul tuo computer.","web-01-scelta-web-url-locale.png",w1))
def meter(d,x,y,w,label,percent):
    d.text((x,y),label,font=f(SANS,23),fill=GREEN)
    d.rounded_rectangle((x,y+36,x+w,y+46),5,fill=(82,90,130)); d.rounded_rectangle((x,y+36,x+w*percent//100,y+46),5,fill=GREEN)
def w2(d):
    field(d,130,290,820,"Tipo provider","Github Copilot (Free/Pro/Pro+/Max/Business)",True); button(d,1000,324,360,"+ Aggiungi provider")
    for x,w,name,lines in ((130,420,"Github Copilot",["3 modelli","✓ connesso a OpenCode"]),(590,420,"Ollama mensile",["3 modelli :cloud","signin locale"]),(1050,390,"Ollama locale",["2 modelli","senza chiave"])):
        card(d,x,430,w,250,name,lines,x==130)
    meter(d,154,592,372,"Crediti: 8% · 16 / 200",8)
    d.text((614,592),"Crediti: n/d",font=f(SANS,23),fill=MUTED)
    button(d,130,702,420,"Test / aggiorna modelli",False)
files.append(web(2,"Provider configurati","Aggiungi uno o più provider: vedi modelli, accesso e crediti.","web-02-provider-configurati.png",w2))
def w3(d):
    field(d,130,310,560,"Provider","Ollama piano mensile",True)
    field(d,730,310,710,"Modello (dropdown dinamico)","mock-glm:cloud (*)",True)
    card(d,130,440,1310,230,"Prezzo, costo stimato e qualità di ogni modello",["mock-glm:cloud (*) — 0,3/1,2 $ per 1M token · qualità 62/100","mock-deepseek:cloud — 0,2/0,8 $ per 1M token · qualità ~48/100","mock-kimi:cloud — prezzo n/d · qualità n/d","(*) consigliato    ~ stimata    n/d non pubblicato"],True)
    button(d,130,696,300,"Prova modello",False); d.text((460,710),"✓ riconosciuto da OpenCode, non ancora provato",font=f(SANS,26),fill=CYAN)
files.append(web(3,"Dropdown modelli dinamico","Cambi provider e l'elenco si aggiorna dall'account.","web-03-dropdown-provider-modelli.png",w3))
def w4(d):
    field(d,130,284,620,"Gruppo","Sviluppo — codice, errori, test",True); button(d,1080,318,360,"+ Aggiungi fallback")
    d.text((130,392),"Personalizza un task:   ☐ Errori    ☐ Test    ☐ Documentazione",font=f(SANS,26),fill=MUTED)
    y=440
    for n,p,m in [("1","Github Copilot","mock-sonnet"),("2","Ollama piano mensile","mock-deepseek:cloud"),("3","Ollama locale","mock-local-8b")]:
        d.text((140,y+42),n,font=f(BOLD,32),fill=CYAN); field(d,200,y,520,"Provider",p); field(d,760,y,520,"Modello",m); d.text((1320,y+46),"↑  ↓  ✕",font=f(BOLD,30),fill=TEXT); y+=96
    d.text((140,738),"4. OpenCode / current-session — ultimo fallback, aggiunto al salvataggio",font=f(SANS,25),fill=MUTED)
files.append(web(4,"Catena di un gruppo","Se un modello si ferma, la richiesta passa al successivo.","web-04-cascata-task-fallback.png",w4))
def w5(d):
    card(d,130,300,620,210,"Protezioni",["✓ Reviewer diverso dal coder","Max fallback: 2","Budget: solo nella simulazione"],True)
    card(d,820,300,620,210,"Dove vale",["Globale: tutti i progetti","oppure solo questo progetto","Nessuna credenziale nel JSON"])
    button(d,130,540,330,"Valida config"); button(d,500,540,430,"Salva configurazione"); button(d,970,540,330,"Export JSON",False)
    card(d,130,622,1310,140,"✓ Configurazione salvata",["Già attiva in OpenCode. Attiva MPO nella sessione con: /mpo on"],True)
files.append(web(5,"Verifica e salvataggio","Dopo il salvataggio OpenCode si ricarica da solo.","web-05-budget-reviewer-salvataggio.png",w5))
files.append(terminal("TUI",6,"Stato e fallback in OpenCode","Modelli al lavoro, crediti e cambi di modello mentre usi MPO.",[
t("MPO-60stech ● attivo",GREEN,True),t("  ⌕ researcher · github-copilot/auto · 12s",PINK),t(),
t("● OpenRouter ░░░░ 0% 0/1000 ↻ 7h",GREEN),t("● Copilot    █░░░ 7% 14/200 ↻ 31h",GREEN),t("○ OpenCode   limite n/d",MUTED),t(),
t("Cambi di modello",TEXT,True),t("↪ researcher · troppe richieste",YELLOW),t("    da openrouter/z-ai/glm-5.3:free",MUTED),t("    a  github-copilot/auto",CYAN)],"web-06-dashboard-stato-fallback.png",app="OpenCode"))

files.append(terminal("CLI",8,"Claude Agent integrato OpenCode","Non è un plugin Anthropic separato: verifica provider e prerequisito.",[
t("Claude Agent è un provider integrato in OpenCode",PINK,True),
t("✗ Provider claude-agent non presente (OpenCode troppo vecchio)",YELLOW,True),
t("  1. Aggiorna OpenCode ora (solo dopo conferma)"),t("  2. Mostra comando manuale e salta per ora"),t("  3. Salta Claude Agent"),
t("Scelta [Invio = 3 Salta]:",YELLOW,True),t(),
t("Se il provider c'è già:",TEXT,True),t("✓ Prerequisito Claude Code trovato",GREEN),
t("  claude auth login",CYAN),t("  opencode auth login claude-agent",CYAN,True)],"cli-08-claude-agent-integrato.png"))
def w7(d):
    card(d,130,320,1310,230,"Claude Agent · provider integrato OpenCode",["✗ Provider claude-agent assente: OpenCode troppo vecchio","Aggiornamento ufficiale: opencode upgrade","Nessun plugin Anthropic separato da scaricare"],True)
    button(d,130,620,470,"Aggiorna OpenCode (conferma)"); button(d,630,620,370,"Comando manuale",False); button(d,1030,620,400,"Salta Claude Agent",False)
files.append(web(7,"Claude Agent integrato","Se manca il provider, aggiorni OpenCode; poi prerequisito e login.","web-07-claude-agent-integrato.png",w7))
def w8(d):
    field(d,130,290,620,"Gruppo","Sviluppo — codice, errori, test",True)
    field(d,790,290,200,"Modelli","3")
    d.text((1030,290),"Prezzo",font=f(BOLD,23),fill=MUTED); d.text((1440-d.textlength("Qualità",font=f(BOLD,23)),290),"Qualità",font=f(BOLD,23),fill=MUTED)
    d.rounded_rectangle((1030,348,1440,358),5,fill=(82,90,130)); d.rounded_rectangle((1030,348,1235,358),5,fill=ACC); d.ellipse((1219,337,1251,369),fill=CYAN)
    button(d,130,404,400,"Suggerisci per tutti"); button(d,560,404,460,"Solo per questo gruppo",False)
    y=484
    for n,p,m in [("1","Github Copilot","mock-sonnet"),("2","Ollama piano mensile","mock-glm:cloud"),("3","Ollama locale","mock-local-8b")]:
        d.text((140,y+42),n,font=f(BOLD,32),fill=CYAN); field(d,200,y,520,"Provider",p); field(d,760,y,520,"Modello",m); d.text((1320,y+46),"↑  ↓  ✕",font=f(BOLD,30),fill=TEXT); y+=96
files.append(web(8,"Gruppi e modelli suggeriti","Una catena per gruppo: scegli quanti modelli e se conta più prezzo o qualità.","web-08-gruppi-e-suggerimenti.png",w8))
def w9(d):
    groups=[("Coordinamento",["1  mock-light · qualità 55 · 0,10 $","2  mock-glm:cloud · qualità 62","3  mock-local-8b · qualità n/d"]),
            ("Analisi",["1  mock-light · qualità 55 · 0,10 $","2  mock-glm:cloud · qualità 62","3  mock-local-8b · qualità n/d"]),
            ("Sviluppo",["1  mock-sonnet · qualità 72 · 0,40 $","2  mock-glm:cloud · qualità 62","3  mock-local-8b · qualità n/d"]),
            ("Revisione",["1  mock-glm:cloud · qualità 62","2  mock-sonnet · qualità 72 · 0,40 $","3  mock-local-8b · qualità n/d"])]
    for i,(t,b) in enumerate(groups): card(d,130+(i%2)*670,290+(i//2)*204,640,190,t,b,i==2)
    button(d,130,706,400,"Usa questi modelli"); button(d,560,706,260,"Annulla",False)
files.append(web(9,"Modelli suggeriti","Prima il migliore di ogni provider, poi gli altri. Confermi tu.","web-09-modelli-suggeriti.png",w9))
print("\n".join(files))
