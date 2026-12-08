# DevPulse 0.5.0 — consegna e verifiche

Data: 28 novembre 2026. Repository: cayn-dev/DevPulse. Architettura mantenuta: Electron 45, React/TypeScript, FastAPI/SQLAlchemy e installer NSIS personalizzato.

## Verifica successiva — 8 dicembre 2026

Questa verifica aggiorna lo stato dei servizi dopo la pubblicazione della 0.5.0; non costituisce una release stabile.

- Account pubblico: endpoint configurato; email, Google e GitHub risultano attivi. L’accesso email è riuscito sulla preview e l’indirizzo risulta verificato. L’avvio OAuth live reindirizza a Google e GitHub; non è stato completato un accesso con callback per ciascun provider. Apple resta disattivato su scelta del proprietario.
- DevPulse AI gestita: endpoint disponibile. Una nuova chiave OpenAI è stata salvata in Vercel Production e il redeploy successivo risulta Ready. Non è stata inviata un’inferenza a pagamento. La revoca della chiave precedente non è stata verificata dal backend e va confermata nell’account OpenAI.
- Codex: handshake locale con Codex App Server riuscito, account autenticato e due modelli rilevati; non è stato inviato alcun prompt.
- Claude e Cursor: Claude Code CLI è presente, ma il runtime DevPulse Claude usa l’Anthropic Agent SDK con API key separata e non è stato provato con una chiave. Cursor Agent CLI non è installato in questo ambiente, quindi non è stato possibile verificare l’ACP live.
- Verifiche automatiche: 53 test backend e 19 test Node superati. Lint frontend con esito positivo e avvisi; build frontend completata con avviso sui chunk dell’editor superiori a 500 kB.
- Distribuzione: GitHub pubblica ancora la 0.5.0; non esiste tag v1.0.0. Gli installer diretti restano non firmati. La pubblicazione Microsoft Store è rinviata al passaggio finale richiesto dal proprietario.

## Lavoro in corso — 8 dicembre 2026

- **Conversations** ora ha una chat DevPulse condivisa. La cronologia resta nel workspace locale; Codex, Claude e Cursor mantengono sessioni native distinte. Il passaggio tra provider chiede conferma e invia fino a 24 messaggi recenti (30.000 caratteri) insieme alla richiesta successiva. Nessun trasferimento avviene al solo cambio di selezione.
- **Vercel Environments** ora include create, replace e delete delle variabili; non mostra valori salvati e richiede un valore nuovo per sostituirli. Deployment details aggiunge l’annullamento confermato dei build ancora attivi. Le route corrispondenti sono state aggiunte anche al gateway web.
- Build frontend TypeScript/Vite completata; moduli FastAPI importati, compilazione Python e controllo whitespace completati. Nessun test automatico è stato eseguito in questo passaggio e nessuna operazione live è stata lanciata su agenti o Vercel.
- Queste modifiche non sono ancora in una release GitHub o in una preview Vercel. Il prodotto pubblicato resta 0.5.0; la v1.0, l’installer firmato e Microsoft Store richiedono ulteriore completamento e verifica.

## Risultato

L’interfaccia usa nero OLED, bianco e grigi neutri. Vetro e riflessi sono concentrati su navigazione e ripresa del progetto; gli altri contenuti mantengono superfici semplici. Sono stati rimossi gli accenti blu/viola, incluso il selettore del colore. Il tema chiaro resta disponibile e neutro. Il codice conserva l’evidenziazione della sintassi nell’editor.

La home usa progetti, sessioni, connessioni, attività e deployment del workspace corrente. Navigazione, ricerca rapida, stati vuoti, errori e caricamenti restano utilizzabili anche senza integrazioni configurate. I moduli nuovi utilizzano servizi reali del processo desktop; nel browser le funzioni riservate al computer mostrano il collegamento al download.

## Funzioni aggiunte o corrette

| Area | Risultato | Prerequisiti o limiti |
| --- | --- | --- |
| Layout | Filtri e campi con selettori corretti, contenitori adattabili, tabelle con scorrimento interno, editor leggibile su pannelli stretti | Verificati alle larghezze elencate sotto |
| Download Manager | DownloadItem isolato, byte/velocità, pausa/ripresa, annullamento, riprova, storico e apertura esplicita | Solo indirizzi HTTPS pubblici dei provider ammessi; ripresa dipende dal server |
| Updates | Versioni e canali GitHub, note, download reale, verifica dimensione/SHA-256, ricontrollo prima dell’avvio di NSIS | Installer non firmato; avvio bloccabile da Windows; portatile aggiornato manualmente |
| Avvio | Fasi collegate a directory, backend, sessione e interfaccia; errore con riprova | Splash non sottoposta a un collaudo visivo completo dell’eseguibile installato |
| Account DevPulse | Identità indipendente, email/password, verifica e recupero via codice, OAuth PKCE Google/Apple, token cifrati | Progetto Supabase e provider da configurare; nessun servizio account pubblico gestito incluso |
| GitHub | Più credenziali salvate; attivazione verificata; disconnessione conserva dati locali | Permessi e revoca remota dipendono da GitHub; operazioni live multiaccount non eseguite in questa verifica |
| Preferenze | Impostazioni persistenti e scritture in sequenza; cartella download e percorso VS Code scelti dall’utente | Avvio automatico soggetto alle impostazioni Windows |
| Automation | Controlli periodici reali per repository e deployment, storico e notifiche dei nuovi errori | Solo mentre DevPulse è aperto, facoltativi e disattivati inizialmente |
| Installer | Identità grafica, percorso, collegamenti opzionali, controllo dei file in uso, disinstallazione limitata al payload | Installazione pulita verificata; avvio della copia aggiornata e uninstaller bloccati da Application Control; nessun rollback transazionale |
| Release | Setup, Offline, Portable ZIP, checksum, CHANGELOG e generazione delle note con convalida degli asset | Ogni versione deve avere note nuove; nessun asset pubblicato viene sostituito |

