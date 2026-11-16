import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { ArrowRight, ArrowUpRight, Download, GitBranch, KeyRound, Monitor, Send, Sparkles } from 'lucide-react'
import { Button, Dialog, Input, PageHeading, Panel } from '../components/Primitives'
import { request } from '../lib/api'
import { AgentSetup } from './AgentSetup'

const download='https://github.com/cayn-dev/DevPulse/releases/latest'
export const isBrowserWorkspace=import.meta.env.MODE==='preview'

export function PublicProfile() {
  const cache=useQueryClient(), [login,setLogin]=useState('')
  const profile=useQuery({queryKey:['public-profile'],queryFn:()=>request<{login:string|null; synced_at:string|null}>('/api/public-profile')})
  const sync=useMutation({mutationFn:(value:string|null)=>request('/api/public-profile',value===null?{method:'DELETE'}:{method:'POST',body:JSON.stringify({login:value})}),onSuccess:async()=>{setLogin('');await cache.invalidateQueries()}})
  return <Panel className="native-card web-profile"><div><h2><GitBranch size={17}/> Public GitHub profile</h2><p>{profile.data?.login?'Showing public repositories for @'+profile.data.login+'.':'Import public repositories by username to browse their activity, branches and issues.'}</p></div>
    <form onSubmit={e=>{e.preventDefault();sync.mutate(login.trim() || profile.data?.login || '')}}><Input aria-label="GitHub username" autoComplete="off" placeholder={profile.data?.login||'GitHub username'} value={login} maxLength={39} onChange={e=>setLogin(e.target.value)}/>
    <Button type="submit" loading={sync.isPending} disabled={!login.trim()&&!profile.data?.login}>{login.trim()||!profile.data?.login?'Import repositories':'Refresh'}</Button>{profile.data?.login&&<Button disabled={sync.isPending} type="button" onClick={()=>sync.mutate(null)}>Remove profile</Button>}</form>
    {sync.error&&<p role="alert">{sync.error.message}</p>}</Panel>
}
export function SwitchWorkspace({close}:{close:()=>void}) {
  const [error,setError]=useState('')
  const current=document.documentElement.dataset.workspace==='sample'?'sample':'personal'
  const navigate=useNavigate()
  async function change(mode:string){
    if(mode===current){close();return}
    try{await request('/api/web-mode',{method:'POST',body:JSON.stringify({mode})});navigate('/app',{replace:true});window.location.reload()}
    catch(e){setError((e as Error).message)}
  }
  return <Dialog title="Switch workspace" onClose={close}><div className="workspace-choices">{[['personal','Personal workspace','Your projects, tasks and files on this device.'],['sample','Sample workspace','Explore example projects, sessions and builds.']].map(([id,name,help])=>
    <button key={id} aria-pressed={id===current} onClick={()=>void change(id)}><span><strong>{name}</strong><small>{help}</small></span>{id===current?'Selected':<ArrowRight size={16}/>}</button>)}</div>{error&&<p role="alert">{error}</p>}</Dialog>
}

const areas:Record<string,[string,string,string]> = {
  agents:['Coding agents','Verify the installed Codex, Claude or Cursor runtime and grant project access from the desktop app.','/app/guides'],
  models:['Agent models','Model availability comes from the agent signed in on your computer.','/app/guides'],
  conversations:['Agent conversations','The desktop app streams messages and tool approvals from the agent working in your project.','/app/assistant'],
  git:['Git & version control','Open a local checkout in the desktop app to review changes, stage files, commit and manage branches.','/app/repositories'],
  deployments:['Deployment center','Connect your Vercel team in DevPulse Desktop to read build logs and trigger deployments.','/app/guides'],
  'deployment-history':['Deployment history','Browse builds and their logs after connecting a Vercel team in the desktop app.','/app/guides'],
  environments:['Environments','Inspect project environment metadata after connecting a Vercel team in the desktop app.','/app/guides'],
  providers:['AI providers','Configure credentials for native agents in DevPulse Desktop. The web chat uses the managed server connection.','/app/assistant']
}
export function DesktopTools({area}:{area:string}) {
  const [title,detail,related]=areas[area]
  return <div className="page-stack"><PageHeading title={title}/><Panel className="desktop-tools"><Monitor size={29}/><div><h2>Use {title.toLowerCase()} on your computer</h2><p>{detail}</p></div><div className="quick-links"><a className="button button-primary" href={download}><Download size={15}/>Get DevPulse Desktop</a><Link className="button button-secondary" to={related}>{related==='/app/assistant'?'Open web chat':related==='/app/repositories'?'Browse repositories':'Integration guides'} <ArrowRight size={14}/></Link>{['deployments','environments','deployment-history'].includes(area)&&<a className="button button-secondary" href="https://vercel.com/dashboard" target="_blank" rel="noreferrer">Vercel dashboard <ArrowUpRight size={14}/></a>}</div></Panel>{['agents','models','conversations'].includes(area)&&<AgentSetup/>}</div>
}

