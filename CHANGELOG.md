# DevPulse — storico delle versioni

Le versioni pubblicate sono immutabili. Ogni nuova release include note, installer online, installer offline, archivio portatile e checksum della stessa build. I prerequisiti esterni e le verifiche non completate sono indicati esplicitamente.

## [Unreleased] — preparazione della versione stabile

### Novità

- Chat condivisa DevPulse per Codex, Claude Agent e Cursor: il transcript rimane unico nell’app, con sessioni native separate per provider. Il cambio agente richiede conferma e trasferisce fino a 24 messaggi recenti, massimo 30.000 caratteri, insieme al progetto selezionato al messaggio successivo.
- Pagina Environments Vercel con aggiunta, sostituzione e rimozione delle variabili. I valori Secret sono write-only nell’interfaccia; Config e Secret restano distinguibili per tipo e ambiente.
- Controllo dei deployment Vercel attivi con annullamento confermato, oltre a trigger, log e redeploy già presenti.
- Gateway web Vercel instradato per le nuove azioni; nessun valore di variabile viene restituito alla UI.
- Gateway account web con cookie cifrati HttpOnly, accesso email/password, verifica email, recupero password e OAuth PKCE.
- Configurazione centralizzata degli account per il desktop e login GitHub come identità separata dai permessi repository.
- Template email DevPulse, impostazioni Supabase riproducibili e guida dei passaggi riservati al proprietario.

### Correzioni

- Il profilo conserva il nome corrente; nomi vuoti non vengono inviati al provider.
- Sessioni account revocate vengono rimosse senza cancellare progetti o connessioni GitHub.
- Il workspace resta accessibile quando il servizio account non è ancora configurato.

### Verifiche

- Compilazione frontend TypeScript/Vite completata, moduli FastAPI importati, sintassi Python compilata e `git diff --check` superato per questa revisione. Non sono stati eseguiti test automatici in questo passaggio.
- 53 test backend passati, inclusi callback GitHub, configurazione gestita e conservazione dei dati dopo revoca.
- 9 test gateway passati, inclusi Origin, cookie cifrati, PKCE, refresh, verifica email e recupero password.
- Build TypeScript/Vite completata; 2 test dei file e repository web passati; endpoint pubblicato e schermata account controllati nella preview.
- I test del servizio account usano un provider simulato e non certificano la disponibilità dei provider reali.

### Limiti

- Il cambio agente invia contesto solo dopo conferma e insieme al messaggio seguente. I provider mantengono le proprie sessioni; non è una sincronizzazione delle cronologie interne tra Codex, Claude e Cursor.
- Le nuove azioni Vercel sono state compilate e controllate staticamente; non sono state ancora provate con un token live, né è stata pubblicata una nuova build desktop o web con queste modifiche.
- Questo lavoro resta in preparazione: GitHub pubblica ancora 0.5.0, non esiste tag v1.0.0 e la firma Windows non è configurata. Apple resta disattivato.
- Progetto Supabase DevPulse Accounts creato in Europa; callback web/desktop configurati e SMTP Resend attivo. Il flusso email/password, codice OTP e verifica dell'indirizzo è stato completato con un account reale il 2026-12-08.
- Google e GitHub risultano configurati come provider Supabase, ma i rispettivi accessi OAuth non sono ancora stati verificati end-to-end. Apple resta disattivato su scelta del proprietario, che non dispone di un account Apple Developer.
- Le variabili Supabase sono configurate in Vercel Production; il completamento del login email è stato osservato sulla preview pubblicata.
- Nessuna nuova release Windows pubblicata; firma del publisher e verifiche finali di installazione ancora da completare.
- Questa voce non equivale al rilascio di v1.0 stabile.

## [0.5.0] — 2026-11-28

### Novità

- Interfaccia OLED nera, scritte bianche e grigi neutri. Vetro discreto nella navigazione e nella scheda di ripresa del lavoro; nessun accento blu o viola nell’interfaccia.
- Home dedicata a progetti, sessioni recenti, connessioni e attività, con stati vuoti utilizzabili.
- Download Manager desktop: avanzamento e velocità reali, pausa/ripresa quando supportate, annullamento, riprova, storico e apertura esplicita dei file.
- Sezione Updates con canali Stable/Beta, note della release, verifica dimensione e SHA-256, conferma dell’installazione sul percorso esistente.
- Avvio con stato dell’inizializzazione reale, gestione errori e possibilità di riprovare.
- Account DevPulse separato da GitHub tramite Supabase Auth configurabile; email, verifica, recupero password e Google/Apple quando abilitati nel provider.
- Più collegamenti GitHub salvati nel workspace, con cambio dell’account attivo e credenziali cifrate nel backend.
- Controlli periodici facoltativi di repository e deployment mentre l’app è aperta; storico e notifiche dei nuovi errori di build.
- Preferenze desktop persistenti, scelta della cartella download, ricerca e selezione di Visual Studio Code.
- Installer con identità visiva aggiornata, percorso selezionabile e collegamento desktop facoltativo.

