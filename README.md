<p align="center">
  <img src="frontend/public/brand/tile.svg" width="72" alt="DevPulse logo">
</p>

<h1 align="center">DevPulse</h1>

<p align="center"><strong>Il tuo workspace per sviluppare con agenti AI, codice locale e strumenti di delivery, tutto in un’unica applicazione.</strong></p>

<p align="center">
  <a href="https://github.com/cayn-dev/DevPulse/releases/download/v0.5.0/DevPulse-Setup-0.5.0-x64.exe">Scarica DevPulse per Windows</a>
  · <a href="https://github.com/cayn-dev/DevPulse/releases">Tutte le release</a>
  · <a href="https://devpulse-ai-cayn176.vercel.app/">Apri la preview web</a>
</p>

<p align="center"><em>Versione desktop 0.5.0 · Windows x64</em></p>

<p align="center">
  <img src="docs/images/workspace-0.5.png" alt="Schermata del workspace DevPulse" width="100%">
</p>

## Cos’è DevPulse

DevPulse è un workspace desktop pensato per riunire nello stesso ambiente il lavoro quotidiano sul software: progetti e file locali, agenti di coding, GitHub, attività e deployment. Invece di passare continuamente tra editor, terminale, dashboard e strumenti AI, puoi gestire il flusso di lavoro da un’unica interfaccia e mantenere il contesto organizzato per progetto.

L’applicazione combina un’interfaccia React/TypeScript con un backend locale. I progetti e i dati di lavoro vengono gestiti sul tuo computer; quando colleghi servizi esterni, DevPulse comunica con i provider in base alle integrazioni e alle credenziali che configuri.

## Cosa puoi fare

- **Gestire progetti e codice:** aprire una cartella esistente o clonare un repository, esplorare e modificare file con Monaco Editor, controllare le differenze e aprire il progetto in VS Code.
- **Collaborare con agenti AI:** collegare Codex App Server, Claude Agent SDK o Cursor ACP e seguire le conversazioni nel contesto del progetto.
- **Usare DevPulse AI:** interrogare il workspace tramite Ollama in locale o provider API compatibili; esaminare le modifiche proposte e confermare la pubblicazione su GitHub.
- **Lavorare con GitHub e Git:** consultare repository, pull request, issue e GitHub Actions; controllare branch e commit e isolare il lavoro tramite worktree.
- **Organizzare task e automazioni:** tenere traccia di attività, priorità, scadenze e stato, consultare lo storico e avviare workflow locali con conferma.
- **Seguire i deployment:** collegare Vercel per consultare build e log, avviare o ripetere deployment, annullare build in corso e gestire le variabili d’ambiente senza esporre i valori segreti.
- **Personalizzare il workspace:** usare la ricerca rapida con `Ctrl+K`, scegliere tema chiaro, scuro o di sistema e adattare densità e movimento dell’interfaccia.

## Un flusso di lavoro, dal progetto al deployment

1. Apri o crea un progetto e collega il repository GitHub, se necessario.
2. Scegli come lavorare: modifica il codice nell’editor integrato, aprilo in VS Code oppure avvia una conversazione con un agente compatibile.
3. Esamina le modifiche, il branch e lo stato del lavoro; organizza i prossimi passi con task e automazioni.
4. Quando sei pronto, consulta le informazioni del deployment e avvia l’operazione desiderata tramite l’integrazione Vercel.

Le integrazioni sono opzionali: puoi usare le funzioni locali senza collegare tutti i servizi. Le funzionalità disponibili dipendono dagli strumenti installati, dai provider configurati e dai permessi concessi.

## Agenti e integrazioni

DevPulse supporta diversi modi di lavorare con gli strumenti AI e i servizi di sviluppo:

| Integrazione | Utilizzo |
|---|---|
| Codex App Server | Collegare Codex e lavorare con le conversazioni dell’agente. |
| Claude Agent SDK | Usare Claude tramite SDK e una chiave API Anthropic; la fatturazione API è separata dall’abbonamento Claude. |
| Cursor ACP | Collegare Cursor tramite il protocollo ACP. |
| Ollama e provider API | Configurare il modello usato da DevPulse AI, anche con modelli eseguiti localmente tramite Ollama. |
| GitHub | Accedere a repository e funzioni GitHub con le autorizzazioni configurate. |
| Vercel | Consultare e gestire build e deployment dei progetti collegati. |

Le guide di configurazione sono disponibili in [AI_INTEGRATIONS.md](docs/AI_INTEGRATIONS.md). Per le impostazioni degli account DevPulse consulta [ACCOUNTS.md](docs/ACCOUNTS.md).

## Privacy e controllo

DevPulse è progettato per mantenere sul computer il backend e i dati locali del workspace. Le credenziali dei servizi collegati vengono gestite dall’app e i valori Secret delle variabili d’ambiente Vercel non vengono mostrati nell’interfaccia. Le operazioni verso servizi esterni richiedono le integrazioni e i permessi corrispondenti; prima di concedere accesso, verifica sempre gli scope richiesti dal provider.

Per maggiori informazioni consulta la [documentazione sulla sicurezza](docs/SECURITY.md).

## Preview web

Puoi visitare [DevPulse AI Web](https://devpulse-ai-cayn176.vercel.app/) per provare la chat e visualizzare la preview nel browser. La preview include un workspace di esempio isolato e permette di esplorare alcune operazioni locali simulate nel browser: non sostituisce l’app desktop né dà accesso ai file del tuo computer.

## Documentazione

- [Storico delle versioni](CHANGELOG.md)
- [Integrazioni AI e sincronizzazione](docs/AI_INTEGRATIONS.md)
- [Account DevPulse](docs/ACCOUNTS.md)
- [Sicurezza e gestione dei dati](docs/SECURITY.md)
- [Architettura del progetto](docs/ARCHITECTURE.md)

## Sviluppo

Per avviare DevPulse dai sorgenti sono richiesti Node.js 24, npm, Git e Python 3.13. Su Windows, dalla cartella del repository:

```powershell
py -3.13 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt -r backend/requirements-desktop.txt
npm.cmd ci
npm.cmd --prefix frontend ci
npm.cmd run build:frontend
npm.cmd run desktop:dev
```

Per avviare la versione web di sviluppo usa `./start.ps1` e visita `http://127.0.0.1:5173/connect`. Configura i valori privati in `backend/.env` o tramite le integrazioni dell’app.

### Test e build

```powershell
Push-Location backend
.venv/Scripts/python.exe -m pytest
Pop-Location
npm.cmd --prefix frontend run lint
npm.cmd run test:desktop
npm.cmd run desktop:dev -- --smoke-test
npm.cmd run build:desktop
```

## Tecnologie

React, TypeScript, Vite, Monaco Editor ed Electron per l’app desktop; FastAPI, SQLAlchemy, SQLite e Alembic per il backend.