Gli agenti Codex, Claude e Cursor e gli strumenti Git/Vercel esistenti sono stati mantenuti. Le credenziali e i runtime richiesti non vengono simulati. La connessione a un account non implica sincronizzazione cloud dei file o importazione universale delle conversazioni dagli editor esterni.

## Verifiche eseguite

- Backend: 49 test superati. Inclusi isolamento delle identità, credenziali cifrate, callback PKCE monouso, disconnessione non distruttiva e migrazione Alembic dal database 0006 a 0007. Il test di migrazione mantiene utente, credenziale, registrazione del progetto e file README.
- Desktop: 10 test superati. Controlli IPC/URL, preferenze persistenti e concorrenti, ciclo dei download, selezione delle release, blocco per checksum errato e comportamento dei controlli periodici.
- Web: 3 test superati per file con conflitti di scrittura, repository e raccolte, sessioni cifrate Vercel e controllo origine.
- TypeScript e build native/web completate. Il controllo statico non segnala errori; rimangono avvisi nel codice preesistente. La build avverte della dimensione del pacchetto dell’editor Monaco.
- Layout: 38 route a 320, 390, 760, 981, 1152 e 1440 px nel workspace di esempio scuro; 38 route a 390 e 1152 px nel workspace personale chiaro. Nessun caricamento fallito, sovrapposizione rilevata o scorrimento orizzontale dell’intera pagina nei report finali. Tabelle e tab possono scorrere internamente.
- Palette: controllo dei colori effettivamente applicati alle 38 pagine, escluso il contenuto dell’editor; nessun accento cromatico rimasto nei contenuti verificati.
- Browser con contesto isolato: creazione progetto, creazione e modifica file, salvataggio e ricaricamento; creazione task e cambio stato persistente; creazione workflow, anteprima, esecuzione e task risultante; ricerca rapida e ricaricamento della route.
- Runtime Electron avviato dai sorgenti: 24 schermate, API locale autenticata, creazione progetto ed editor; salvataggio preferenze, rifiuto URL non sicuro, controllo GitHub Releases e download reale del file pubblico di checksum.
- Produzione Vercel: otto route a 390 e 1152 px, aperte senza sessione di gestione Vercel; interfaccia caricata senza errori. Preview: https://devpulse-workspace-cayn176.vercel.app/.

## Verifiche Windows finali e limiti

La build finale dell’installer offline è stata eseguita in una cartella isolata con /TESTINSTALL: uscita 0, file installati e hash dell’eseguibile uguale al payload. L’app installata ha completato il controllo delle 24 route, API autenticata, creazione progetto, editor, preferenze, controllo release e download pubblico; uscita 0.

Un secondo controllo ha preparato il payload reale 0.4.0 dall’archivio portatile pubblicato, aggiungendo un file utente e un progetto di prova. L’installer 0.5.0 ha aggiornato lo stesso percorso, sostituito correttamente l’eseguibile e mantenuto entrambi i file. La migrazione del database dal vecchio schema è verificata separatamente nei test backend.

Windows Application Control ha però bloccato l’avvio dell’eseguibile nella cartella aggiornata, pur avendo lo stesso hash della build, e il relativo uninstaller. Alcuni tentativi preliminari erano stati bloccati anche nell’installazione pulita. Nessun criterio Windows è stato modificato o aggirato. Il risultato positivo su una cartella non dimostra che il download e l’avvio siano autorizzati su ogni PC.

Restano da verificare: avvio dopo aggiornamento in un ambiente autorizzato, installazione avviata direttamente dal pulsante Updates, disinstallazione e conservazione del profilo al termine di questi passaggi. I controlli isolati evitano modifiche ai collegamenti e al registro reali. La firma Authenticode attendibile e la verifica della distribuzione/reputazione Windows sono ancora necessarie; il checksum non elimina gli avvisi del sistema. Gli eseguibili finali risultano NotSigned.

Non sono stati eseguiti login live Google/Apple, invio email e recupero password con un servizio Supabase reale. Non sono state effettuate nuove inferenze a pagamento, conversazioni con ogni agente o modifiche live su repository/deployment esterni. La quota del servizio AI gestito deve essere disponibile; un errore di quota non può essere risolto dal tema o dal frontend.

## Sicurezza e dati

Nessuna chiave API privata è pubblicata nel frontend o negli installer. Le nuove credenziali utente rimangono nel backend locale, cifrate con protezione del sistema operativo. La chiave del servizio AI gestito appartiene all’ambiente server del gestore. Una chiave precedentemente condivisa in chat deve essere revocata e sostituita direttamente nel servizio: non viene riprodotta in questa consegna.

Le migrazioni sono additive. La disconnessione GitHub e il logout DevPulse non eliminano progetti, task o conversazioni. Browser e desktop conservano i dati separatamente sul dispositivo; la release non promette sincronizzazione dei file tra dispositivi.

## Documentazione

- [Storico versioni](../CHANGELOG.md)
- [Account e OAuth](ACCOUNTS.md)
- [Build, installer, aggiornamenti e note obbligatorie](RELEASES.md)
- [Provider AI](AI_INTEGRATIONS.md)
- [Sicurezza](SECURITY.md)
