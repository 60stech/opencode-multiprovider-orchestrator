# Sicurezza

- Nessuna credenziale viene chiesta, salvata o trasmessa dal plugin.
- La configurazione contiene solo provider, modelli, endpoint e nomi di variabili ambiente.
- Login OAuth e API key restano in OpenCode, nel provider o nelle variabili ambiente dell'utente.
- Il server Web locale ascolta solo su `127.0.0.1`.
- Installazioni e aggiornamenti proposti dal wizard richiedono consenso esplicito e mostrano prima il comando.
- Niente aggiramento di termini, limiti, account multipli o token riusati.
- Prima dell'uso reale: prova in un progetto separato, usa `--dry-run`/`--mock`, leggi il diff e verifica l'export senza credenziali.

Per segnalare un problema di sicurezza, apri una issue senza includere segreti, token o dati personali.
