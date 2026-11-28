import { useEffect, useState } from 'react'
import { desktop, type DesktopSettings, type MonitorState } from '../lib/desktop'
import { Button } from './Primitives'
export function DesktopAutomation(){
 const [prefs,setPrefs]=useState<DesktopSettings|null>(null),[state,setState]=useState<MonitorState|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{if(!desktop)return;void Promise.all([desktop.settings(),desktop.monitorState()]).then(([p,s])=>{setPrefs(p);setState(s)}).catch(e=>setError(e.message));return desktop.onMonitor(setState)},[])
 if(!desktop)return null
 async function save(patch:Partial<DesktopSettings>){setBusy(true);setError('');try{setPrefs(await desktop!.saveSettings(patch))}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section className="center-section"><div className="spread"><h2>Background checks</h2><Button disabled={state?.running||busy||!prefs?.monitorRepositories&&!prefs?.monitorDeployments} loading={state?.running} onClick={async()=>{try{setState(await desktop!.runMonitor())}catch(e){setError((e as Error).message)}}}>Run checks now</Button></div><p>Checks run only while DevPulse is open. Each service requires a connected account. New deployment failures can send a Windows notification.</p>
 {prefs&&<>{([['monitorRepositories','Refresh GitHub repositories'],['monitorDeployments','Watch Vercel deployments']] as const).map(([key,label])=><label className="preference-row" key={key}><span>{label}</span><input type="checkbox" checked={prefs[key]} disabled={busy} onChange={e=>save({[key]:e.target.checked})}/></label>)}<label className="preference-row"><span>Check interval</span><select aria-label="Check interval" disabled={busy} value={prefs.monitorInterval} onChange={e=>save({monitorInterval:Number(e.target.value)})}>{[5,15,30,60].map(n=><option key={n} value={n}>Every {n} minutes</option>)}</select></label></>}
 {error&&<p role="alert" className="center-error">{error}</p>}<details><summary>Check history · {state?.history.length||0}</summary>{state?.history.slice(0,30).map((r,i)=><div className="row-line" key={r.time+i}><strong>{r.name} · {r.status}</strong><p>{r.detail}</p><small>{new Date(r.time).toLocaleString()}</small></div>)}{!state?.history.length&&<p>No checks have run yet.</p>}</details></section>
}
