/* Offline browser preview. All sample state belongs to this origin. */
import { fileRequest } from './files.js'
import { repositoryRequest } from './repositories.js'

(() => {
  const mode = localStorage.getItem('devpulse-web-mode') || (localStorage.getItem('devpulse-preview-v2') ? 'sample' : 'personal')
  const sample = mode === 'sample'
  document.documentElement.dataset.workspace = sample ? 'sample' : 'browser'
  const stamp = Date.now(), iso = new Date(stamp).toISOString()
  const groups = sample ? ['Atlas Web', 'Pulse API', 'Studio Docs'] : []
  const projects = groups.map((name,i)=>({id:'preview-'+i,name,path:'~/workspace/'+name.toLowerCase().replace(' ','-'),description:['Customer-facing web application','Service endpoints and authentication','Developer documentation'][i],language:['TypeScript','Python','TypeScript'][i],framework:['React','FastAPI','Astro'][i],created_at:iso,last_opened:iso}))
  const demoRepos=projects.map((p,i)=>({id:p.id,github_id:i+1,name:p.name.toLowerCase().replace(' ','-'),full_name:'preview/'+p.name.toLowerCase().replace(' ','-'),owner_login:'preview',description:p.description,html_url:'',clone_url:'',ssh_url:'',homepage:null,visibility:'private',primary_language:p.language,stargazers_count:0,forks_count:0,watchers_count:0,open_issues_count:0,default_branch:'main',license_name:null,topics:[],archived:false,fork:false,created_at_github:iso,updated_at_github:iso,pushed_at_github:iso,favorite:false}))
  const providers=['codex','claude','cursor'].map((id,i)=>({id,name:['OpenAI Codex','Claude Agent','Cursor Agent'][i],installed:false,status:'not_connected',models:[],capabilities:{modes:['ask']}}))
  const sessions=projects.slice(0,2).map((p,i)=>({id:'sample-session-'+i,title:['Review the settings form','Trace a failing preview build'][i],project_id:p.id,provider:providers[i].id,cwd:p.path,status:['idle','interrupted'][i],mode:'ask',messages:[{role:'user',text:'Show the next step for this project.',timestamp:iso},{role:'assistant',text:'Review the project files and the working tree before starting a new change. This is an example transcript.',timestamp:iso}],events:[{seq:i+1,provider:providers[i].id,session_id:'sample-session-'+i,type:'turn_completed',data:{},timestamp:iso}],updated_at:iso,pinned:i===0,archived:false}))
  const deployments=groups.map((name,i)=>({uid:'sample-build-'+i,name,project_id:projects[i].id,created:stamp-i*3600000-31000,building_at:stamp-i*3600000-28000,completed_at:stamp-i*3600000,state:i===1?'ERROR':'READY',target:i===1?'preview':'production',branch:i===1?'fix/session-timeout':'main',sha:['29bb1c4','8a71f13','9c76ab1'][i],author:'Preview workspace',error:i===1?'A required environment variable is missing in this example build.':null}))
  const seed={tasks:groups.map((p,i)=>({id:'task-'+i,text:['Review onboarding copy','Investigate preview failure','Update project guide'][i],description:'Example task for '+p,project_id:projects[i].id,status:['todo','in_progress','review'][i],priority:['normal','high','low'][i],done:false,created_at:iso})),threads:[],workflows:[{id:'example-review',name:'Review a failed preview build',action:'task',project_id:projects[1]?.id,instructions:'Inspect the failed build and document the next step.',enabled:true}],runs:[],files:{},newProjects:[]}
  if (!sample) seed.workflows = []
  const key = sample ? 'devpulse-preview-v2' : 'devpulse-personal-v1'
  const load = () => ({...structuredClone(seed), ...JSON.parse(localStorage.getItem(key) || '{}')})
  const user={id:sample?'preview':'browser',login:'local',name:sample?'Sample workspace':'Personal workspace',avatar_url:null,bio:null,repository_count:demoRepos.length,synced_at:null,scopes:[]}
  const respond=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
  const localOnly=()=>respond({detail:'This action needs the desktop app and your connected account. Preview changes stay in this browser.'},409)
  function route(u,m,b){
    const data=load()
    const save=()=>localStorage.setItem(key,JSON.stringify(data))
    const all=()=>[...projects,...data.newProjects].map(p=>({...p,last_opened:data.opened?.[p.id]||p.last_opened}))
    const projectsById=id=>all().find(p=>p.id===id)
    const path=u.pathname, [,,base,id,action,last]=path.split('/')
    if (base === 'web-mode' && m === 'POST' && ['sample','personal'].includes(b.mode)) {
      localStorage.setItem('devpulse-web-mode',b.mode); return respond({ok:true})
    }
    if (['repositories','overview','collections','favorites','activity','repo-tools','explore','sync','public-profile'].includes(base))
      return repositoryRequest({u,m,b,data,save,sample,demoRepos,respond})
    if(path.startsWith('/auth/'))return path==='/auth/status'?respond({oauth_ready:false,token_ready:false,local_ready:false,frontend_origin:location.origin}):localOnly()
    if(base==='me')return respond(user)
    if(base==='projects'){
      if(!id && m==='GET')return respond(all().filter(p=>p.name.toLowerCase().includes((u.searchParams.get('q')||'').toLowerCase())&&(!u.searchParams.get('language')||p.language===u.searchParams.get('language'))))
      if(!id&&m==='POST'&&b.action==='create'){const created = new Date().toISOString(); const p={id:crypto.randomUUID(),name:b.name,description:b.description,path:'browser/'+b.name,remote_url:null,language:null,framework:null,created_at:created,last_opened:created};const entries=Object.entries(b.files||{});if(entries.some(([path,text])=>!path||/[\\/]/.test(path)||['.','..','__proto__','constructor','prototype'].includes(path)||typeof text!=='string'))return respond({detail:'Invalid import filename or content.'},422);data.files[p.id]=Object.fromEntries(entries);data.newProjects.push(p);save();return respond(p)}
      const p=projectsById(id);if(!p)return localOnly()
      if(!action&&m==='DELETE'){
        if(!data.newProjects.some(project=>project.id===id))return respond({detail:'Sample projects are part of the example workspace.'},409)
        data.newProjects=data.newProjects.filter(project=>project.id!==id);delete data.files[id];if(data.folders)delete data.folders[id];if(data.opened)delete data.opened[id]
        for(const row of [...data.tasks,...data.workflows])if(row.project_id===id)row.project_id=null
        save();return respond({ok:true})
      }
      if(action==='open'){(data.opened??={})[id]=new Date().toISOString();save();return respond({...p,last_opened:data.opened[id]})}
      if(!action)return respond(p)
      return fileRequest({action,m,b,u,id,project:p,data,save,sample,respond})
    }
    if(base==='runtime'){if(m!=='GET')return localOnly();if(id==='providers')return respond(providers);if(id==='activity')return respond(sessions);if(id==='approvals')return respond([]);if(action==='sessions')return respond(last?sessions.find(s=>s.id===last):{items:sessions.filter(s=>s.provider===id&&s.project_id===u.searchParams.get('project_id'))});return respond([])}
    if(base==='local-work'){
      if(id==='diagnostics')return respond({git:false,vscode:false,projects:all().length,github_configured:!!data.publicProfile,public_login:data.publicProfile?.login})
      const items=data[id]
      if(!Array.isArray(items))return localOnly()
      const record=items.find(r=>r.id===action)
      const now=new Date().toISOString()
      if(id==='workflows' && last){
        if(!record)return respond({detail:'Workflow not found.'},404)
        const text=record.instructions,revision=JSON.stringify([record.name,record.action,text,record.project_id,record.enabled])
        if(last==='preview')return respond({text,revision})
        if(last==='run' && m==='POST'){
          const old=data.runs.find(r=>r.workflow_id===record.id && r.request_id===b.request_id)
          if(old)return respond(old)
          if(!record.enabled||b.revision!==revision||!b.confirm)return respond({detail:'The workflow changed. Refresh the preview.'},409)
          const task={id:crypto.randomUUID(),text,description:'',project_id:record.project_id,status:'todo',priority:'normal',done:false,created_at:now}
          const run={id:crypto.randomUUID(),workflow_id:action,name:record.name,task_id:task.id,output:text,created_at:now,request_id:b.request_id}
          data.tasks.push(task);data.runs.unshift(run);save();return respond(run)
        }
      }
      if(m==='GET')return respond(items)
      if(m==='POST'){
        const x={...b,id:crypto.randomUUID(),created_at:now}
        if(id==='tasks'){x.status ||= 'todo';x.priority ||= 'normal';x.done=x.status==='done'}
        items.push(x);save();return respond(x)
      }
      if(record&&['PATCH','PUT'].includes(m)){
        Object.assign(record,b)
        if(id==='tasks'){if(b.status)record.done=b.status==='done';else if('done' in b)record.status=b.done?'done':'todo';(record.history??=[]).push({time:now,fields:Object.keys(b)})}
        save();return respond(record)
      }
      if(record&&m==='DELETE'){items.splice(items.indexOf(record),1);if(id==='tasks')for(const r of data.runs)if(r.task_id===record.id)r.task_id=null;save();return respond({ok:true})}
    }
    if(base==='vercel'&&m==='GET'){if(id==='status')return respond({connected:sample,username:sample?'Sample account':null});if(id==='projects')return respond(action?[]:all().map(p=>({...p,git:'github',production_branch:'main'})));if(id==='logs')return respond([{created:stamp-30000,text:'Example build queued'},{created:stamp,text:action==='sample-build-1'?'Error: missing preview configuration':'Example build completed'}]);return respond(action?deployments.find(d=>d.uid===action):deployments.filter(d=>!u.searchParams.get('project')||d.project_id===u.searchParams.get('project')))}
    if(base==='ai'){
      if(id==='connections'&&m==='GET')return respond(['openai','anthropic','cursor'].map(provider=>({provider,connected:false,model:'',local_enabled:false})))
      if(id==='local-models')return respond({models:[]})
    }
    return localOnly()
  }
  const native=window.fetch.bind(window)
  window.fetch = async (input,init={}) => {
    const u=new URL(input instanceof Request?input.url:input,location.href)
    if (u.origin!==location.origin || !/^\/(api|auth)\//.test(u.pathname) || u.pathname==='/api/hosted-chat') return native(input,init)
    if(u.pathname==='/api/account'||u.pathname.startsWith('/api/account/')){
      const gateway=new URL('/api/account-gateway',location.origin)
      gateway.searchParams.set('route',u.pathname.slice('/api/account'.length).replace(/^\//,''))
      return native(gateway,{...init,credentials:'same-origin',cache:'no-store'})
    }
    if(u.pathname.startsWith('/api/vercel/') && !sample){
      const gateway=new URL('/api/vercel-gateway',location.origin)
      gateway.search=u.search
      gateway.searchParams.set('route',u.pathname.slice('/api/vercel/'.length))
      return native(gateway,{...init,credentials:'same-origin',cache:'no-store'})
    }
    async function run() {
      try {
        const body=init.body?JSON.parse(init.body):{}
        return await route(u,init.method||'GET',body)
      } catch (error) {
        return respond({detail:error?.name==='QuotaExceededError'?'Browser storage is full. Free space and try again.':error.message||'The workspace could not complete this request.'},error.status||400)
      }
    }
    // Serialize browser writes across tabs so two edits cannot silently replace each other.
    if(navigator.locks && init.method && init.method!=='GET') return navigator.locks.request(key,run)
    return run()
  }
  if (!location.hash && /^\/app(?:\/|$)/.test(location.pathname)) {
    history.replaceState(null, '', '/#' + location.pathname + location.search)
  }
  if(!/^#\/(app|connect|privacy|terms)([/?]|$)/.test(location.hash))location.hash='/app'
})()