### Correzioni

- Barre di ricerca, filtri, card, schede e pannelli dell’editor adattati agli schermi stretti.
- Percentuali dei grafici arrotondate e palette dei grafici uniforme.
- Scollegare GitHub conserva progetti, conversazioni, attività e profilo locale.
- Stati chiari e collegamenti di ritorno per repository o sessioni non più disponibili.
- Cambi rapidi alle preferenze salvati in sequenza senza perdere le impostazioni precedenti.
- Caricamento delle sezioni all’interno della struttura dell’app, senza far scomparire la navigazione.

### Verifiche

- 49 test backend, inclusa migrazione dal database precedente con conservazione di profilo e progetto.
- 10 test desktop per sicurezza, preferenze, download, aggiornamenti e controlli periodici.
- 3 test per file e repository nel browser e sessione Vercel.
- 38 schermate a 6 larghezze in tema scuro e a 2 larghezze in tema chiaro; nessuna sovrapposizione rilevata nelle pagine verificate.
- Progetto, creazione/modifica/salvataggio file, ricaricamento, task, esecuzione workflow e ricerca rapida provati nel browser.
- 24 schermate nel runtime Electron dai sorgenti e nell’app dopo installazione pulita; API autenticata, editor, controllo reale delle release e download pubblico reale.
- Installer finale completato con codice 0; sostituzione del payload 0.4.0 con 0.5.0 sullo stesso percorso, conservando file utente e progetto.
- Preview Vercel pubblicata e verificata su desktop e mobile.

### Limiti e configurazione

- Gli eseguibili non sono firmati Authenticode. L’installazione pulita e il relativo avvio sono riusciti nella verifica finale; Windows Application Control ha invece bloccato l’avvio della copia aggiornata e del relativo uninstaller. L’aggiornamento completo e la disinstallazione restano da certificare su un ambiente autorizzato. Non è stato disattivato alcun controllo Windows.
- Per email, Google e Apple serve configurare un progetto Supabase e i provider. La release non fornisce un servizio account pubblico già attivo e non sincronizza i file nel cloud.
- Gli agenti richiedono runtime e credenziali propri. Non sono state verificate conversazioni live con tutti i provider né operazioni di scrittura reali su GitHub/Vercel durante questo rilascio.
- L’AI gestita richiede quota e fatturazione del servizio attive; le chiavi rimangono nel backend. Nessuna chiave privata è inclusa nei download.
- L’aggiornamento usa l’installer NSIS e conserva il profilo; non include rollback transazionale dei file. Le copie portatili si aggiornano manualmente.

[Preview web](https://devpulse-workspace-cayn176.vercel.app/) · [Dettaglio delle verifiche](https://github.com/cayn-dev/DevPulse/releases/download/v0.5.0/VERIFICATION.md)

## [0.4.0] — 2026-11-16

### Novità

- Dashboard OLED, interazioni animate e rispetto della riduzione del movimento.
- Workspace web con creazione progetti, importazione e download file, workflow, consultazione GitHub e collegamento Vercel.
- Download Windows: installer online, pacchetto offline, ZIP portatile e checksum.

### Limiti

- Eseguibili senza firma Authenticode; CLI degli agenti e Git locale disponibili tramite desktop configurato.

Questa voce riporta le note già pubblicate, senza attribuire a questa versione le verifiche effettuate per 0.5.0.

[Release originale](https://github.com/cayn-dev/DevPulse/releases/tag/v0.4.0)


## [0.3.1]

- Guide guidate per Codex, Claude e Cursor con verifica del runtime e apertura della chat.
- DevPulse AI gestito dal server con accesso GitHub e limiti di utilizzo.
- Preparazione delle versioni firmate e dei pacchetti per Microsoft Store.

## [0.3.0] — Pulse Relay

Introduces a geometric DevPulse mark, graphite and paper themes, persistent system theme selection, teal and steel accents, responsive layouts and keyboard focus handling for dialogs. The overview includes workspace signals. Tasks now carry due dates, labels and a local change history. Projects have an inspector for metadata, associated sessions and tasks. The activity ledger combines project, agent, workflow, task and deployment events.

The Windows release includes a small internet installer and a standalone offline installer. The bootstrap downloads the exact release package and checks its SHA-512 digest. The desktop API uses the official Windows Python executable.

## [0.2.0]

Introduced the local desktop workspace, native coding-agent adapters, project editor, Git operations, GitHub repository assistant, tasks and workflows, deploy management and browser preview.
