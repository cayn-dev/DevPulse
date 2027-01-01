import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Panel } from '../components/Primitives'
import { runtime } from '../lib/runtime'

const agents = {
  codex: {
    name: 'OpenAI Codex', install: 'In Windows PowerShell, incolla il comando e premi Invio. Attendi che finisca, poi riavvia DevPulse. Se codex è già installato, salta questo passaggio.',
    url: 'https://developers.openai.com/codex/cli/', check: 'codex --version', login: 'codex login',
    installCommand: 'irm https://chatgpt.com/codex/install.ps1 | iex',
    auth: 'Esegui il comando di accesso e completa l’autenticazione OpenAI nel browser. Se hai già collegato il tuo account alla CLI, passa alla verifica.',
    trouble: 'Se PowerShell non trova codex, termina l’installazione della CLI, riapri PowerShell e riavvia DevPulse. Se non compare un account, ripeti il login nel terminale Windows dello stesso utente.'
  },
  claude: {
    name: 'Claude Code', install: 'In Windows PowerShell, incolla il comando e premi Invio. Attendi che finisca, poi riavvia DevPulse. Se claude è già installato, salta questo passaggio.',
    url: 'https://code.claude.com/docs/en/quickstart', check: 'claude --version', login: 'claude auth login',
    installCommand: 'irm https://claude.ai/install.ps1 | iex',
    auth: 'Apri Agents e premi Sign in su Claude Code. Si aprirà la finestra ufficiale di accesso; completa la procedura Anthropic nel browser e poi torna in DevPulse. L’account resta nel profilo Claude locale di questo PC. DevPulse ignora le variabili globali Anthropic/OpenRouter, così non cambia provider o tariffazione senza avvisarti.',
    trouble: 'Se il comando non è trovato, completa l’installazione della CLI, chiudi e riapri DevPulse. Se dopo il login la verifica resta in attesa, apri PowerShell e controlla `claude auth status`, poi torna in Agents e premi Verify connection.'
  },
  cursor: {
    name: 'Cursor Agent', install: 'In Windows PowerShell, incolla il comando e premi Invio. Quando termina, torna in DevPulse e premi Verifica: l’installazione standard per utente viene rilevata anche se Windows non ha ancora aggiornato il PATH. Se non compare, riavvia DevPulse.',
    url: 'https://cursor.com/install?win32=true', check: 'agent --version', login: 'agent login',
    installCommand: "irm 'https://cursor.com/install?win32=true' | iex",
    auth: 'Completa il login Cursor nel browser quando richiesto. Torna in DevPulse e verifica la connessione: DevPulse avvia il CLI come processo locale tramite ACP, nella cartella del progetto selezionato.',
    trouble: 'Se PowerShell non trova `agent`, chiudi e riapri PowerShell. DevPulse rileva anche l’installazione standard nella cartella utente; se resta non disponibile, riavvia DevPulse. Se il CLI non riconosce `agent acp`, aggiorna Cursor Agent con `agent update`, poi verifica di nuovo.'
  }
}
type Agent = keyof typeof agents

export function AgentSetup() {
  const [params, setParams] = useSearchParams()
  const requested = params.get('agent')
  const id: Agent = requested === 'claude' || requested === 'cursor' ? requested : 'codex'
  const agent = agents[id]
  return <Panel className="native-card agent-setup">
    <h2>Collega un agente AI</h2>
    <nav aria-label="Guide per agente" className="quick-links">{(Object.keys(agents) as Agent[]).map(key =>
      <Button key={key} variant={key === id ? 'primary' : 'secondary'} aria-pressed={key === id} onClick={() => setParams({agent:key})}>{agents[key].name}</Button>
    )}</nav>
    <SetupSteps key={id} id={id} agent={agent}/>
  </Panel>
}
function SetupSteps({id, agent}: {id: Agent; agent: typeof agents[Agent]}) {
  const preview = import.meta.env.MODE === 'preview'
  const cache = useQueryClient()
  const states = useQuery({queryKey:['runtime-providers'],queryFn:runtime.providers,enabled:!preview,retry:false})
  const connection = states.data?.find(p => p.id === id)
  const verify = useMutation({mutationFn:()=>runtime.connect(id), onSettled:()=>cache.invalidateQueries({queryKey:['runtime-providers']})})
  const [copied, setCopied] = useState('')
  const [copyFailed,setCopyFailed] = useState(false)
  function command(value:string) {
    return <div className="setup-command"><code>{value}</code><button type="button" onClick={async()=>{
      try { await navigator.clipboard.writeText(value); setCopied(value); setCopyFailed(false) }
      catch { setCopyFailed(true) }
    }}>{copied===value?'Copiato':'Copia'}</button></div>
  }
  return <section aria-label={'Configurazione '+agent.name}>
    <ol className="setup-steps">
      <li><h3>Prepara {agent.name}</h3><p>{agent.install}</p>{agent.installCommand&&<><p>Comando di installazione</p>{command(agent.installCommand)}</>}<p>Controlla che il comando sia disponibile</p>{agent.check&&command(agent.check)}<a href={agent.url} target="_blank" rel="noreferrer">{id==='claude'?'Apri la guida ufficiale Claude Code':id==='cursor'?'Apri l’installer ufficiale Cursor':'Apri la guida di installazione'} ↗</a></li>
      <li><h3>Collega il tuo account</h3><p>{agent.auth}</p>{agent.login?<>{command(agent.login)}<Link to="/app/agents">Apri Agents e avvia l’accesso →</Link></>:<Link to="/app/providers?provider=anthropic">Apri le impostazioni Anthropic →</Link>}</li>
      <li><h3>Verifica in DevPulse</h3>{preview?<p>Per verificare la CLI o il tuo account usa <a href="/download">DevPulse Desktop per Windows</a>.</p>:<><p>La verifica controlla il runtime e l’accesso all’account sul tuo computer.</p><Button loading={verify.isPending} onClick={()=>verify.mutate()}>Verifica {agent.name}</Button>
      {connection?.status==='connected'&&<p role="status">Collegato · {connection.models?.length||0} modelli rilevati</p>}
      {(verify.error||states.error)&&<p role="alert">{(verify.error||states.error)?.message}</p>}
      {verify.isSuccess&&connection?.status!=='connected'&&<p role="status">Accesso da completare. Esegui il passaggio 2 e ripeti la verifica.</p>}</>}</li>
      <li><h3>Avvia la prima chat</h3><p>Apri una cartella in Projects. Poi scegli il progetto in Conversations, premi New conversation e scrivi il primo messaggio.</p><div className="quick-links"><Link to="/app/projects">Apri Projects →</Link>{preview?<a href="/download">Scarica DevPulse Desktop →</a>:<Link to={'/app/conversations?agent='+id}>Conversa con {agent.name} →</Link>}</div></li>
    </ol>
    {copyFailed&&<p role="status">Seleziona il comando e copialo manualmente.</p>}
    <details><summary>Il collegamento non riesce?</summary><p>{agent.trouble}</p></details>
  </section>
}
