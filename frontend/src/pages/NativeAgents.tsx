import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Bot, Command, Terminal, Activity, Pin, PanelRightClose, Plus, Send, Square, Sparkles } from 'lucide-react'
import { Button, Dialog, Input, PageHeading, Panel } from '../components/Primitives'
import { runtime, type NativeSession, type RuntimeProvider, type RuntimeEvent } from '../lib/runtime'
import { projects } from '../lib/projects'
import { api, request } from '../lib/api'

const marks = { codex: Terminal, claude: Bot, cursor: Command }
const guides: Record<string, string> = { codex: 'Install Codex CLI and sign in with your OpenAI account. DevPulse opens native Codex sessions in the selected project.', claude: 'Install Claude Code CLI, then select Sign in here. DevPulse opens its official login flow and keeps the account on this PC.', cursor: 'Install the official Cursor Agent CLI, sign in, and connect through ACP. On Windows, use the PowerShell installer in the step-by-step guide.' }
export const useProviders = () => useQuery({ queryKey: ['runtime-providers'], queryFn: runtime.providers })
export const useActivity = () => useQuery({ queryKey: ['native-activity'], queryFn: () => request<NativeSession[]>('/api/runtime/activity'), refetchInterval: 10000 })

function AgentCard({ provider: p, sessions, models }: { provider: RuntimeProvider; sessions: NativeSession[]; models: boolean }) {
  const cache = useQueryClient()
  const [loginUrl, setLoginUrl] = useState('')
  const [notice, setNotice] = useState('')
  const Icon = marks[p.id as keyof typeof marks] || Bot
  const action = useMutation({ mutationFn: async (type: string) => {
    setNotice('')
    if (type === 'login') {
      const result = await runtime.login(p.id)
      if (typeof result.url === 'string' && result.url.startsWith('https://')) setLoginUrl(result.url)
      setNotice(String(result.message || 'Complete sign-in and verify.'))
    } else if (type === 'disconnect') await runtime.disconnect(p.id)
    else await runtime.connect(p.id)
  }, onSettled: () => cache.invalidateQueries({queryKey:['runtime-providers']}) })
  return <Panel className="native-card"><div className="spread"><span className="tool-mark"><Icon size={22}/></span><small className={'runtime-status ' + p.status}>{p.status.replaceAll('_',' ')}</small></div>
    <h2>{p.name}</h2><p>{guides[p.id]}</p>
    {p.version && <small className="wrap">{p.version}</small>}
    <div className="detail-grid"><span>Sessions</span><strong>{sessions.length}</strong><span>Last activity</span><strong>{sessions[0]?.updated_at ? new Date(sessions[0].updated_at).toLocaleDateString() : '—'}</strong></div>
    {p.account && <details><summary>Account</summary><pre>{JSON.stringify(p.account,null,2)}</pre></details>}
    {p.usage && <details><summary>Reported usage limits</summary><pre>{JSON.stringify(p.usage,null,2)}</pre></details>}
    {models && <div><h3>Available models</h3>{p.models?.length ? p.models.map(m => <div className="row-line" key={m.id}>{m.name || m.id}</div>) : <p>Model information is unavailable for this connection.</p>}</div>}
    <div className="quick-links"><Button loading={action.isPending} disabled={!p.installed} onClick={() => action.mutate('verify')}>Verify connection</Button>
    {p.installed && p.status !== 'connected' && <Button onClick={() => action.mutate('login')} disabled={action.isPending}>Sign in</Button>}
    {p.status === 'connected' && <><Link to={'/app/conversations?agent='+p.id}>Open chat →</Link><Button onClick={() => action.mutate('disconnect')}>Disconnect</Button></>}
    <Link to={'/app/guides?agent='+p.id}>Guida passo passo</Link></div>
    {notice && <p>{notice}</p>}{loginUrl && <a href={loginUrl} target="_blank" rel="noreferrer">Continue official sign-in ↗</a>}
    {action.error && <p role="alert" className="inline-alert">{action.error.message}</p>}
  </Panel>
}
export function AgentsPage() {
  const providers = useProviders(), activity = useActivity()
  const models = useLocation().pathname.endsWith('models')
  return <div className="page-stack"><PageHeading eyebrow="AI WORKSPACE" title={models ? 'Models & accounts' : 'Agents'} description={models ? 'Models and account details reported by your connected providers.' : 'Connect a coding agent to your local projects.'}/>
    {providers.error && <p role="alert">{providers.error.message}</p>}
    <div className="native-grid">{providers.data?.map(p => <AgentCard key={p.id} provider={p} models={models} sessions={(activity.data||[]).filter(s=>s.provider===p.id).sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||''))}/>)}</div>
  </div>
}

