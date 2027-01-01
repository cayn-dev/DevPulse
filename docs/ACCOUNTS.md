# Account DevPulse: attivazione del servizio

L'identità DevPulse è separata dai permessi GitHub e dai file del workspace. Il login non carica o sincronizza automaticamente i progetti nel cloud.

## Stato attuale

Stato aggiornato al 1 gennaio 2027: il progetto Supabase DevPulse Accounts è **in pausa**. Perciò il servizio account non è raggiungibile e email/password, invio dei codici e OAuth non sono al momento disponibili. Il progetto va ripreso dalla dashboard Supabase prima di ripetere i controlli.

Storico: il login email/password con codice OTP è stato verificato con un account reale il 2026-12-08, quando il progetto era attivo. Google e GitHub risultavano abilitati nel provider, ma i rispettivi callback OAuth non erano stati verificati end-to-end. Apple è disattivato su scelta del proprietario. I test automatici del servizio account usano anche risposte simulate e non certificano la disponibilità dei provider reali.

## Configurazione centralizzata

Un amministratore configura un unico progetto Supabase per DevPulse. Gli utenti dell'app non devono creare progetti Supabase o inserire chiavi.

Nel progetto Vercel del workspace configurare:

| Variabile server | Contenuto |
| --- | --- |
| SUPABASE_URL | URL HTTPS del progetto Supabase |
| SUPABASE_PUBLISHABLE_KEY | Chiave publishable, oppure la vecchia anon; mai secret/service-role |
| DEVPULSE_WEB_SESSION_KEY | chiave Base64 già configurata come segreto server su Vercel Production; il gateway account ne deriva una chiave separata |

Il gateway è api/account-gateway.mjs. Le sessioni web sono cifrate in cookie Secure/HttpOnly, con scadenza, controllo Origin sulle scritture e refresh sul server. La chiave account è derivata con un dominio separato dalla chiave master Vercel; ruotare la chiave master invalida le sessioni attive. Password e token del provider non sono restituiti al JavaScript dell'interfaccia. Il callback usa PKCE e un cookie di flusso valido dieci minuti.

L'app desktop scopre URL e chiave **pubblica** da /api/account-gateway?route=configuration sull'host DevPulse prestabilito. Questi due dati sono pubblicabili per progetto del provider: non sono la chiave privata dell'AI. L'app rifiuta chiavi secret/service-role e host diversi da Supabase. Il backend conserva i token desktop cifrati con la chiave protetta dal sistema operativo.

La configurazione desktop esplicita, in Account → Advanced → Custom account provider, resta disponibile per installazioni autonome. SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY nel backend sono un'alternativa; il file account-provider.json ha precedenza.

## Passaggi personali del proprietario

1. Accedere o registrarsi su [Supabase](https://supabase.com/dashboard/sign-in), verificare l'email e creare il progetto DevPulse. Conservare personalmente password, codici di recupero e MFA. Il progetto può iniziare sul piano gratuito; costi o abbonamenti aggiuntivi vanno valutati dal proprietario.
2. Per inviare email a utenti esterni e modificare i template OTP, attivare un servizio SMTP e verificare un dominio posseduto tramite DNS. Il servizio email predefinito Supabase è limitato agli indirizzi dei membri del progetto, non consente la personalizzazione dei template sul piano gratuito e non è un servizio di produzione. Non disabilitare la conferma email per aggirare questo requisito.
3. Per Google, accedere alla console Google Cloud, configurare il consenso OAuth, il client Web e gli eventuali requisiti di pubblicazione/verifica.
4. Per Apple, avere l'account Apple Developer appropriato, configurare Sign in with Apple, Services ID e dominio, e gestire le chiavi e la loro scadenza. La registrazione o l'eventuale costo richiedono l'intervento del proprietario.
5. Per GitHub, registrare l'app OAuth nell'account cayn-dev. Il login identifica l'utente; l'accesso ai repository resta una connessione separata con i propri permessi.

I secret OAuth e SMTP si inseriscono direttamente nel dashboard Supabase. Non vanno in chat, nel frontend, nell'installer o nel repository. La chiave privata dell'AI resta nel backend del servizio AI; un'eventuale chiave già esposta va revocata e sostituita nel gestore dei segreti.

## Configurazione pronta da applicare

config/accounts/auth.json contiene URL del sito, callback consentiti, conferma email, lunghezza minima password e template. I template sono disponibili anche separatamente in confirmation.html e recovery.html: includono il codice {{ .Token }} che l'app verifica senza token nel frammento URL.

L’URL del sito e i callback web/desktop sono già stati salvati nel progetto Supabase DevPulse Accounts.

Anteprima delle impostazioni (non cambia il progetto):

~~~powershell
node scripts/configure-accounts.mjs PROJECT_REF
~~~

Con un token di gestione già disponibile nell'ambiente locale SUPABASE_ACCESS_TOKEN, aggiungere --apply per applicare e rileggere i valori. Il comando preserva i redirect già registrati e non stampa i secret del progetto. In alternativa copiare le impostazioni nei rispettivi campi del dashboard.

I callback delle app Google, Apple e GitHub puntano al callback mostrato da Supabase, https://PROJECT_REF.supabase.co/auth/v1/callback. La allow list Supabase contiene il ritorno HTTPS al gateway DevPulse e il callback locale con porta variabile. Non aggiungere wildcard su domini esterni.

Dopo aver salvato le variabili Vercel, eseguire un nuovo deployment. Verificare che /api/account-gateway mostri configured:true e che compaiano solo i provider attivati.

## Verifica prima di dichiarare stabile

- Registrazione di un indirizzo esterno al team; ricezione e verifica codice; login e logout.
- Password errata, codice errato/scaduto, recupero password e nuova autenticazione.
- Google, Apple e GitHub da browser e desktop; annullamento, scadenza e riuso del callback.
- Refresh e revoca delle sessioni; assenza di password e token nei log, nel frontend e nelle risposte API.
- Conservazione di file, progetti e connessioni repository dopo logout.

## Collegamenti GitHub

Settings → GitHub accounts gestisce le connessioni repository. Scollegare una credenziale conserva i progetti e il profilo locale. Per revocarla anche su GitHub usare Settings → Applications o Personal access tokens. Repository private e organizzazioni dipendono dai permessi e dalle policy SSO concessi dall'utente.

Fonti: [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [template email](https://supabase.com/docs/guides/auth/auth-email-templates), [redirect](https://supabase.com/docs/guides/auth/redirect-urls), [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [Apple](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple), [GitHub](https://supabase.com/docs/guides/auth/social-sign-in/auth-github).
