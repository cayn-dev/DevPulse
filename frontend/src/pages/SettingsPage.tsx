import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useOutletContext } from 'react-router-dom'
import { useState } from 'react'
import { GitBranch, Plus, RefreshCw, Unplug } from 'lucide-react'
import { Button, Dialog, PageHeading } from '../components/Primitives'
import { api, request } from '../lib/api'
import { useTheme } from '../components/Theme'
import type { User } from '../lib/types'
import { relativeDate } from '../lib/format'
type GitHubAccount={id:string;login:string;active:boolean}
export function SettingsPage(){
 const {user}=useOutletContext<{user:User}>(),cache=useQueryClient(),{preference,setPreference}=useTheme()
 const accounts=useQuery({queryKey:['github-accounts'],queryFn:()=>request<GitHubAccount[]>('/api/github/accounts'),retry:false})
 const [removing,setRemoving]=useState<GitHubAccount|null>(null),[notice,setNotice]=useState('')
 const operation=useMutation({mutationFn:async({id,action}:{id:string;action:'activate'|'disconnect'})=>request('/api/github/accounts/'+id+(action==='activate'?'/activate':''),{method:action==='activate'?'POST':'DELETE'}),onSuccess:async()=>{setRemoving(null);await cache.invalidateQueries()}})
 const sync=useMutation({mutationFn:api.sync,onSuccess:async r=>{setNotice('Synchronized '+r.repository_count+' repositories.');await cache.invalidateQueries()}})
 return <div className="page-stack"><PageHeading title="Settings" description="Your workspace, accounts and connected tools."/><nav className="settings-sections">{[['DevPulse account','account'],['Appearance','appearance'],['Desktop preferences','desktop-settings'],['AI agents','agents'],['Integrations','integrations'],['Downloads','downloads'],['Updates','updates'],['Security','security']].map(([label,path])=><Link to={'/app/'+path} key={path}>{label} →</Link>)}</nav>
 <section className="center-section"><h2>Appearance</h2><div className="preference-row"><div><strong>Color theme</strong><small>Saved on this device.</small></div><select aria-label="Color theme" value={preference} onChange={e=>setPreference(e.target.value as typeof preference)}><option value="dark">Dark glass</option><option value="light">Light glass</option><option value="system">Follow system</option></select></div><Link to="/app/appearance">Accent, motion and transparency →</Link></section>
 <section className="center-section"><div className="spread"><h2>GitHub accounts</h2><Link className="button" to="/connect"><Plus size={14}/>Connect account</Link></div><p>Choose the account used for repository requests. Connecting or removing an account keeps your projects, tasks and DevPulse identity.</p>
 {accounts.data?.map(a=><div className="preference-row" key={a.id}><GitBranch size={20}/><div><strong>@{a.login}</strong><small>{a.active?'Active connection':'Saved connection'}</small></div><div className="quick-links">{!a.active&&<Button loading={operation.isPending} onClick={()=>operation.mutate({id:a.id,action:'activate'})}>Use account</Button>}<Button disabled={operation.isPending} onClick={()=>setRemoving(a)}><Unplug size={14}/>Disconnect</Button></div></div>)}
 {!accounts.data?.length&&<p>{accounts.isPending?'Loading accounts…':'No GitHub account connected.'}</p>}{accounts.error&&<p className="center-error" role="alert">{accounts.error.message}</p>}
 {user.github_connected&&<><div className="preference-row"><div><strong>Repository permissions</strong><small>Managed by the token or OAuth authorization you granted on GitHub.</small></div><code className="scope-chip">{user.scopes.join(', ')||'Public profile'}</code></div><div className="preference-row"><div><strong>{user.repository_count} repositories cached</strong><small>{user.synced_at?'Last synchronized '+relativeDate(user.synced_at):'Not synchronized yet'}</small></div><Button loading={sync.isPending} onClick={()=>sync.mutate()}><RefreshCw size={14}/>Sync now</Button></div></>}
 {(operation.error||sync.error)&&<p className="center-error" role="alert">{(operation.error||sync.error)?.message}</p>}{notice&&<p role="status">{notice}</p>}
 </section>{removing&&<Dialog title={'Disconnect @'+removing.login+'?'} description="Only this saved GitHub credential will be removed." onClose={()=>!operation.isPending&&setRemoving(null)} footer={<><Button disabled={operation.isPending} onClick={()=>setRemoving(null)}>Keep connected</Button><Button variant="danger" loading={operation.isPending} onClick={()=>{operation.mutate({id:removing.id,action:'disconnect'});setNotice('After disconnecting, revoke the token or OAuth grant in GitHub Settings → Applications or Personal access tokens.')}}>Disconnect GitHub</Button></>}><p>Your local projects, conversations, tasks and cached repository data are preserved. Revoke the credential in GitHub settings to end its remote access.</p></Dialog>}</div>
}
