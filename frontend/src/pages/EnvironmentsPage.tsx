import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Layers, Lock, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button, Input, PageHeading } from '../components/Primitives'
import { request } from '../lib/api'
import { root, Section, Facts, cap, shortDate, idPath, type Project, type Deployment } from '../components/DeploymentControls'

type Variable = {id?:string;name:string;targets:string[];type:string;branch?:string;updated_at?:number}
type VariableForm = {id?:string;key:string;value:string;type:'config'|'secret';targets:string[];branch:string}
const environments = ['production','preview','development']
const emptyForm = (target:string):VariableForm=>({key:'',value:'',type:'secret',targets:target?[target]:[],branch:''})
const json = (method:string, body?:unknown):RequestInit => ({method,...(body===undefined?{}:{body:JSON.stringify(body)})})

export function EnvironmentsPage({connected,connect}:{connected:boolean;connect:()=>void}){
  const cache=useQueryClient()
  const [chosen,setChosen]=useState(''),[target,setTarget]=useState(''),[search,setSearch]=useState(''),[form,setForm]=useState<VariableForm|null>(null)
  const projectList=useQuery({queryKey:['vercel','projects'],queryFn:()=>request<Project[]>(root+'/projects'),enabled:connected})
  const id=chosen||projectList.data?.[0]?.id||'', project=projectList.data?.find(p=>p.id===id)
  const variables=useQuery({queryKey:['vercel','vars',id],queryFn:()=>request<Variable[]>(root+'/projects/'+encodeURIComponent(id)+'/environment'),enabled:connected&&!!id})
  const builds=useQuery({queryKey:['vercel','deployments',id],queryFn:()=>request<Deployment[]>(root+'/deployments?project='+encodeURIComponent(id)),enabled:connected&&!!id,refetchInterval:15000})
  const vars=connected?variables.data||[]:[], deployments=connected?builds.data||[]:[]
  const activeVars=vars.filter(v=>v.targets.includes(target)&&v.name.toLowerCase().includes(search.toLowerCase()))
  const dates=(stamp?:number)=>stamp?shortDate(stamp):'Unavailable'
  const count=(env:string)=>!variables.data||!connected?'—':vars.filter(v=>v.targets.includes(env)).length
  const save=useMutation({mutationFn:async()=>{
    if(!form||!id)throw new Error('Select a Vercel project first.')
    const body={value:form.value,type:form.type,target:form.targets,...(form.branch.trim()?{gitBranch:form.branch.trim()}: {})}
    if(form.id)await request(root+'/projects/'+encodeURIComponent(id)+'/environment/'+encodeURIComponent(form.id),json('PATCH',body))
    else await request(root+'/projects/'+encodeURIComponent(id)+'/environment',json('POST',{key:form.key.trim(),...body}))
  },onSuccess:async()=>{setForm(null);await cache.invalidateQueries({queryKey:['vercel','vars',id]})}})
  const remove=useMutation({mutationFn:(envId:string)=>request(root+'/projects/'+encodeURIComponent(id)+'/environment/'+encodeURIComponent(envId),json('DELETE',{confirm:true})),onSuccess:()=>cache.invalidateQueries({queryKey:['vercel','vars',id]})})
  const beginEdit=(v:Variable)=>{
    if(!v.id)return
    setForm({id:v.id,key:v.name,value:'',type:v.type==='config'?'config':'secret',targets:v.targets,branch:v.branch||''})
  }
  const toggleTarget=(value:string)=>setForm(current=>current?{...current,targets:current.targets.includes(value)?current.targets.filter(x=>x!==value):[...current.targets,value]}:current)
  return <div className="dep-page"><PageHeading title={target?cap(target)+' / '+(project?.name||'Environment'):'Environments'} description={target?'Manage configuration and inspect builds for this project environment.':'Inspect and manage deployment targets and their configuration.'} action={connected?<Button onClick={()=>{projectList.refetch();if(id){variables.refetch();builds.refetch()}}}><RefreshCw size={14}/>Refresh</Button>:<Button variant="primary" onClick={connect}>Connect Vercel</Button>}/>
  <div className="dep-toolbar"><select aria-label="Vercel project" value={id} onChange={e=>setChosen(e.target.value)} disabled={!connected||!projectList.data?.length}><option value="">Select project</option>{projectList.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>{target&&<Button onClick={()=>{setTarget('');setSearch('');setForm(null)}}>← All environments</Button>}</div>
  {!target?<><div className="dep-cards">{environments.map(env=><div className="dep-stat" key={env}><Layers size={18}/><strong>{cap(env)}</strong><span>{count(env)} variables</span><span>{env==='production'?project?.production_branch||'Production branch unavailable':env==='preview'?'Preview builds':'Local development'}</span><Button onClick={()=>{if(connected&&project)setTarget(env);else if(!connected)connect()}} disabled={connected&&!project}>{connected?'Inspect environment':'Connect account'}<ArrowRight size={13}/></Button></div>)}</div><div className="dep-banner"><Lock size={16}/><span>Secret values are write-only here. DevPulse displays names, targets and types; Vercel never returns the saved value.</span></div></>:
  <div className="dep-selection"><Section title="Environment variables" label={String(count(target))}>
    <div className="dep-env-toolbar"><label className="dep-search"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filter variables…" aria-label="Filter variables"/></label><Button variant="primary" disabled={!id} onClick={()=>{setForm(emptyForm(target));save.reset()}}><Plus size={14}/>Add variable</Button></div>
    {form&&<form className="dep-form dep-variable-form" onSubmit={e=>{e.preventDefault();save.mutate()}}>
      <h3>{form.id?'Replace environment variable value':'Add environment variable'}</h3>
      {form.id?<><label>Variable name<Input value={form.key} readOnly/></label><p className="dep-muted">Vercel does not return the saved value. Enter a replacement value to update this variable.</p></>:<label>Variable name<Input required minLength={1} maxLength={256} pattern="[A-Za-z0-9_]+" autoComplete="off" value={form.key} onChange={e=>setForm({...form,key:e.target.value})} placeholder="DATABASE_URL"/></label>}
      <label>{form.id?'Replacement value':'Value'}<Input required type="password" autoComplete="new-password" maxLength={65536} value={form.value} onChange={e=>setForm({...form,value:e.target.value})} placeholder={form.type==='secret'?'Secret value':'Configuration value'}/></label>
      <label>Type<select value={form.type} onChange={e=>setForm({...form,type:e.target.value as 'config'|'secret'})}><option value="secret">Secret · write-only</option><option value="config">Config · readable in Vercel</option></select></label>
      <fieldset className="dep-targets"><legend>Applies to</legend>{environments.map(env=><label key={env}><input type="checkbox" checked={form.targets.includes(env)} onChange={()=>toggleTarget(env)}/>{cap(env)}</label>)}</fieldset>
      <label>Preview branch (optional)<Input value={form.branch} onChange={e=>setForm({...form,branch:e.target.value})} placeholder="feat/my-branch"/></label>
      {save.error&&<p className="dep-error" role="alert">{save.error.message}</p>}
      <div className="dep-actions"><Button type="submit" variant="primary" loading={save.isPending} disabled={!form.value.trim()||!form.targets.length||(!form.id&&!form.key.trim())}>Save variable</Button><Button type="button" disabled={save.isPending} onClick={()=>setForm(null)}>Cancel</Button></div>
    </form>}
    <div className="dep-table-scroll"><table className="dep-table"><thead><tr><th>Name</th><th>Type</th><th>Branch</th><th>Updated</th><th>Actions</th></tr></thead><tbody>{activeVars.map((v,i)=><tr key={v.id||v.name+'-'+i}><td><code>{v.name}</code></td><td>{v.type==='secret'?<span className="dep-secret">Secret</span>:cap(v.type||'config')}</td><td>{v.branch||'All'}</td><td>{dates(v.updated_at)}</td><td><div className="dep-actions"><Button size="small" disabled={!v.id||remove.isPending} onClick={()=>beginEdit(v)}>Replace value</Button><Button size="small" disabled={!v.id||remove.isPending} onClick={()=>{if(v.id&&window.confirm(`Delete ${v.name} from this Vercel project? This can affect future builds.`))remove.mutate(v.id)}}><Trash2 size={12}/>Delete</Button></div></td></tr>)}{!activeVars.length&&<tr><td colSpan={5}>{variables.isPending?'Loading configuration…':'No matching variables.'}</td></tr>}</tbody></table></div>
    <p className="dep-muted">Environment changes apply to new deployments. Redeploy this project after changing a value.</p>
    {remove.error&&<p className="dep-error" role="alert">{remove.error.message}</p>}
  </Section>
  <div className="dep-page"><Section title="Environment details"><Facts items={[[ 'Project',project?.name ],['Target',cap(target)],['Git provider',project?.git],['Production branch',project?.production_branch]]}/></Section><Section title="Recent deployments">{deployments.filter(d=>d.target===target).slice(0,4).map(d=><p key={d.uid}><Link to={idPath(d.uid)}>{d.state} · {shortDate(d.created)} →</Link></p>)}{!deployments.some(d=>d.target===target)&&<p>No builds returned for this target.</p>}</Section></div></div>}
  {[projectList.error,variables.error,builds.error].filter(Boolean).map((e,i)=><p role="alert" key={i}>{e!.message}</p>)}</div>
}
