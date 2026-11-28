# Account DevPulse e GitHub

Il workspace locale è indipendente dall’identità DevPulse e dall’account GitHub attivo. Accedere a DevPulse non richiede GitHub. L’autenticazione non sincronizza i file locali nel cloud.

## Provider DevPulse

Aprire Account → Account provider setup. Inserire URL HTTPS del progetto Supabase e una chiave publishable o anon. Chiavi secret o service-role non sono accettate. Il backend supporta anche SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY; la configurazione salvata nell’app ha precedenza.

La configurazione è opzionale. Senza un progetto attivo il workspace resta utilizzabile. Questa release non include un progetto Supabase pubblico gestito da Cayn.

In Supabase Auth:
1. Abilitare email/password e conferma email; configurare SMTP per la produzione.
2. Includere il codice email (template Token) nelle email di conferma e recupero. L’app verifica il codice e imposta una nuova password senza usare token in frammenti URL.
3. Per Google abilitare il provider con client ID e secret nel dashboard Supabase.
4. Per Apple configurare Services ID, Team ID, Key ID e chiave privata nel dashboard del provider. Questi segreti non appartengono al pacchetto desktop. Rinnovare il secret secondo le scadenze Apple.
5. Autorizzare il callback desktop http://127.0.0.1:*/api/account/callback**. Il server locale usa una porta libera a ogni avvio. Su backend web usare l’URL HTTPS fisso effettivo.

OAuth usa un verificatore PKCE nel backend e un flusso casuale valido dieci minuti, vincolato al proprietario del workspace e consumabile una volta. Il browser riceve solo la conferma; i token rimangono cifrati nel database locale con la chiave protetta dal sistema operativo. Password mai salvate. Il refresh della sessione avviene nel backend.

Il logout rimuove la sessione DevPulse locale e tenta la revoca remota. Se il provider non risponde, l’app lo indica. Progetti e GitHub restano disponibili.

## GitHub

Settings → GitHub accounts mostra collegamenti salvati e account attivo. Connect account supporta token personale e flusso dispositivo. OAuth web usa PKCE e controllo del cookie di stato.

Use account verifica il token e aggiorna la connessione usata dalle richieste repository. I token non vengono restituiti al renderer. Disconnect elimina solamente la credenziale selezionata; per revocarla anche su GitHub aprire Settings → Applications o Personal access tokens. Cache, task e progetti rimangono locali.

Organizzazioni e repository private dipendono dai permessi concessi, dalle policy SSO e dalla scadenza del token. Nessuna autorizzazione aggiuntiva è presunta.

## Verifiche

I test automatici verificano isolamento, protezione dei token, conservazione dei dati, callback monouso, PKCE, validazione e origini delle richieste. Login Google/Apple, email e recupero reale richiedono un progetto Supabase e credenziali dei provider: non sono certificati da risposte simulate nei test.

Riferimenti: [password auth](https://supabase.com/docs/guides/auth/passwords), [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [Apple](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple).
