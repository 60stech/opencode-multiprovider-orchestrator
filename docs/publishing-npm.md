# Pubblicazione npm — @60stech/opencode-multiprovider-orchestrator

Workflow: `.github/workflows/publish-npm.yml`

La pubblicazione automatica usa **npm trusted publishing (OIDC)** da GitHub Actions: nessun `NPM_TOKEN`, nessun segreto npm salvato in GitHub.

## Prima versione: pubblicazione manuale obbligatoria

Il trusted publisher npm si collega a un pacchetto già esistente. Quindi la **prima versione** va pubblicata manualmente da Christian, proprietario dell’organizzazione npm `60stech`, con account npm e 2FA:

```powershell
npm login
npm whoami
npm test
npm pack --dry-run
npm publish --access public
```

Controlla prima l’elenco file di `npm pack --dry-run`: niente credenziali, token, `.env`, backup o dati personali.

## Collegare trusted publisher dopo la prima pubblicazione

Su npmjs.com apri il pacchetto `@60stech/opencode-multiprovider-orchestrator` → **Settings** → **Trusted Publisher** → **GitHub Actions** e imposta:

- Organization or user: `60stech`
- Repository: `opencode-multiprovider-orchestrator`
- Workflow filename: `publish-npm.yml`
- Environment name: `npm`

Su GitHub crea/configura **Settings → Environments → `npm`**:

- required reviewers: Christian (approvazione manuale prima della pubblicazione);
- deployment branches/tags: solo tag protetti `v*` (se disponibile nel piano GitHub);
- nessun secret `NPM_TOKEN`: non serve e non va aggiunto.

## Pubblicazioni successive

1. Aggiorna `version` in `package.json` e `package-lock.json`.
2. Aggiorna changelog/guida se serve.
3. Crea tag `vX.Y.Z` uguale alla versione, oppure pubblica una GitHub Release con quel tag.
4. Approva l’environment `npm` quando GitHub lo richiede.
5. Il workflow esegue `npm ci`, `npm test`, verifica tag = versione package, `npm pack --dry-run`, poi:

```bash
npm publish --access public --provenance
```

Permessi workflow: solo `contents: read` e `id-token: write`. Se la stessa versione risulta già pubblicata, il workflow salta la pubblicazione duplicata.
