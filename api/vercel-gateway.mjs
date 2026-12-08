import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const cookieName='__Host-devpulse-vercel'
const teamId=/^[A-Za-z0-9_-]{0,100}$/
const projectId=/^prj_[A-Za-z0-9_-]{1,180}$/
const buildId=/^dpl_[A-Za-z0-9_-]{1,180}$/
const envId=/^[A-Za-z0-9_-]{1,200}$/
const envTargets=new Set(['production','preview','development'])
const maxAge=8*3600
function fail(status,message){throw Object.assign(Error(message),{status})}
function key(){const v=Buffer.from(process.env.DEVPULSE_WEB_SESSION_KEY||'','base64');if(v.length!==32)fail(503,'Deployment connections are unavailable.');return v}
function seal(auth){
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key(),iv)
  const body=Buffer.concat([cipher.update(JSON.stringify({...auth,expires:Date.now()+maxAge*1000}),'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url')
}
function unseal(req){
  const prefix=cookieName+'='
  const entry=(req.headers.cookie||'').split(/;\s*/).find(c=>c.startsWith(prefix))
  if(!entry)return null
  const secret=key()
  try{
    const bytes=Buffer.from(entry.slice(prefix.length),'base64url'), cipher=createDecipheriv('aes-256-gcm',secret,bytes.subarray(0,12))
    cipher.setAuthTag(bytes.subarray(12,28))
    const saved=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString())
    return saved.expires>Date.now()?saved:null
  } catch {return null}
}
function setCookie(res,value,age){res.setHeader('Set-Cookie',cookieName+'='+value+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age)}
function redact(value,token){
  return String(value||'').replaceAll(token,'[redacted]').replace(/\b([\w-]*(?:token|secret|password|api_key|database_url)[\w-]*)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,'$1=[redacted]').replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi,'$1[redacted]@').replace(/\b(Bearer\s+)[\w.\-]+|\b(?:sk-|ghp_|github_pat_|vcp_)[A-Za-z0-9_-]{8,}/gi,'[redacted]').slice(0,8000)
}
async function call(auth,path,{method='GET',params={},body}={}){
  const url=new URL(path,'https://api.vercel.com')
  for(const [k,v] of Object.entries({...params,...(auth.team?{teamId:auth.team}:{})}))url.searchParams.set(k,v)
  const r=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+auth.token,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body!==undefined?JSON.stringify(body):undefined})
  if(!r.ok){const reasons={401:'Vercel rejected the token.',403:'Check your token and team permissions.',404:'Vercel resource not found.',429:'Vercel rate limit reached.'};fail([401,403,404,429].includes(r.status)?r.status:502,reasons[r.status]||'Vercel could not complete the request.')}
  if(r.status===204)return {}
  const text=await r.text()
  return text?JSON.parse(text):{}
}
function deployment(d,auth){
  const state=d.readyState||d.state||'UNKNOWN',meta=d.meta||{},src=d.gitSource||{}
  return {uid:d.uid||d.id,project_id:d.projectId,name:d.name,state,url:/^(?:[\w-]+\.)+[\w-]+$/.test(d.url||'')?d.url:null,target:d.customEnvironment?.slug||d.target||'preview',created:d.createdAt||d.created,building_at:d.buildingAt,completed_at:d.readyStateAt,ready_at:state==='READY'?d.ready:null,branch:meta.githubCommitRef||src.ref,sha:meta.githubCommitSha||src.sha,author:meta.githubCommitAuthorName||d.creator?.username,message:redact(meta.githubCommitMessage,auth.token),error:state==='ERROR'?redact(d.errorMessage,auth.token):null,error_code:d.errorCode}
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Vary','Cookie')
  try{
    const method=req.method, route=Array.isArray(req.query.route)?req.query.route.join('/'):String(req.query.route||''), [section,id,extra,resourceId]=route.split('/')
    const write=['PUT','PATCH','DELETE','POST'].includes(method)
    if(write&&req.headers.origin!=='https://'+req.headers.host)fail(403,'Open your DevPulse workspace to perform this action.')
    const body=req.body||{}
    if(route==='connection'&&method==='DELETE'){setCookie(res,'',0);return res.json({ok:true})}
    if(route==='connection'&&method==='PUT'){
      const token=body.token?.trim(),team=body.team||''
      if(typeof token!=='string'||!/^\S{8,1800}$/.test(token)||typeof team!=='string'||!teamId.test(team))fail(422,'Check the Vercel token and team ID.')
      const auth={token,team}, info=await call({...auth,team:''},'/v2/user')
      await call(auth,'/v9/projects',{params:{limit:1}})
      setCookie(res,seal(auth),maxAge)
      return res.json({connected:true,username:info.user.username,team})
    }
    const auth=unseal(req)
    if(route==='status'&&method==='GET'){
      if(!auth)return res.json({connected:false})
      const info=await call({...auth,team:''},'/v2/user')
      return res.json({connected:true,username:info.user.username,team:auth.team})
    }
    if(!auth)fail(401,'Connect your Vercel account first.')
    if(method==='GET'){
      if(route==='projects')return res.json((await call(auth,'/v9/projects',{params:{limit:100}})).projects.map(p=>({id:p.id,name:p.name,production_branch:p.link?.productionBranch,git:p.link?.type})))
      if(section==='projects'&&projectId.test(id)&&extra==='environment'){
        const result=await call(auth,'/v10/projects/'+id+'/env',{params:{decrypt:'false'}})
        return res.json(result.envs.map(e=>({id:e.id||e.uid,name:e.key,targets:e.target||[],type:e.type,branch:e.gitBranch,updated_at:e.updatedAt})))
      }
      if(route==='deployments'){
        const project=req.query.project
        if(project&&!projectId.test(project))fail(422,'Invalid project ID.')
        const result=await call(auth,'/v6/deployments',{params:{limit:100,...(project?{projectId:project}:{})}})
        return res.json(result.deployments.map(d=>deployment(d,auth)))
      }
      if(section==='deployments'&&buildId.test(id)&&!extra)return res.json(deployment(await call(auth,'/v13/deployments/'+id),auth))
      if(section==='logs'&&buildId.test(id)&&!extra){
        const rows=await call(auth,'/v3/deployments/'+id+'/events',{params:{limit:100,direction:'backward'}})
        return res.json(rows.filter(r=>r.payload?.text).reverse().map(r=>({created:r.payload.date||r.created,text:redact(r.payload.text,auth.token)})))
      }
    }
    if(section==='projects'&&projectId.test(id)&&extra==='environment'&&!resourceId&&method==='POST'){
      const {key,value,type='secret',target,gitBranch}=body
      if(typeof key!=='string'||!/^[A-Za-z0-9_]{1,256}$/.test(key)||typeof value!=='string'||!value.length||value.length>65536||!['secret','config'].includes(type)||!Array.isArray(target)||!target.length||target.length>3||target.some(e=>!envTargets.has(e))||gitBranch!==undefined&&(typeof gitBranch!=='string'||!/^[^\s\x00-\x1f]{1,200}$/.test(gitBranch)))fail(422,'Check the environment variable name, value, type and targets.')
      const payload={key,value,type,target,...(gitBranch?{gitBranch}:{})}
      const created=await call(auth,'/v10/projects/'+id+'/env',{method:'POST',body:[payload]})
      return res.json({ok:true,created:Array.isArray(created)?created.length:1})
    }
    if(section==='projects'&&projectId.test(id)&&extra==='environment'&&envId.test(resourceId||'')&&method==='PATCH'){
      const {value,type='secret',target,gitBranch}=body
      if(typeof value!=='string'||!value.length||value.length>65536||!['secret','config'].includes(type)||!Array.isArray(target)||!target.length||target.length>3||target.some(e=>!envTargets.has(e))||gitBranch!==undefined&&(typeof gitBranch!=='string'||!/^[^\s\x00-\x1f]{1,200}$/.test(gitBranch)))fail(422,'Check the replacement value, type and targets.')
      await call(auth,'/v9/projects/'+id+'/env/'+resourceId,{method:'PATCH',body:{value,type,target,...(gitBranch?{gitBranch}:{})}})
      return res.json({ok:true})
    }
    if(section==='projects'&&projectId.test(id)&&extra==='environment'&&envId.test(resourceId||'')&&method==='DELETE'){
      if(body.confirm!==true)fail(400,'Confirm deletion of this environment variable.')
      await call(auth,'/v9/projects/'+id+'/env/'+resourceId,{method:'DELETE'})
      return res.json({ok:true})
    }
    if(section==='deployments'&&buildId.test(id||'')&&extra==='cancel'&&method==='POST'){
      if(body.confirm!==true)fail(400,'Review and confirm the cancellation.')
      const original=await call(auth,'/v13/deployments/'+id)
      if(['READY','ERROR','CANCELED'].includes(original.readyState||original.state))fail(409,'Only an active deployment can be canceled.')
      const result=await call(auth,'/v12/deployments/'+id+'/cancel',{method:'PATCH'})
      return res.json({ok:true,status:result.readyState||'CANCELED'})
    }
    if(section==='deployments'&&method==='POST'){
      if(body.confirm!==true)fail(400,'Review and confirm this deployment.')
      let payload
      if(!id){
        if(!projectId.test(body.project)||typeof body.branch!=='string'||!/^\S{1,200}$/.test(body.branch)||!['preview','production'].includes(body.target))fail(422,'Invalid deployment target.')
        const p=await call(auth,'/v9/projects/'+body.project)
        if(p.link?.type!=='github'||!p.link.repoId)fail(409,'Connect the Vercel project to GitHub first.')
        payload={name:p.name,project:p.id,gitSource:{type:'github',repoId:p.link.repoId,ref:body.branch},...(body.target==='production'?{target:'production'}:{})}
      } else if(buildId.test(id)&&extra==='redeploy'){
        const p=await call(auth,'/v13/deployments/'+id);payload={name:p.name,deploymentId:id}
      } else fail(404,'Unknown deployment operation.')
      const run=await call(auth,'/v13/deployments',{body:payload});return res.json({id:run.id,status:run.readyState})
    }
    fail(404,'Unknown deployment operation.')
  }catch(e){return res.status(e.status||502).json({detail:e.status?e.message:'Vercel could not be reached.'})}
}
