# Publisher verificato e distribuzione Windows

## Stato

Gli installer 0.5.0 pubblicati sono privi di firma Authenticode. Cambiare nome, URL, icona o aggiungere un checksum non verifica il publisher. Le verifiche precedenti hanno osservato blocchi di Windows Application Control su una copia aggiornata e sul disinstallatore. Non sono stati disattivati i controlli Windows.

## Percorso Microsoft Store

Per una distribuzione Store, Microsoft firma i pacchetti MSIX dopo la certificazione. È un percorso separato dall'installer EXE pubblicato su GitHub: caricare un EXE nello Store non lo firma automaticamente.

Passaggi personali:

1. Registrare l'account sviluppatore [Microsoft Store](https://storedeveloper.microsoft.com/) con la propria identità reale, completando le verifiche richieste. Se vengono richiesti pagamenti, esaminarli prima di proseguire.
2. In [Partner Center](https://partner.microsoft.com/), riservare il nome DevPulse se disponibile.
3. Fornire le informazioni legali, privacy e assistenza per la scheda prodotto. Le dichiarazioni del publisher devono essere approvate dal proprietario.

Preparazione tecnica già presente: scripts/store-package.cjs crea il pacchetto APPX usando Name, Publisher e PublisherDisplayName della Product identity. Prima della submission servono test di installazione del pacchetto, accesso ai file, avvio degli agenti, aggiornamento e certificazione. La presenza dello script non significa che l'app sia approvata dallo Store.

## Installer EXE su GitHub

Per il download diretto occorre un'identità di firma attendibile:

- Una società registrata in un paese ammesso può valutare Microsoft Artifact Signing.
- Secondo la documentazione Microsoft consultata il 5 dicembre 2026, Artifact Signing ammette organizzazioni di USA, Canada, UE e Regno Unito; i singoli sviluppatori sono ammessi solo in USA e Canada. Per un privato italiano questo percorso non è quindi automaticamente disponibile.
- Un certificato Authenticode di un'autorità riconosciuta può essere un'alternativa, secondo i requisiti del fornitore. Identificazione, contratto e costi spettano al proprietario.

La firma certificata non garantisce immediata reputazione SmartScreen. Le policy aziendali possono comunque imporre restrizioni. Non usare certificati autofirmati come soluzione per gli utenti pubblici e non chiedere loro di disabilitare le protezioni.

## Preparazione tecnica

Per un certificato installato in CurrentUser/My, la build esistente accetta DEVPULSE_SIGN_CERT_SHA1, DEVPULSE_SIGNTOOL e DEVPULSE_REQUIRE_SIGNING=1. Non inserire mai file PFX, password o chiavi private nei sorgenti. Un servizio remoto di firma richiede un adattatore alla pipeline: attualmente scripts/windows-sign.cjs gestisce il certificato nel sistema locale.

Il controllo finale deve includere app, installer online/offline, disinstallatore e codice nativo contenuto nel pacchetto, comprese le dipendenze. I checksum devono essere prodotti dopo la firma. Testare installazione pulita, aggiornamento con conservazione dei dati e disinstallazione su Windows con i controlli attivi. Registrare l'esito prima di pubblicare v1.0 stabile.

Fonti: [Opzioni di firma Microsoft](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), [Smart App Control](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control), [Reputazione SmartScreen](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation).
