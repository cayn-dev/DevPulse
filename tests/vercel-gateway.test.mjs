import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import handler from '../api/vercel-gateway.mjs'

test('Vercel sessions are encrypted, origin-bound on writes, and environment values stay on the provider',async(t)=>{
  const origin='https://workspace.example',token='test-token-for-gateway'
  process.env.DEVPULSE_WEB_SESSION_KEY=randomBytes(32).toString('base64')
  t.after(()=>{delete process.env.DEVPULSE_WEB_SESSION_KEY})
  t.mock.method(globalThis,'fetch', async url=>{
    assert.equal(url.origin,'https://api.vercel.com')
    const value=url.pathname==='/v2/user'?{user:{username:'test'}}:url.pathname.endsWith('/env')?{envs:[{key:'DATABASE_URL',value:'private-value',type:'encrypted'}]}:{projects:[]}
    return Response.json(value)
  })
  async function call(route,method='GET',body={},cookie='',from=origin){
    const result={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},json(v){this.body=v;return this}}
    await handler({query:{route},method,body,headers:{host:'workspace.example',origin:from,cookie}},result)
    return result
  }
  assert.equal((await call('status')).body.connected,false)
  assert.equal((await call('connection','PUT',{token},'','https://other.example')).code,403)
  const connected=await call('connection','PUT',{token,team:'team_example'})
  const cookie=connected.headers['Set-Cookie']
  assert.ok(cookie.includes('HttpOnly')&&cookie.includes('SameSite=Strict')&&!cookie.includes(token))
  const header=cookie.split(';')[0]
  assert.equal((await call('status','GET',{},header)).body.username,'test')
  const result=await call('projects/prj_test/environment','GET',{},header)
  assert.equal(result.body[0].name,'DATABASE_URL')
  assert.ok(!JSON.stringify(result.body).includes('private-value'))
  assert.equal((await call('deployments','POST',{confirm:false},header)).code,400)
  assert.match((await call('connection','DELETE',{},header)).headers['Set-Cookie'],/Max-Age=0/)
})
