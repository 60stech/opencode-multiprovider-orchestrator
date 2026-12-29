# MultiProvider Orchestrator by 60s Tech

Plugin per OpenCode V2: provider multipli, modelli dinamici, cascate per task e fallback ai limiti.

## Installazione da OpenCode

```powershell
opencode plugin add @60stech/opencode-multiprovider-orchestrator
opencode plugin list
opencode reload
npx @60stech/opencode-multiprovider-orchestrator config
```

`mpo config` chiede wizard CLI o interfaccia Web locale. Se hai installato la CLI globale da npm o dal repo clonato, usa `mpo config`.

Alternativa GitHub finché pubblicazione npm beta non è live/verificata:

```powershell
opencode plugin add github:60stech/opencode-multiprovider-orchestrator
npx --yes github:60stech/opencode-multiprovider-orchestrator config
```

## Documenti

- [Guida beginner PDF](guida-multiprovider-orchestrator.pdf)
- [Verifica OpenCode](opencode-verification.md)
- [Pubblicazione npm trusted publishing](publishing-npm.md)
- [Runtime orchestratore](orchestrator-runtime.md)
- [Immagini guida](../guide-images/index.md)
- [README italiano](../README.md)
- [English README](../README.en.md)

Versione 0.1.0 beta: test mock/locali superati, plugin locale caricato in OpenCode V2 isolato; installazione npm/GitHub e account reali da verificare dopo pubblicazione/test Christian. Nessuna credenziale salvata.
