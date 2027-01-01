import {createCipheriv,createDecipheriv,randomBytes,createHash,createHmac} from 'node:crypto'
const sessionName='__Host-devpulse-account',flowName='__Host-devpulse-account-flow'
function fail(status,message){throw Object.assign(Error(message),{status})}
function config(){
 const url=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_PUBLISHABLE_KEY||''
 if(!url||!key)return null
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url))fail(503,'The account service needs administrator attention.')
 let valid=key.startsWith('sb_publishable_')&&key.length>25&&key.length<500
 if(!valid){try{valid=JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='anon'}catch{}}
 if(!valid)fail(503,'The account service needs a publishable key.')
 return {url,key}
}
function dnsFailure(error){
 const pending=[error],seen=new Set()
 while(pending.length){const value=pending.pop();if(!value||typeof value!=='object'||seen.has(value))continue;seen.add(value);if(['ENOTFOUND','EAI_AGAIN','EAI_NONAME','EAI_NODATA'].includes(value.code))return true;if(value.cause)pending.push(value.cause);if(Array.isArray(value.errors))pending.push(...value.errors)}
 return false
}
function encryptionKey(){const master=Buffer.from(process.env.DEVPULSE_WEB_SESSION_KEY||'','base64');if(master.length!==32)fail(503,'The account service is not ready.');return createHmac('sha256',master).update('devpulse/account-gateway/session/v1').digest()}
function seal(data,name=sessionName){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',encryptionKey(),iv);c.setAAD(Buffer.from(name));const v=Buffer.concat([iv,Buffer.alloc(16),c.update(JSON.stringify(data),'utf8'),c.final()]);c.getAuthTag().copy(v,12);const result=v.toString('base64url');if(result.length>3700)fail(502,'The provider returned an oversized session.');return result}
function unseal(req,name){const value=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(name+'='))?.slice(name.length+1);if(!value)return null;try{const b=Buffer.from(value,'base64url'),c=createDecipheriv('aes-256-gcm',encryptionKey(),b.subarray(0,12));c.setAAD(Buffer.from(name));c.setAuthTag(b.subarray(12,28));const data=JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]));return data.until>Date.now()?data:null}catch{return null}}
function cookie(res,name,value,age){const line=name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;const prior=res.getHeader('Set-Cookie');res.setHeader('Set-Cookie',[...(Array.isArray(prior)?prior:prior?[prior]:[]),line])}
async function remote(cfg,method,endpoint,body,token){
 const r=await fetch(cfg.url+'/auth/v1/'+endpoint,{method,headers:{apikey:cfg.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)})
 if(!r.ok)fail(r.status===429?429:[400,401,403,422].includes(r.status)?401:502,r.status===429?'Too many attempts. Please wait before trying again.':'Sign-in could not be completed. Check your details and email verification, then try again.')
 return r.status===204?{}:await r.text().then(s=>s?JSON.parse(s):{})
}
const summary=u=>u?{id:u.id,email:u.email||'',name:String(u.user_metadata?.name||u.user_metadata?.full_name||'').slice(0,200),verified:!!u.email_confirmed_at}:null
function save(res,data){if(!data.access_token||!data.refresh_token||!data.user?.id)fail(502,'The provider did not return a session.');const age=30*86400;cookie(res,sessionName,seal({access:data.access_token,refresh:data.refresh_token,expires:Date.now()+Math.min(Number(data.expires_in)||3600,86400)*1000,until:Date.now()+age*1000}),age);return summary(data.user)}
function credentials(body,password=true){if(typeof body.email!=='string'||body.email.length>320||!/^\S+@[^\s@]+\.[^\s@]+$/.test(body.email))fail(422,'Enter a valid email address.');if(password&&(typeof body.password!=='string'||body.password.length<8||body.password.length>256))fail(422,'Use a password of 8 to 256 characters.')}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Cookie');res.setHeader('X-Content-Type-Options','nosniff')
 const method=req.method,route=String(req.query?.route||''),body=req.body||{},origin='https://'+req.headers.host
 try{
 if(['POST','PUT','PATCH','DELETE'].includes(method)&&req.headers.origin!==origin)fail(403,'Open DevPulse to perform this action.')
 if(JSON.stringify(body).length>6000)fail(413,'Request too large.')
 const cfg=config();if(cfg)encryptionKey()
 if(route==='configuration'&&method==='GET')return res.json({configured:!!cfg,...(cfg?{url:cfg.url,key:cfg.key}:{})})
 if(!cfg){if(!route&&method==='GET')return res.json({configured:false,account:null,providers:{},error:'',project_url:'',managed:true});fail(503,'Account sign-in is being configured. You can continue using your local workspace.')}
 let auth=unseal(req,sessionName)
 async function access(){if(!auth)fail(401,'Sign in to DevPulse first.');if(auth.expires<Date.now()+60000){const refreshed=await remote(cfg,'POST','token?grant_type=refresh_token',{refresh_token:auth.refresh});save(res,refreshed);auth={...auth,access:refreshed.access_token,refresh:refreshed.refresh_token,expires:Date.now()+(Number(refreshed.expires_in)||3600)*1000}}return auth.access}
 if(!route&&method==='GET'){
 const settings=await remote(cfg,'GET','settings');let account=null,problem=''
 if(auth){try{account=summary(await remote(cfg,'GET','user',undefined,await access()))}catch(e){if(e.status===401){cookie(res,sessionName,'',0);problem='Your session expired. Please sign in again.'}else throw e}}
 return res.json({configured:true,account,providers:Object.fromEntries(['google','apple','github'].map(p=>[p,!!settings.external?.[p]])),error:problem,project_url:cfg.url,managed:true})
 }
 if(['sign-in','sign-up','recover','resend','verify'].includes(route)&&method==='POST'){
 credentials(body,['sign-in','sign-up'].includes(route)||route==='verify'&&body.kind==='recovery')
 if(route==='sign-in')return res.json({account:save(res,await remote(cfg,'POST','token?grant_type=password',{email:body.email,password:body.password}))})
 if(route==='sign-up'){const data=await remote(cfg,'POST','signup',{email:body.email,password:body.password,data:{name:String(body.name||'').slice(0,200)}});return res.json({verification_required:!data.access_token,account:data.access_token?save(res,data):null})}
 if(route==='recover'||route==='resend'){await remote(cfg,'POST',route==='recover'?'recover':'resend',{email:body.email,...(route==='resend'?{type:'signup'}:{})});return res.json({ok:true})}
 if(!['signup','recovery'].includes(body.kind)||typeof body.token!=='string'||!/^\d{6,16}$/.test(body.token))fail(422,'Enter the email verification code.')
 const data=await remote(cfg,'POST','verify',{email:body.email,token:body.token,type:body.kind});if(body.kind==='recovery')await remote(cfg,'PUT','user',{password:body.password},data.access_token);return res.json({account:save(res,data)})
 }
 if(!route&&method==='PATCH'){if(typeof body.name!=='string'||!body.name.trim()||body.name.length>200)fail(422,'Enter your display name.');return res.json({account:summary(await remote(cfg,'PUT','user',{data:{name:body.name.trim()}},await access()))})}
 if(route==='sign-out'&&method==='POST'){let revoked=true;if(auth){try{await remote(cfg,'POST','logout?scope=local',undefined,await access())}catch{revoked=false}}cookie(res,sessionName,'',0);cookie(res,flowName,'',0);return res.json({ok:true,remote_revoked:revoked})}
 if(route==='oauth'&&method==='POST'){
 if(!['google','apple','github'].includes(body.provider))fail(422,'Choose a supported sign-in provider.')
 const settings=await remote(cfg,'GET','settings');if(!settings.external?.[body.provider])fail(409,'This sign-in provider is not enabled yet.')
 const verifier=randomBytes(32).toString('base64url'),nonce=randomBytes(24).toString('base64url');cookie(res,flowName,seal({verifier,nonce,until:Date.now()+600000},flowName),600)
 const url=new URL(cfg.url+'/auth/v1/authorize');url.search=new URLSearchParams({provider:body.provider,redirect_to:origin+'/api/account-gateway?route=callback&flow='+nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'s256'}).toString();return res.json({url:url.href})
 }
 if(route==='callback'&&method==='GET'){
 const flow=unseal(req,flowName);cookie(res,flowName,'',0)
 if(!flow||flow.nonce!==req.query.flow||typeof req.query.code!=='string'||req.query.code.length>4096)fail(400,'This sign-in request expired. Return to DevPulse and try again.')
 save(res,await remote(cfg,'POST','token?grant_type=pkce',{auth_code:req.query.code,code_verifier:flow.verifier}));res.setHeader('Location','/#/app/account');return res.status(303).end()
 }
 fail(404,'Unknown account action.')
 }catch(e){const detail=e.status?e.message:dnsFailure(e)?'The Supabase project URL could not be resolved. Check that the Project URL is correct and that the project is active. Your local workspace remains available.':'The account provider could not be reached. Please try again.';return res.status(e.status||502).json({detail})}
}
