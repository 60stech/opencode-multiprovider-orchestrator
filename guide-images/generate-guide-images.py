#!/usr/bin/env python3
"""Genera immagini guida CLI/Web per MultiProvider Orchestrator (mock dichiarato, nessuna credenziale)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
W, H = 1600, 900
BG=(13,15,26); PANEL=(24,27,43); PANEL2=(31,35,56); LINE=(91,80,180); ACC=(124,58,237)
TEXT=(244,246,255); MUTED=(183,190,214); GREEN=(74,222,128); CYAN=(103,232,249); YELLOW=(250,204,21); PINK=(240,171,252)
SANS="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"; BOLD="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MONO="/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"; MONOB="/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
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

def terminal(kind,step,title,subtitle,lines,filename):
    im,d=base(kind,step,title,subtitle)
    d.rounded_rectangle((82,190,1518,780),22,fill=(8,11,22),outline=(64,72,110),width=2)
    for i,c in enumerate([(248,113,113),(250,204,21),(74,222,128)]): d.ellipse((112+i*38,216,134+i*38,238),fill=c)
    d.text((245,210),"Windows PowerShell",font=f(BOLD,25),fill=MUTED)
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
# CLI
files.append(terminal("CLI",1,"Un solo comando di setup","Apri PowerShell nel progetto e avvia il wizard guidato.",[
("PS C:\\progetti\\mio-repo>",CYAN,True),
("opencode plugin add github:60stech/opencode-multiprovider-orchestrator",TEXT,True),("",TEXT,False),
("MultiProvider Orchestrator by 60s Tech",PINK,True),
("✓ OpenCode rilevato",GREEN,False),("✓ Ollama locale rilevato",GREEN,False),
("✓ Variabili ambiente: solo nomi, mai valori",GREEN,False),("",TEXT,False),
("Invio = proposta consigliata",YELLOW,False)],"cli-01-comando-unico-setup.png"))
files.append(terminal("CLI",2,"Scegli i provider che hai","Piani mensili, abbonamenti, API key e locale insieme.",[
("Quali provider vuoi configurare?",TEXT,True),("",TEXT,False),
("[x] 1  Muse Pro        OAuth",GREEN,False),
("[x] 2  Ollama Pro mensile        signin locale :cloud",GREEN,False),
("[x] 3  Ollama locale             senza chiave",GREEN,False),
("[ ] 4  ChatGPT Plus/Pro          OAuth",MUTED,False),
("[ ] 5  Claude Code ufficiale      login ufficiale",MUTED,False),
("[ ] 6  OpenRouter                API key",MUTED,False),("",TEXT,False),
("Confermi la selezione? [Invio = sì]",YELLOW,True)],"cli-02-scelta-provider.png"))
files.append(terminal("CLI",3,"Modelli letti dal provider","Discovery dinamica dall'account: nessuna lista hardcodata.",[
("Discovery modelli in corso…",TEXT,True),("",TEXT,False),
("Muse Pro",CYAN,True),
("  1  mock-versatile       ← consigliato",GREEN,False),
("  2  mock-sonnet",TEXT,False),("  3  mock-light",TEXT,False),("",TEXT,False),
("Ollama Pro mensile · signin locale",CYAN,True),
("  1  mock-glm:cloud       ← consigliato",GREEN,False),
("  2  mock-kimi:cloud",TEXT,False),("",TEXT,False),
("Scegli modello preferito [Invio = consigliato]",YELLOW,True)],"cli-03-discovery-modelli-dinamici.png"))
files.append(terminal("CLI",4,"Preset e cascate proposte","Il wizard prepara le cascate per task: accetti con Invio o modifichi.",[
("Preset consigliato: 1 Bilanciato",TEXT,True),
("  2 Risparmio   3 Qualità   4 Locale/privacy",MUTED,False),("",TEXT,False),
("Implementazione",CYAN,True),
("  1 Copilot Pro → 2 Ollama Pro → 3 Ollama locale",TEXT,False),
("Review critica",CYAN,True),
("  1 Claude Code → 2 ChatGPT → 3 OpenRouter",TEXT,False),
("  ✓ reviewer diverso dal coder",GREEN,False),("",TEXT,False),
("Accetti le cascate? [Invio = sì · m = modifica]",YELLOW,True)],"cli-04-preset-cascate-proposte.png"))
files.append(terminal("CLI",5,"Riepilogo, conferma e backup","Vedi cosa verrà scritto prima di salvare. Rollback sempre disponibile.",[
("Riepilogo configurazione",TEXT,True),("",TEXT,False),
("Provider: Copilot Pro · Ollama Pro · Locale",TEXT,False),
("Preset: Bilanciato · Budget task: 2 USD",TEXT,False),
("Max fallback: 2 · Reviewer diverso: sì",TEXT,False),
("Credenziali salvate: nessuna",GREEN,True),("",TEXT,False),
("Backup automatico: sì",GREEN,False),
("Rollback: mpo rollback",CYAN,False),("",TEXT,False),
("Salvo configurazione e agenti? [Invio = sì]",YELLOW,True)],"cli-05-riepilogo-conferma-backup.png"))
files.append(terminal("CLI",6,"Verifica e avvia OpenCode","Doctor e test controllano provider, modelli e fallback.",[
("PS C:\\progetti\\mio-repo> mpo doctor",CYAN,True),
("✓ Provider configurati: 3",GREEN,False),
("✓ Modelli disponibili",GREEN,False),("✓ Cascate valide",GREEN,False),("",TEXT,False),
("PS C:\\progetti\\mio-repo> mpo test",CYAN,True),
("Coder Copilot 429 → fallback Ollama Pro ✓",YELLOW,False),
("Test orchestrazione: 5/5 step OK",GREEN,True),("",TEXT,False),
("PS C:\\progetti\\mio-repo> opencode",TEXT,True)],"cli-06-doctor-test-opencode.png"))
files.append(terminal("CLI",7,"Configura da CLI o Web","mpo config chiede l'interfaccia; Invio sceglie CLI.",[
("PS C:\\progetti\\mio-repo> mpo config",CYAN,True),("",TEXT,False),
("Come vuoi configurare MultiProvider Orchestrator?",TEXT,True),("",TEXT,False),
("  1. CLI — wizard con domande e proposte",GREEN,True),
("  2. Web — interfaccia locale nel browser",TEXT,False),("",TEXT,False),
("Scelta [Invio = 1 CLI]:",YELLOW,True),("",TEXT,False),
("Diretto:  mpo config --cli   |   mpo config --web",CYAN,False)],"cli-07-config-scelta-cli-web.png"))

# WEB
def w1(d):
    card(d,130,320,620,250,"Avvio Web locale",["Da PowerShell:","mpo config --web","","Nessuna installazione specifica."],True)
    card(d,820,320,620,250,"Browser già installato",["Si apre automaticamente","oppure copia l'URL:","","http://127.0.0.1:4317"])
    button(d,130,640,360,"Apri configurazione"); button(d,530,640,360,"Usa invece CLI",False)
files.append(web(1,"Scegli Web locale","Interfaccia nel browser, server solo sul tuo computer.","web-01-scelta-web-url-locale.png",w1))
def w2(d):
    field(d,130,300,620,"Tipo provider","Muse Pro — OAuth",True); button(d,790,334,330,"+ Aggiungi provider")
    card(d,130,450,420,210,"Muse Pro",["3 modelli · discovery OK","auth: OAuth OpenCode"],True)
    card(d,590,450,420,210,"Ollama Pro mensile",["3 modelli :cloud · signin locale","nessuna API key"])
    card(d,1050,450,390,210,"Ollama locale",["2 modelli · /api/tags","senza chiave"])
files.append(web(2,"Provider configurati","Aggiungi uno o più provider e verifica i modelli disponibili.","web-02-provider-configurati.png",w2))
def w3(d):
    field(d,130,310,620,"Provider","Ollama Pro mensile · signin",True)
    field(d,820,310,620,"Modello (dropdown dinamico)","mock-glm:cloud",True)
    card(d,130,470,1310,190,"Dropdown popolato dal provider",["mock-glm:cloud  ✓ selezionato","mock-deepseek:cloud","mock-kimi:cloud"],True)
files.append(web(3,"Dropdown modelli dinamico","Cambi provider e l'elenco modelli si aggiorna dall'account.","web-03-dropdown-provider-modelli.png",w3))
def w4(d):
    field(d,130,300,620,"Task","implementation",True); button(d,1120,334,320,"+ Fallback")
    rows=[("1","Muse Pro","mock-versatile"),("2","Ollama Pro mensile","mock-glm:cloud"),("3","Ollama locale","mock-local-32b")]
    y=440
    for n,p,m in rows:
        d.text((140,y+18),n,font=f(BOLD,32),fill=CYAN); field(d,200,y,520,"Provider",p); field(d,760,y,520,"Modello",m); d.text((1320,y+48),"↑  ↓  ✕",font=f(BOLD,30),fill=TEXT); y+=118
files.append(web(4,"Cascata task e fallback","Ordina provider/modello: se uno raggiunge il limite, passa al successivo.","web-04-cascata-task-fallback.png",w4))
def w5(d):
    card(d,130,320,620,230,"Protezioni",["✓ Reviewer diverso dal coder","Budget totale: 2 USD","Max fallback: 2"],True)
    card(d,820,320,620,230,"Salvataggio sicuro",["Nessuna credenziale nel JSON","Solo provider, modelli ed env var","Backup prima di scrivere"])
    button(d,130,620,330,"Valida config"); button(d,500,620,330,"Export JSON",False); button(d,870,620,330,"Salva",True)
files.append(web(5,"Budget, reviewer e salvataggio","Controlli chiari prima di esportare o salvare la configurazione.","web-05-budget-reviewer-salvataggio.png",w5))
def w6(d):
    card(d,130,320,400,250,"Stato provider",["Copilot Pro: cooldown","Ollama Pro: attivo","Locale: pronto"],True)
    card(d,580,320,400,250,"Ultimo fallback",["429 su Copilot","→ Ollama Pro","task completato ✓"])
    card(d,1030,320,410,250,"Crediti / budget",["Ollama Pro: crediti mensili","Reset piano: n/d mock","Costo/task riuscito"])
    button(d,130,640,420,"Simula orchestrazione"); button(d,590,640,420,"Aggiorna modelli",False)
files.append(web(6,"Stato e fallback","Dashboard locale: limiti, cooldown, budget e risultato orchestrazione.","web-06-dashboard-stato-fallback.png",w6))

files.append(terminal("CLI",8,"Claude Agent integrato OpenCode","Non è un plugin Anthropic separato: verifica provider e prerequisito.",[
("Claude Agent = provider integrato OpenCode",PINK,True),
("✓ OpenCode 2.2.2",GREEN,False),
("✗ Provider claude-agent assente",YELLOW,True),("",TEXT,False),
("1 Aggiorna OpenCode ora (con conferma)",TEXT,False),
("2 Comando manuale: opencode upgrade",TEXT,False),
("3 Salta Claude Agent",TEXT,False),("",TEXT,False),
("Poi: claude auth login",CYAN,False),
("Collega: opencode auth login claude-agent",CYAN,True)],"cli-08-claude-agent-integrato.png"))
def w7(d):
    card(d,130,320,1310,230,"Claude Agent · provider integrato OpenCode",["✗ Provider claude-agent assente in OpenCode 2.2.2","Aggiornamento ufficiale: opencode upgrade","Nessun plugin Anthropic separato da scaricare"],True)
    button(d,130,620,430,"Aggiorna OpenCode (conferma)"); button(d,600,620,430,"Comando manuale",False); button(d,1070,620,370,"Salta Claude Agent",False)
files.append(web(7,"Claude Agent integrato","Se manca il provider, aggiorni OpenCode; poi prerequisito e login.","web-07-claude-agent-integrato.png",w7))
print("\n".join(files))