export function ConversationsPage() {
  const [params,setParams] = useSearchParams()
  const providers = useProviders(), cache = useQueryClient()
  const account = useQuery({queryKey:['me'],queryFn:api.me})
  const all = useQuery({queryKey:['local-projects'],queryFn:()=>projects.list()})
  const project = params.get('project') || all.data?.[0]?.id || '', chatId=params.get('chat') || ''
  const conversations=useQuery({queryKey:['shared-conversations',project],queryFn:()=>runtime.conversations(project),enabled:!!project})
  const thread=useQuery({queryKey:['shared-conversation',chatId],queryFn:()=>runtime.conversation(chatId),enabled:!!chatId})
  const provider = thread.data?.provider || params.get('agent') || 'codex'
  const sid = thread.data?.session_id || ''
  const p = providers.data?.find(x=>x.id===provider)
  const [text,setText]=useState(''), [filter,setFilter]=useState(''), [archived,setArchived]=useState(false), [paths,setPaths]=useState(''), [aiConfirm,setAiConfirm]=useState(false)
  const [model,setModel]=useState(''), [mode,setMode]=useState('ask'), [aside,setAside]=useState(true)
  const [delta,setDelta]=useState(''), [title,setTitle]=useState(''), [live,setLive]=useState<RuntimeEvent[]>([])
  const detail=useQuery({queryKey:['native-session',provider,sid],queryFn:()=>runtime.session(provider,sid,project),enabled:!!sid})
  const approvals=useQuery({queryKey:['approvals'],queryFn:runtime.approvals,enabled:!!sid,refetchInterval:5000})
  const git=useQuery({queryKey:['chat-git',project],queryFn:()=>projects.git(project),enabled:!!project && aside,refetchInterval:15000})
  const session=detail.data, busy=session && ['running','awaiting_approval'].includes(session.status||'')
  const selectProject=(nextProject:string)=>setParams({agent:provider,project:nextProject})
  const selectConversation=(id:string)=>setParams({chat:id,project,agent:provider})
  const [handoffTarget,setHandoffTarget]=useState<string|null>(null), [agentNotice,setAgentNotice]=useState('')
  useEffect(()=>{setDelta('');setLive([]);setText('');setPaths('');setModel('');setMode('ask');setTitle('');setHandoffTarget(null);setAgentNotice('');setAiConfirm(false)},[provider,project,chatId,sid])
  useEffect(()=>{if(thread.data)setTitle(thread.data.title||'')},[thread.data?.id,thread.data?.title])
  useEffect(()=>{if(session?.mode)setMode(session.mode)},[session?.id,session?.mode])
  useEffect(()=>{
    if(!sid)return
    const source=new EventSource('/api/runtime/events?after='+encodeURIComponent(String(detail.data?.events?.at(-1)?.seq || 0)))
    source.onmessage=event=>{
      const e=JSON.parse(event.data) as RuntimeEvent
      if(e.session_id!==sid || e.provider!==provider)return
      if(e.type==='message_delta')setDelta(t=>(t+String(e.data.text||'')).slice(-200000))
      else {
        setLive(rows=>[...rows,e].slice(-100))
        if(['turn_completed','message','error'].includes(e.type))setDelta('')
        if(['message','turn_started','turn_completed','approval','error'].includes(e.type)) {
          cache.invalidateQueries({queryKey:['native-session',provider,sid]})
          cache.invalidateQueries({queryKey:['shared-conversation',chatId]})
          cache.invalidateQueries({queryKey:['shared-conversations',project]})
          cache.invalidateQueries({queryKey:['approvals']})
          cache.invalidateQueries({queryKey:['chat-git',project]})
        }
      }
    }
    return ()=>source.close()
  },[sid,provider,project,chatId,cache])
  const action=useMutation({mutationFn:async (fn:()=>Promise<unknown>)=>fn(),onSettled:async()=>{
    await Promise.all([cache.invalidateQueries({queryKey:['native-session']}),cache.invalidateQueries({queryKey:['shared-conversation']}),cache.invalidateQueries({queryKey:['shared-conversations']}),cache.invalidateQueries({queryKey:['approvals']}),cache.invalidateQueries({queryKey:['runtime-providers']})])
  }})
  const create=useMutation({mutationFn:()=>runtime.createConversation(provider,project,model,mode),onSuccess:async c=>{await Promise.all([cache.invalidateQueries({queryKey:['shared-conversations',project]}),cache.invalidateQueries({queryKey:['runtime-providers']})]);selectConversation(c.id)}})
  const askAI=useMutation({mutationFn:()=>runtime.askDevPulseAI(chatId,text.trim(),paths.split(',').map(p=>p.trim()).filter(Boolean)),onSuccess:async()=>{setText('');setAiConfirm(false);await Promise.all([cache.invalidateQueries({queryKey:['shared-conversation',chatId]}),cache.invalidateQueries({queryKey:['shared-conversations',project]})])}})
  const handoff=useMutation({mutationFn:(nextProvider:string)=>runtime.switchConversation(chatId,nextProvider,'','ask'),onSuccess:async c=>{setHandoffTarget(null);setAgentNotice('');setModel('');setMode('ask');setParams({chat:c.id,project,agent:c.provider});await Promise.all([cache.invalidateQueries({queryKey:['shared-conversation',c.id]}),cache.invalidateQueries({queryKey:['shared-conversations',project]}),cache.invalidateQueries({queryKey:['native-session']}),cache.invalidateQueries({queryKey:['runtime-providers']})])}})
  const switchAgent=(nextProvider:string)=>{
    if(nextProvider===provider)return
    if(!chatId){setParams({project,agent:nextProvider});return}
    const next=providers.data?.find(row=>row.id===nextProvider)
    if(next?.status!=='connected'){setAgentNotice(`Connect ${next?.name || 'this agent'} on the Agents page before switching this conversation.`);return}
    setAgentNotice('')
    setHandoffTarget(nextProvider)
  }
  const chat=()=>{if(text.trim() && chatId && sid && !busy && !action.isPending)action.mutate(async()=>{await runtime.sendConversation(chatId,text.trim(),model,mode);setText('')})}
  const messages=thread.data?.messages||[]
  const events=Array.from(new Map([...(session?.events||[]),...live].map(e=>[e.seq,e])).values()).filter(e=>!['message_delta','message'].includes(e.type))
  return <div className="page-stack"><PageHeading eyebrow="AI WORKSPACE" title="Conversations" action={<Button onClick={()=>setAside(!aside)}><PanelRightClose size={15}/>Session details</Button>}/>
    <div className="chat-workbench"><Panel className="chat-nav"><label>Project<select value={project} onChange={e=>selectProject(e.target.value)}><option value="">Select a project</option>{all.data?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>Active agent<select value={provider} onChange={e=>switchAgent(e.target.value)}>{providers.data?.map(a=><option key={a.id} value={a.id}>{a.name}{a.status==='connected'?' · ready':' · not connected'}</option>)}</select></label>
    {agentNotice && <p className="context-handoff-note" role="status">{agentNotice}</p>}
    {chatId && thread.data?.needs_context_transfer && <p className="context-handoff-note">The recent shared chat will be included with your next message to {p?.name || provider}.</p>}
    <Button variant="primary" disabled={!project || p?.status!=='connected' || create.isPending} loading={create.isPending} onClick={()=>create.mutate()}><Plus size={15}/>New shared chat</Button>
    <Input placeholder="Search conversations" value={filter} onChange={e=>setFilter(e.target.value)}/><label className="check"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>Archived</label>
    {(conversations.data||[]).filter(c=>!!c.archived===archived && c.title?.toLowerCase().includes(filter.toLowerCase())).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(b.updated_at||'').localeCompare(a.updated_at||'')).map(c=><button className={'session-link '+(chatId===c.id?'selected':'')} key={c.id} onClick={()=>selectConversation(c.id)}>{c.pinned && <Pin size={12}/>} {c.title}<small>{providers.data?.find(a=>a.id===c.provider)?.name || c.provider}</small></button>)}
    </Panel><Panel className="chat-main"><div className="spread"><h2>{thread.data?.title || 'Shared conversation'}</h2><small>{chatId ? `${p?.name || provider} · ${session?.status || 'idle'}` : 'No chat selected'}</small></div><div className="chat-messages">{!chatId && <div className="native-empty"><Bot size={30}/><h3>{!project?'Open a project to begin':p?.status!=='connected'?'Connect an agent':'Start one shared conversation'}</h3><p>Switching agents keeps this DevPulse transcript. Recent messages are sent only after you confirm the handoff.</p><Link to={!project?'/app/projects':'/app/agents'}>{!project?'Manage projects':'Manage agents'} →</Link></div>}
    {chatId && thread.isLoading && <p>Loading conversation…</p>}
    {messages.map((m,i)=><article className="chat-message" key={i}><strong>{m.role==='user'?'You':m.provider==='managed'?'DevPulse AI':providers.data?.find(a=>a.id===m.provider)?.name || m.provider}</strong><pre>{m.text}</pre>{m.tool&&<small className="ai-tool-name">{m.tool}</small>}{m.proposal&&<div className="shared-ai-output"><strong>Code proposal · {m.proposal.files.length} file{m.proposal.files.length===1?'':'s'}</strong><Link to={'/app/assistant?thread='+encodeURIComponent(thread.data?.ai_thread_id||'')}>Review proposal in DevPulse AI →</Link></div>}{m.issue_draft&&<div className="shared-ai-output"><strong>GitHub issue draft · {m.issue_draft.title}</strong><Link to={'/app/assistant?thread='+encodeURIComponent(thread.data?.ai_thread_id||'')}>Review draft in DevPulse AI →</Link></div>}{m.links?.filter(link=>link.path.startsWith('/app/')).map(link=><Link className="button button-secondary button-small" key={link.path} to={link.path}>{link.label} →</Link>)}</article>)}{delta && <pre className="live-answer">{delta}</pre>}
    {events.filter(e=>e.type==='error').map(e=><p role="alert" className="inline-alert" key={e.seq}>{String(e.data.message)}</p>)}
    {approvals.data?.filter(a=>a.session_id===sid && a.provider===provider).map(a=><div className="approval" key={a.id}><b>Permission requested</b><pre>{JSON.stringify(a.request,null,2)}</pre>{['approve','reject'].map(d=><Button key={d} disabled={action.isPending} onClick={()=>action.mutate(()=>runtime.decide(a.id,d))}>{d}</Button>)}</div>)}</div>
    {provider==='claude' && <small className="subtle">Claude Code uses its official local CLI. Ask and Plan can inspect project files; Agent can edit files. Run project commands from Code Workspace → Terminal.</small>}
    <div className="chat-compose"><textarea aria-label="Message" value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();chat()}}} placeholder="Message your agent…"/><div className="quick-links"><select aria-label="Mode" value={mode} onChange={e=>setMode(e.target.value)}>{(Array.isArray(p?.capabilities.modes)?p.capabilities.modes:['ask']).map(m=><option key={m}>{m}</option>)}</select>
    {!!p?.models?.length && <select aria-label="Model" value={model} onChange={e=>setModel(e.target.value)}><option value="">Runtime default</option>{p.models.map(m=><option key={m.id} value={m.id}>{m.name||m.id}</option>)}</select>}
    {busy?<Button onClick={()=>action.mutate(()=>runtime.interrupt(provider,sid))}><Square size={14}/>Interrupt</Button>:<><Button disabled={!chatId||!sid||!text.trim()||thread.data?.archived||p?.status!=='connected'||action.isPending||askAI.isPending} variant="primary" onClick={chat}><Send size={15}/>Send to {p?.name||'agent'}</Button><Button disabled={!chatId||!text.trim()||thread.data?.archived||!account.data?.github_connected||askAI.isPending||action.isPending} onClick={()=>setAiConfirm(true)} loading={askAI.isPending}><Sparkles size={14}/>Ask DevPulse AI</Button></>}</div></div></Panel>
    {aside && <Panel className="chat-inspector"><h3><Activity size={15}/> Shared chat details</h3><p>{all.data?.find(x=>x.id===project)?.path || 'Select a project'}</p>{chatId && thread.data && <><label>Conversation title<Input value={title} onChange={e=>setTitle(e.target.value)}/></label><label>GitHub files for DevPulse AI <Input value={paths} onChange={e=>setPaths(e.target.value)} placeholder="README.md, src/App.tsx" /></label><small>Optional. List up to 8 repository paths separated by commas.</small>{!account.data?.github_connected&&<p className="context-handoff-note">Connect GitHub in <Link to="/app/settings">Settings</Link> to ask DevPulse AI.</p>}<div className="quick-links"><Button disabled={!title.trim() || action.isPending} onClick={()=>action.mutate(()=>runtime.updateConversation(chatId,{title}))}>Rename</Button><Button onClick={()=>action.mutate(()=>runtime.updateConversation(chatId,{pinned:!thread.data?.pinned}))}>{thread.data.pinned?'Unpin':'Pin'}</Button><Button disabled={!!busy} onClick={()=>action.mutate(()=>runtime.updateConversation(chatId,{archived:!thread.data?.archived}))}>{thread.data.archived?'Restore':'Archive locally'}</Button><Button disabled={!!busy} onClick={()=>{if(window.confirm('Remove this shared conversation from DevPulse? Agent provider history is retained.'))action.mutate(async()=>{await runtime.updateConversation(chatId,{hidden:true});setParams({project,agent:provider})})}}>Remove locally</Button>{p?.status==='connected' && <Button onClick={()=>action.mutate(()=>runtime.resume(provider,sid,project))}>Resume active agent session</Button>}</div><p>{thread.data.provider_sessions.length} agent session{thread.data.provider_sessions.length===1?'':'s'} linked · context passes only when confirmed</p></>}
    <h3>Git status</h3>{git.data && <p>{git.data.is_repository?(git.data.branch||'Detached HEAD')+' · '+git.data.changes.length+' changed files':'No repository'}</p>}{git.data?.changes.slice(0,20).map(f=><div key={f.path} className="row-line">{f.status} {f.path}</div>)}{project && <Link to={'/app/git?project='+project}>Review diff →</Link>}<h3>Runtime activity</h3>{events.slice(-35).reverse().map(e=><details key={e.seq}><summary>{e.type} · {String(e.data.name || e.data.method || '')}</summary><pre>{JSON.stringify(e.data,null,2)}</pre></details>)}</Panel>}</div>
    {[action.error,askAI.error,create.error,conversations.error,thread.error,detail.error,all.error,providers.error,account.error].filter(Boolean).map((err,i)=><p className="inline-alert" role="alert" key={i}>{err!.message}</p>)}
    {handoffTarget && <Dialog title="Switch the shared conversation?" description={`Continue this chat with ${providers.data?.find(row=>row.id===handoffTarget)?.name || handoffTarget}.`} onClose={()=>{if(!handoff.isPending){setHandoffTarget(null);handoff.reset()}}} footer={<><Button disabled={handoff.isPending} onClick={()=>{setHandoffTarget(null);handoff.reset()}}>Cancel</Button><Button variant="primary" loading={handoff.isPending} onClick={()=>handoff.mutate(handoffTarget)}>Continue with agent</Button></>}>
      <div className="handoff-summary"><p>The next message will include up to 24 recent DevPulse messages, capped at 30,000 characters. The agent will keep working in the same project folder.</p><p>The provider receives this context only after you continue and send your next message. Its native chat history stays separate.</p>{handoff.error && <p role="alert" className="inline-alert">{handoff.error.message}</p>}</div>
    </Dialog>}
    {aiConfirm && <Dialog title="Send this conversation to DevPulse AI?" description="DevPulse AI uses the managed OpenAI service." onClose={()=>{if(!askAI.isPending)setAiConfirm(false)}} footer={<><Button disabled={askAI.isPending} onClick={()=>setAiConfirm(false)}>Cancel</Button><Button variant="primary" loading={askAI.isPending} onClick={()=>askAI.mutate()}>Send to DevPulse AI</Button></>}><p>The message, recent shared conversation and the GitHub files listed in Session details will be sent to DevPulse AI. Its API key stays on the server. Any proposed GitHub changes still need your review.</p>{askAI.error&&<p role="alert" className="inline-alert">{askAI.error.message}</p>}</Dialog>}
    </div>
}