type Message={role:'user'|'assistant';text:string}
let chatToken='', conversation:Message[]=[]
export function WebChat() {
  const [token,setToken]=useState(chatToken),[messages,setMessages]=useState(conversation)
  const [question,setQuestion]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState('')
  const [params]=useSearchParams()
  const task=params.get('repo')
  const controller=useRef<AbortController|null>(null)
  const alive=useRef(false)
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort()}},[])
  function reset(){controller.current?.abort();controller.current=null;conversation=[];setMessages([]);setQuestion('');setError('');setPending(false)}
  async function send(){
    if(!token.trim()||!question.trim()||pending)return
    const prompt=JSON.stringify({request:question.trim(),repository:task||undefined,history:messages.slice(-6).map(m=>({...m,text:m.text.slice(0,3000)}))})
    const run=new AbortController(); controller.current=run;setPending(true);setError('')
    try{
      const response=await fetch('/api/hosted-chat',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:run.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token.trim()},body:JSON.stringify({prompt})})
      const body=await response.json()
      if(!response.ok)throw Error(body.detail||'The AI service is unavailable.')
      let text=body.text
      try{const parsed=JSON.parse(text);if(typeof parsed.reply==='string')text=parsed.reply}catch{/* Ordinary text reply. */}
      if(typeof text!=='string'||!text.trim())throw Error('No reply was returned.')
      if(!alive.current||run.signal.aborted)return
      conversation=[...messages,{role:'user',text:question.trim()},{role:'assistant',text}];setMessages(conversation);setQuestion('')
    }catch(e){if(alive.current&&!run.signal.aborted)setError((e as Error).message)}
    finally{if(alive.current&&controller.current===run){controller.current=null;setPending(false)}}
  }
  return <div className="page-stack"><PageHeading title="DevPulse AI" description={task?'Repository context · '+task:'Chat with the managed AI from your workspace.'} action={<Button onClick={reset} disabled={!messages.length&&!pending}>New conversation</Button>}/>
    <Panel className="native-card web-profile"><div><h2><KeyRound size={17}/> GitHub identity</h2><p>Use a fine-grained token with public read-only access. It stays in memory in this tab. The server verifies your account before sending a message.</p></div>
    <div className="quick-links"><Input aria-label="GitHub identity token" type="password" autoComplete="off" spellCheck={false} placeholder="GitHub identity token" value={token} disabled={pending} onChange={e=>{if(chatToken!==e.target.value&&messages.length)reset();chatToken=e.target.value;setToken(chatToken)}}/>
    <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Create token ↗</a>{token&&<Button onClick={()=>{reset();chatToken='';setToken('')}}>Disconnect</Button>}</div></Panel>
    <Panel className="web-chat"><div className="web-transcript" aria-live="polite">{messages.length?messages.map((m,i)=><article key={i}><strong>{m.role==='user'?'You':'DevPulse AI'}</strong><p>{m.text}</p></article>):<div className="chat-welcome"><Sparkles size={26}/><h2>What are you working on?</h2></div>}</div>
    <form onSubmit={e=>{e.preventDefault();void send()}}><label className="sr-only" htmlFor="web-question">Message</label><textarea id="web-question" rows={3} maxLength={12000} placeholder="Ask DevPulse AI…" value={question} onChange={e=>setQuestion(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void send()}}}/><div><small>{!token?'Connect your GitHub identity to send a message.':'Ctrl + Enter to send'}</small><Button type="submit" variant="primary" disabled={!token.trim()||!question.trim()} loading={pending}>Send <Send size={14}/></Button></div></form>{error&&<p role="alert">{error}</p>}</Panel></div>
}
export function WebSettings(){return <div className="page-stack"><PageHeading title="Workspace settings"/><PublicProfile/><Panel className="desktop-tools"><h2>Display preferences</h2><Link className="button button-secondary" to="/app/appearance">Open appearance <ArrowRight size={14}/></Link></Panel></div>}

export function BrowserFeature({area,children}:{area:string;children:React.ReactNode}){
  if(!isBrowserWorkspace)return children
  if(area==='assistant')return <WebChat/>
  if(area==='settings')return <WebSettings/>
  if(area==='connect')return <div className="public-connect"><Link to="/app">← Workspace</Link><PublicProfile/><Link className="button button-primary" to="/app/repositories">Browse repositories</Link></div>
  if(['deployments','deployment-history','environments'].includes(area))return children
  if(areas[area])return <DesktopTools area={area}/>
  return children
}
