import test from 'node:test'
import assert from 'node:assert/strict'
import { fileRequest } from './files.js'
import { repositoryRequest } from './repositories.js'

const respond=(v,status=200)=>({v,status})
test('Browser files retain content, reject stale writes, and support rename, search and removal', async()=>{
  const data={files:{}}
  const call=(action,m,b={},path='')=>fileRequest({action,m,b,u:new URL('https://example.test/api/test?'+path),id:'project',project:{name:'Test',path:'browser/Test'},data,save(){},sample:false,respond})
  const create=await call('file','PUT',{path:'docs/a.md',content:'hello',expected_hash:null})
  assert.equal(create.status,200)
  assert.equal((await call('file','PUT',{path:'docs/a.md',content:'other',expected_hash:null})).status,409)
  const update=await call('file','PUT',{path:'docs/a.md',content:'hello\nworld',expected_hash:create.v.hash})
  assert.deepEqual((await call('search','GET',{},'q=world')).v.matches,[{path:'docs/a.md',line:2,text:'world'}])
  assert.equal((await call('file','PUT',{path:'docs/a.md',content:'stale',expected_hash:create.v.hash})).status,409)
  await call('files','POST',{path:'docs/a.md',destination:'docs/b.md',action:'rename',expected_hash:update.v.hash})
  assert.equal((await call('tree','GET',{},'path=docs')).v.items[0].name,'b.md')
  await call('files','POST',{path:'docs/b.md',action:'delete',expected_hash:update.v.hash})
  assert.equal((await call('file','GET',{},'path=docs/b.md')).status,404)
})
test('Repository favorites, filters and collection membership use the saved workspace',async()=>{
  const data={},demoRepos=[{github_id:5,name:'A',description:'test',primary_language:'Go'},{github_id:8,name:'B',description:'second',primary_language:'Python'}]
  const call=(path,m='GET',b={})=>repositoryRequest({u:new URL('https://example.test/api/'+path),m,b,data,save(){},sample:true,demoRepos,respond})
  await call('favorites/8','PUT')
  assert.deepEqual((await call('repositories?favorite=true&language=Python')).v.items.map(r=>r.name),['B'])
  const {v}=await call('collections','POST',{name:'Selected',color:'purple'})
  await call('collections/'+v.id+'/repositories/8','PUT')
  assert.equal((await call('collections')).v[0].repository_count,1)
  assert.equal((await call('collections/'+v.id+'/repositories')).v.items[0].name,'B')
  assert.equal((await call('repositories?q=unknown')).v.total,0)
})
