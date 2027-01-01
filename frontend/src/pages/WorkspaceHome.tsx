import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, ArrowRight, FolderOpen, Plus, Terminal, GitBranch, CloudUpload, Bot, CheckCircle2, MessageSquareText, Code2 } from 'lucide-react'
import { projects } from '../lib/projects'
import { api, request } from '../lib/api'
import { automation } from '../lib/automation'
import { useProviders, useActivity } from './NativeAgents'
import type { User } from '../lib/types'
import { relativeDate } from '../lib/format'

type Build={uid:string;name:string;state:string;created:number}
export function WorkspaceHome(){
 const [today]=useState(()=>new Date())
 const {user}=useOutletContext<{user:User}>()
 const list=useQuery({queryKey:['local-projects'],queryFn:()=>projects.list()})
 const agents=useProviders(),sessions=useActivity()
 const repos=useQuery({queryKey:['repositories','home'],queryFn:()=>api.repositories({page_size:4,sort:'updated'}),staleTime:60000})
 const tasks=useQuery({queryKey:['local-work','tasks'],queryFn:automation.tasks,retry:false})
 const connection=useQuery({queryKey:['vercel','status'],queryFn:()=>request<{connected:boolean}>('/api/vercel/status'),retry:false,staleTime:60000})
 const builds=useQuery({queryKey:['vercel','deployments',''],queryFn:()=>request<Build[]>('/api/vercel/deployments'),enabled:!!connection.data?.connected,retry:false,staleTime:60000})
 const recent=[...(list.data||[])].sort((a,b)=>b.last_opened.localeCompare(a.last_opened))
 const latest=recent[0],running=(sessions.data||[]).filter(s=>['running','awaiting_approval'].includes(s.status||''))
 const web=import.meta.env.MODE==='preview',sample=document.documentElement.dataset.workspace==='sample'
 const connected=(agents.data||[]).filter(a=>a.status==='connected'),failures=(builds.data||[]).filter(b=>b.state==='ERROR')
 const firstAgent=connected.find(a=>a.id==='codex')||connected[0]
 const chatPath=latest?'/app/conversations?project='+encodeURIComponent(latest.id)+'&agent='+encodeURIComponent(firstAgent?.id||'codex'):'/app/projects?create=1'
 return <div className="work-home">
 <header className="work-greeting"><div><span className="section-kicker">{sample?'SAMPLE WORKSPACE':new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(today)}</span><h1>Your workspace.<span>Ready when you are.</span></h1><p>Pick up where you left off, or start something new.</p></div><Link className="button button-primary" to="/app/projects?create=1"><Plus size={16}/>New project</Link></header>
 <section className="work-resume glass-surface"><div className="resume-mark"><Terminal size={32} strokeWidth={1.25}/></div><div><span className="section-kicker">{latest?'CONTINUE WORKING':'A PLACE FOR YOUR NEXT IDEA'}</span><h2>{latest?.name||(list.isPending?'Loading projects…':'Open your first project')}</h2><p>{latest?.description||latest?.path||'Bring your code, agents and project tools into one workspace.'}</p></div><Link className="button resume-button" to={latest?'/app/code?project='+encodeURIComponent(latest.id):'/app/projects?create=1'}>{latest?'Open code workspace':'Get started'}<ArrowRight size={16}/></Link></section>
 <section className="work-actions" aria-label="Start a development task">
  <Link className="work-action" to={chatPath}><span className="work-action-icon"><MessageSquareText size={18}/></span><span><strong>Shared agent chat</strong><small>{firstAgent?'Start with '+firstAgent.name+'. Switch agents or ask DevPulse AI with this project context.':'Connect Codex or Claude Code, then switch agents or ask DevPulse AI with this project context.'}</small></span><ArrowUpRight size={16}/></Link>
  <Link className="work-action" to={latest?'/app/code?project='+encodeURIComponent(latest.id):'/app/projects?create=1'}><span className="work-action-icon"><Code2 size={18}/></span><span><strong>Code workspace</strong><small>Edit files, inspect changes and run approved project commands.</small></span><ArrowUpRight size={16}/></Link>
  <Link className="work-action" to="/app/repositories"><span className="work-action-icon"><GitBranch size={18}/></span><span><strong>GitHub repositories</strong><small>Browse projects, branches, pull requests and repository activity.</small></span><ArrowUpRight size={16}/></Link>
  <Link className="work-action" to="/app/deployments"><span className="work-action-icon"><CloudUpload size={18}/></span><span><strong>Vercel deployments</strong><small>Review build status and manage connected deployments.</small></span><ArrowUpRight size={16}/></Link>
 </section>
 <div className="work-layout"><div className="work-primary"><section className="work-section"><header><h2>Projects</h2><Link to="/app/projects">All projects <ArrowUpRight size={13}/></Link></header>
 {list.isPending?<div className="workspace-skeleton" aria-label="Loading projects"><i/><i/></div>:recent.slice(0,5).map(p=><Link className="work-project" key={p.id} to={'/app/code?project='+p.id}><span className="item-icon"><FolderOpen size={18}/></span><span><strong>{p.name}</strong><small>{p.framework||p.language||p.path}</small></span><time>{relativeDate(p.last_opened)}</time><ArrowUpRight size={16}/></Link>)}
 {!list.isPending&&!recent.length&&!list.error&&<div className="work-empty"><FolderOpen size={24}/><p>Start with a folder or a GitHub repository.</p><Link to="/app/projects?create=1">Create or open a project →</Link></div>}{list.error&&<p role="alert">{list.error.message}</p>}</section>
 <section className="work-section"><header><h2>{running.length?'Running now':'Recent sessions'}</h2><Link to="/app/sessions">Session history <ArrowUpRight size={13}/></Link></header>
 {(running.length?running:[...(sessions.data||[])].sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||''))).slice(0,4).map(s=><Link className="work-project" key={s.id} to={s.shared_conversation_id?'/app/conversations?project='+encodeURIComponent(s.project_id||'')+'&chat='+encodeURIComponent(s.shared_conversation_id)+'&agent='+encodeURIComponent(s.provider):'/app/sessions?session='+encodeURIComponent(s.id)}><span className="item-icon"><Bot size={17}/></span><span><strong>{s.title||'Agent session'}</strong><small>{s.provider}{s.shared_conversation_id?' · shared chat':''}</small></span><span className={'status-dot '+(s.status==='running'?'live':'')}>{s.status?.replaceAll('_',' ')||'Unknown'}</span><ArrowUpRight size={15}/></Link>)}
 {!sessions.data?.length&&<div className="work-empty"><Terminal size={23}/><p>{sessions.isPending?'Checking sessions…':'No sessions running. Your next conversation starts here.'}</p><Link to={web?'/app/assistant':'/app/conversations'}>Open conversations →</Link></div>}{sessions.error&&<p role="alert">{sessions.error.message}</p>}</section>
 <section className="work-section"><header><h2>Repository activity</h2><Link to="/app/repositories">Repositories <ArrowUpRight size={13}/></Link></header>
 {repos.data?.items.map(r=><Link className="work-project" key={r.id} to={'/app/repositories/'+r.full_name}><GitBranch size={17}/><span><strong>{r.full_name}</strong><small>{r.description||r.primary_language||'Repository'}</small></span><time>{r.pushed_at_github?relativeDate(r.pushed_at_github):'—'}</time></Link>)}
 {!repos.data?.items.length&&<p>{repos.isPending?'Loading repositories…':repos.error?repos.error.message:'Connect GitHub to see repository updates here.'}</p>}</section>
 </div><aside className="work-aside">
 <section className="work-section"><header><h2>Connections</h2><Link to="/app/integrations" aria-label="Manage connections"><ArrowUpRight size={15}/></Link></header><div className="connection-summary"><span className="status-dot live">{connected.length} agent{connected.length===1?'':'s'} connected</span></div>
 {(agents.data||[]).map(a=><Link className="work-connection" key={a.id} to={'/app/guides?agent='+a.id}><Bot size={16}/><span>{a.name}</span><small>{web&&!sample?'Desktop only':a.status.replaceAll('_',' ')}</small></Link>)}
 <Link className="work-connection" to={web?'/app/repositories':'/app/settings'}><GitBranch size={16}/><span>GitHub</span><small>{web?'Repositories':user.github_connected?'Connected':'Connect'}</small></Link>
 <Link className="work-connection" to="/app/deployments"><CloudUpload size={16}/><span>Vercel</span><small>{connection.isError?'Unavailable':connection.data?.connected?'Connected':'Connect'}</small></Link>{agents.error&&<p role="alert">{agents.error.message}</p>}</section>
 <section className="work-section"><header><h2>Up next</h2><Link to="/app/tasks">Tasks <ArrowUpRight size={13}/></Link></header>
 {tasks.data?.filter(t=>!t.done).slice(0,4).map(t=><Link className="work-task" key={t.id} to="/app/tasks"><CheckCircle2 size={16}/><span>{t.text}<small>{t.priority} priority{t.due_date?' · Due '+t.due_date:''}</small></span></Link>)}
 {!tasks.data?.some(t=>!t.done)&&<p>{tasks.isPending?'Loading tasks…':tasks.error?tasks.error.message:'Nothing pending. Make room for your next idea.'}</p>}</section>
 <section className="work-section"><header><h2>Deployments</h2><Link to="/app/deployments" aria-label="Open deployments"><ArrowUpRight size={15}/></Link></header>
 {failures.length>0&&<Link className="work-attention" to="/app/deployments">{failures.length} build{failures.length===1?'':'s'} need attention →</Link>}
 {builds.data?.slice(0,3).map(b=><Link key={b.uid} className="work-connection" to={'/app/deployments/'+b.uid}><CloudUpload size={16}/><span>{b.name}</span><small>{b.state.toLowerCase()}</small></Link>)}
 {!builds.data?.length&&<p>{builds.isPending&&connection.data?.connected?'Checking deployments…':builds.error?builds.error.message:connection.data?.connected?'No deployments yet.':'Connect Vercel to follow builds from this workspace.'}</p>}</section>
 </aside></div></div>
}
