import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import handler from '../api/account-gateway.mjs'

const host='workspace.example',origin='https://'+host
const publicKey='sb_publishable_'+ 'p'.repeat(40)
const user={id:'account-123',email:'developer@example.com',email_confirmed_at:'now',user_metadata:{name:'Developer'}}
const session={user,access_token:'private-access-token',refresh_token:'private-refresh-token',expires_in:3600}
function client(){return async(route='',method='GET',body={},cookies='',extra={})=>{
 const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},getHeader(k){return this.headers[k]},status(v){this.code=v;return this},json(v){this.body=v;return this},end(){return this}}
 await handler({query:{route,...extra.query},method,body,headers:{host,origin,cookie:cookies,...extra.headers}},res)
 return res
}}
const cookies=r=>(r.headers['Set-Cookie']||[]).map(s=>s.split(';')[0]).join('; ')

test('hosted account contracts protect sessions and preserve provider boundaries',async t=>{
 const oldEnv={...process.env}
 t.after(()=>{for(const key of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','DEVPULSE_WEB_SESSION_KEY']){if(oldEnv[key]===undefined)delete process.env[key];else process.env[key]=oldEnv[key]}})
 const call=client();let requests=[],responder
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  const parsed=new URL(url)
  assert.equal(parsed.origin,'https://test-project.supabase.co')
  assert.equal(init.redirect,'error')
  assert.equal(init.headers.apikey,publicKey)
  const request={url:parsed,method:init.method,headers:init.headers,body:init.body?JSON.parse(init.body):null}
  requests.push(request)
  return responder?responder(request):Response.json(parsed.pathname.endsWith('/settings')?{external:{google:true,apple:false,github:true}}:parsed.pathname.endsWith('/user')?user:session)
 })
 delete process.env.SUPABASE_URL;delete process.env.SUPABASE_PUBLISHABLE_KEY
 await t.test('missing configuration stays usable without a fake account',async()=>{
  assert.deepEqual((await call()).body,{configured:false,account:null,providers:{},error:'',project_url:'',managed:true})
  assert.equal((await call('sign-in','POST')).code,503)
 })
 process.env.SUPABASE_URL='https://test-project.supabase.co';process.env.SUPABASE_PUBLISHABLE_KEY=publicKey
 process.env.DEVPULSE_WEB_SESSION_KEY=randomBytes(32).toString('base64')
 await t.test('only public project configuration can be discovered',async()=>{
  assert.deepEqual((await call('configuration')).body,{configured:true,url:process.env.SUPABASE_URL,key:publicKey})
  process.env.SUPABASE_PUBLISHABLE_KEY='sb_secret_forbidden'
  assert.equal((await call('configuration')).code,503)
  process.env.SUPABASE_PUBLISHABLE_KEY=publicKey
  const key=process.env.DEVPULSE_WEB_SESSION_KEY;delete process.env.DEVPULSE_WEB_SESSION_KEY
  assert.equal((await call()).code,503)
  process.env.DEVPULSE_WEB_SESSION_KEY=key
 })
 let saved
 await t.test('password sign-in stores encrypted HttpOnly cookies and enforces Origin',async()=>{
  const before=requests.length
  assert.equal((await call('sign-in','POST',{email:user.email,password:'password123'},'',{headers:{origin:'https://attacker.example'}})).code,403)
  assert.equal(requests.length,before)
  const result=await call('sign-in','POST',{email:user.email,password:'password123'})
  assert.equal(result.code,200);assert.equal(result.body.account.id,user.id)
  saved=cookies(result)
  assert.ok(result.headers['Set-Cookie'][0].includes('Secure; HttpOnly; SameSite=Lax'))
  assert.ok(!JSON.stringify(result).includes(session.access_token));assert.ok(!JSON.stringify(result).includes(session.refresh_token))
  assert.equal((await call('','GET',{},saved)).body.account.id,user.id)
  assert.equal((await call('','GET',{},saved+'tampered')).body.account,null)
  assert.equal((await call('','PATCH',{name:'  '},saved)).code,422)
  const updated=await call('','PATCH',{name:'  New name  '},saved)
  assert.equal(updated.code,200);assert.deepEqual(requests.at(-1).body,{data:{name:'New name'}})
 })
 await t.test('OAuth is PKCE-bound and callback state cannot be substituted',async()=>{
  assert.equal((await call('oauth','POST',{provider:'apple'})).code,409)
  const start=await call('oauth','POST',{provider:'github'}),url=new URL(start.body.url),callback=new URL(url.searchParams.get('redirect_to'))
  assert.equal(url.searchParams.get('provider'),'github');assert.equal(url.searchParams.get('code_challenge_method'),'s256')
  const before=requests.length
  assert.equal((await call('callback','GET',{},cookies(start),{query:{flow:'wrong',code:'auth-code'}})).code,400)
  assert.equal(requests.length,before)
  const end=await call('callback','GET',{},cookies(start),{query:{flow:callback.searchParams.get('flow'),code:'auth-code'}})
  assert.equal(end.code,303);assert.equal(end.headers.Location,'/#/app/account')
  assert.equal(requests.at(-1).body.auth_code,'auth-code')
  assert.equal(createHash('sha256').update(requests.at(-1).body.code_verifier).digest('base64url'),url.searchParams.get('code_challenge'))
  assert.ok(end.headers['Set-Cookie'].some(s=>s.startsWith('__Host-devpulse-account-flow=;')&&s.includes('Max-Age=0')))
 })
 await t.test('expired access tokens refresh on the server and invalid sessions clear',async()=>{
  responder=()=>Response.json({...session,expires_in:1})
  const signed=await call('sign-in','POST',{email:user.email,password:'password123'})
  responder=r=>Response.json(r.url.pathname.endsWith('/settings')?{external:{}}:r.url.pathname.endsWith('/user')?user:session)
  const result=await call('','GET',{},cookies(signed))
  assert.equal(result.body.account.id,user.id)
  assert.ok(requests.some(r=>r.url.searchParams.get('grant_type')==='refresh_token'&&r.body.refresh_token===session.refresh_token))
  assert.ok(result.headers['Set-Cookie'])
  responder=r=>r.url.pathname.endsWith('/user')?Response.json({error:'sensitive provider text'},{status:401}):Response.json({external:{}})
  const invalid=await call('','GET',{},saved)
  assert.equal(invalid.body.account,null);assert.ok(invalid.headers['Set-Cookie'][0].includes('Max-Age=0'))
  assert.ok(!JSON.stringify(invalid).includes('sensitive provider text'))
  responder=undefined
 })
 await t.test('email verification, recovery and logout use real provider actions',async()=>{
  responder=r=>Response.json(r.url.pathname.endsWith('/signup')?{user}:session)
  assert.equal((await call('sign-up','POST',{email:user.email,password:'password123'})).body.verification_required,true)
  assert.equal((await call('recover','POST',{email:user.email})).body.ok,true)
  assert.equal((await call('resend','POST',{email:user.email})).body.ok,true)
  const before=requests.length
  assert.equal((await call('verify','POST',{email:user.email,token:'123456',kind:'recovery',password:'short'})).code,422)
  assert.equal(requests.length,before)
  const verified=await call('verify','POST',{email:user.email,token:'123456',kind:'recovery',password:'replacement123'})
  assert.equal(verified.body.account.id,user.id);assert.deepEqual(requests.at(-1).body,{password:'replacement123'})
  assert.equal(requests.at(-1).headers.Authorization,'Bearer '+session.access_token)
  responder=()=>Response.json({error:'private text'},{status:500})
  const out=await call('sign-out','POST',{},saved)
  assert.equal(out.body.remote_revoked,false);assert.ok(out.headers['Set-Cookie'].at(-2).includes('Max-Age=0'))
  responder=undefined
 })
 await t.test('validation and upstream failures do not expose credentials',async()=>{
  const before=requests.length
  assert.equal((await call('sign-in','POST',{email:'invalid',password:'secret'})).code,422)
  assert.equal((await call('sign-in','POST',{pad:'x'.repeat(6100)})).code,413)
  assert.equal(requests.length,before)
  responder=()=>Response.json({error:'secret provider details'},{status:429})
  const limited=await call('sign-in','POST',{email:user.email,password:'password123'})
  assert.equal(limited.code,429);assert.ok(!JSON.stringify(limited).includes('secret provider details'))
 responder=()=>{const cause=Object.assign(new Error('getaddrinfo ENOTFOUND private-project.supabase.co'),{code:'ENOTFOUND'});throw Object.assign(new TypeError('fetch failed'),{cause})}
 const unresolved=await call()
 assert.equal(unresolved.code,502)
 assert.match(unresolved.body.detail,/Project URL is correct and that the project is active/)
 assert.ok(!JSON.stringify(unresolved).includes('private-project'))
 responder=undefined
 })
})
