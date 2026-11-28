# Running Intelligence

Dashboard personale per corse Garmin, analisi dei ritmi FIT e previsioni gara.

## Account e dati

- L'accesso usa nome utente e password; gli account esistenti possono continuare a entrare con l'email. La registrazione non richiede né invia email.
- Le attività vengono salvate con l'ID dell'account autenticato; le API ricavano l'ID dal token e le policy RLS limitano la lettura al proprietario.
- Ogni runner collega la propria chiave Garmin nella sezione **Il tuo account Garmin**. La chiave viene verificata e salvata cifrata con AES-256-GCM; non viene mai restituita al browser.
- Il profilo proprietario già esistente mantiene le attività e può continuare a usare la connessione Garmin legacy configurata in `GARMIN_PERSONAL_API_KEY`. I nuovi profili non possono usare quella chiave.
- Per mantenere il vecchio storico, il proprietario accede con l'email già associata all'account Supabase esistente. Se non ricorda la password, usa **Reimposta password** inserendo quell'email. I nuovi account scelgono un nome utente (3–24 caratteri) e una password di almeno 6 caratteri; il collegamento Garmin si configura dopo l'accesso.

## Variabili d'ambiente

Vedere `.env.example`. Le variabili `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` sono pubbliche e servono per Auth nel browser; la chiave anonima non sostituisce le policy RLS. `SUPABASE_SERVICE_ROLE_KEY` e `GARMIN_CREDENTIALS_ENCRYPTION_KEY` restano solo lato server. La chiave di cifratura deve essere una stringa Base64 che rappresenta 32 byte e non va ruotata senza ricifrare le credenziali salvate.

## Sviluppo

```bash
npm install
npm run typecheck
npm run build
```

Le migrazioni `20261128165728_multi_account_auth.sql` e `20261128190000_username_login.sql` creano i profili, abilitano le policy di lettura per proprietario e gestiscono il login con nome utente. Sono già state applicate al progetto Supabase collegato.

Le analisi di passo usano campioni FIT, escludono pause e recuperi identificabili e mostrano quante attività hanno campioni disponibili. L'importazione Garmin è riprendibile e usa chiavi univoche per evitare duplicati.

