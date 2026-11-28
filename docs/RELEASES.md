# Build, installazione e aggiornamenti

## Build Windows

Usare Node.js 24, Python 3.13, npm e Git. Installare le dipendenze come indicato nel README, poi eseguire:

~~~powershell
npm.cmd run build:desktop
backend/.venv/Scripts/python.exe scripts/portable.py
~~~

La build compila TypeScript, genera il frontend, prepara Python ufficiale e assembla Electron. NSIS crea il pacchetto offline e il bootstrap che lo scarica da GitHub e controlla SHA-512. I file e SHA256SUMS.txt si trovano in release/. Non eseguire contemporaneamente il runtime di staging e la sua ricostruzione: Windows blocca gli eseguibili in uso.

L’installer conserva il percorso registrato, permette una destinazione personalizzata, crea il collegamento Start e offre quello desktop. DevPulse deve essere chiuso prima della sostituzione dei file. Errori di copia interrompono la procedura con messaggio e codice di uscita; ripetere l’installazione dopo aver corretto spazio o permessi. Non è implementato un rollback transazionale del payload.

Il profilo in AppData/Roaming/DevPulse non viene cancellato da installazioni o disinstallazioni ordinarie. La disinstallazione rimuove solo i file registrati nella build e i propri collegamenti. Le verifiche isolate possono usare /TESTINSTALL /S /D=<cartella-di-test> per evitare modifiche a collegamenti e registro; il marcatore è riconosciuto anche dalla disinstallazione.

## Un solo percorso di aggiornamento

È mantenuto l’installer NSIS personalizzato esistente. L’autoUpdater di Electron usa altri formati Windows; electron-updater si integra con metadati e convenzioni degli installer generati da electron-builder. DevPulse mantiene un solo percorso: il processo principale scarica e verifica la stessa release NSIS pubblicata.

All’avvio, se abilitato, controlla GitHub Releases di cayn-dev/DevPulse. Stable esclude prerelease; Beta include quelle pubblicate. Confronta versioni e richiede installer e manifesto nella stessa release, con URL esatti della repository prevista.

Updates mostra versione, note ed esito. Il download parte su richiesta, espone byte effettivi, supporta annullamento e verifica dimensione e SHA-256. Prima dell’installazione ricalcola l’hash. La conferma chiude DevPulse e apre NSIS sul percorso esistente; l’installer offre l’avvio finale. Nessun file del Download Manager viene eseguito automaticamente.

Le copie portatili controllano gli aggiornamenti ma non si aggiornano automaticamente sul posto. I profili sono separati dal payload, le tabelle vengono aggiunte da Alembic e i token esistenti mantengono la protezione del sistema operativo.

I checksum proteggono l’integrità rispetto alla release GitHub; non sono una firma dell’editore. Per Authenticode e reputazione Windows serve un certificato attendibile. Questa release non ne include uno.

## Pubblicare

1. Aggiornare versione in package.json, package-lock.json e API; aggiornare note e collegamenti.
2. Completare build, test e verifiche desktop con profilo isolato.
3. Eseguire portable.py quando payload e installer sono definitivi.
4. Creare tag vX.Y.Z e release GitHub in bozza.
5. Caricare Setup, Offline, Portable ZIP e SHA256SUMS.txt dalla stessa build.
6. Verificare hash e pubblicare la bozza. I client non vedono le bozze.
7. Per Beta usare un tag vX.Y.Z-beta.1 e marcarlo come prerelease.

Non sostituire gli asset di una versione pubblicata: preparare una nuova versione. Non inserire chiavi API, certificati o database nel repository o nei pacchetti.

Fonti: [Electron autoUpdater](https://www.electronjs.org/docs/latest/api/auto-updater/), [electron-builder NSIS](https://www.electron.build/v26/docs/nsis/), [Electron DownloadItem](https://www.electronjs.org/docs/latest/api/download-item).

## Note obbligatorie per ogni versione

Prima di pubblicare, aggiungere in CHANGELOG.md una voce per la versione in package.json con Novità, Correzioni, Verifiche e Limiti. Eseguire `node scripts/prepare-release.cjs` dopo portable.py: verifica i tre file e SHA256SUMS.txt, poi genera RELEASE_NOTES.md e github-release.json nella cartella release. Il comando si interrompe se mancano note, un download o un checksum valido. Usare quel testo per la nuova release GitHub; lasciare disponibili le release e gli eseguibili precedenti. Non dichiarare completati test non eseguiti.
