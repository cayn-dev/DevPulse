const git = 'https://api.github.com'
const namePattern = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i
async function github(path) {
  const response = await fetch(git+path,{headers:{Accept:'application/vnd.github+json'},credentials:'omit',redirect:'error'})
  if(!response.ok){
    const message = response.status===404?'GitHub could not find that public resource.':response.status===403||response.status===429?'GitHub request limit reached. Try again later.':'GitHub is temporarily unavailable.'
    throw Object.assign(Error(message),{status:response.status})
  }
  return {body:await response.json(),remaining:response.headers.get('x-ratelimit-remaining')}
}
function normalize(r) {
  return {...r,id:String(r.id),github_id:r.id,owner_login:r.owner.login,primary_language:r.language,
    stargazers_count:r.stargazers_count,created_at_github:r.created_at,updated_at_github:r.updated_at,pushed_at_github:r.pushed_at,
    license_name:r.license?.name||null,visibility:r.visibility||'public',favorite:false,topics:r.topics||[]}
}
async function loadProfile(login) {
  if(!namePattern.test(login))throw Error('Enter a GitHub username.')
  const profile=(await github('/users/'+login)).body
  const repos=[]
  for(let page=1;;page++){
    const result=(await github('/users/'+encodeURIComponent(profile.login)+'/repos?sort=updated&per_page=100&page='+page)).body
    repos.push(...result.map(normalize))
    if(result.length<100)break
  }
  return {login:profile.login,synced_at:new Date().toISOString(),repos}
}
function page(items,q) {
  const size=Math.max(1,Math.min(100,Number(q.get('page_size'))||24)),number=Math.max(1,Number(q.get('page'))||1)
  return {items:items.slice((number-1)*size,number*size),total:items.length,page:number,page_size:size}
}
function filtered(rows,q) {
  const term=(q.get('q')||'').toLowerCase()
  const result=rows.filter(r=>(r.name+' '+(r.description||'')).toLowerCase().includes(term) &&
    (!q.get('language')||q.get('language')===r.primary_language) && ['archived','fork','favorite'].every(k=>!q.has(k)||r[k]===(q.get(k)==='true')))
  const field=({created:'created_at_github',stars:'stargazers_count',forks:'forks_count',issues:'open_issues_count',name:'name'})[q.get('sort')]||'updated_at_github'
  return result.sort((a,b)=>(typeof a[field]==='number'?a[field]-b[field]:String(a[field]||'').localeCompare(String(b[field]||'')))*(q.get('order')==='asc'?1:-1))
}
async function resources(repo,kind,ref) {
  const root='/repos/'+repo.full_name.split('/').map(encodeURIComponent).join('/')
  if(!['branches','commits','pulls','issues','readme','actions','settings'].includes(kind))throw Error('Unknown repository view.')
  if(ref){
    if(!['issues','pulls','commits'].includes(kind))throw Error('Unknown reference.')
    const r=(await github(root+'/'+kind+'/'+encodeURIComponent(ref))).body
    return {title:r.title||r.commit?.message,text:r.body||r.commit?.message||'',author:r.user?.login||r.author?.login,state:r.state,url:r.html_url,branch:r.head?.ref,base:r.base?.ref,files:(r.files||[]).map(f=>({name:f.filename,added:f.additions,removed:f.deletions}))}
  }
  const result=(await github(root+({settings:'',actions:'/actions/runs?per_page=30',readme:'/readme'}[kind]??'/'+kind+'?per_page=30'))).body
  if(kind==='readme'){
    if(result.encoding!=='base64'||result.size>256000)throw Error('README exceeds the preview limit.')
    return [{id:result.sha,title:result.name,url:result.html_url,text:new TextDecoder().decode(Uint8Array.from(atob(result.content),c=>c.charCodeAt(0)))}]
  }
  if(kind==='settings')return ['visibility','default_branch','archived','has_issues','has_wiki'].map(key=>({id:key,title:key.replaceAll('_',' '),text:String(result[key])}))
  return (result.workflow_runs||result).filter(r=>kind!=='issues'||!r.pull_request).map(r=>({id:r.number||r.sha||r.id||r.name,title:r.title||r.display_title||r.name||r.commit?.message,text:r.conclusion||r.status||'',url:r.html_url}))
}
export async function repositoryRequest({u,m,b,data,save,sample,demoRepos,respond}) {
  const [,,area,id,action,kind,ref]=u.pathname.split('/').map(decodeURIComponent),q=u.searchParams
  const profile=data.publicProfile
  const favorites=data.favorites??=[]
  const collections=data.collections??=[]
  const rows=(profile?.repos||(sample?demoRepos:[])).map(r=>({...r,favorite:favorites.includes(r.github_id)}))
  const fail=(detail,status=404)=>respond({detail},status)
  if(area==='public-profile'||area==='sync'){
    if(m==='GET')return respond({login:profile?.login||null,synced_at:profile?.synced_at||null})
    if(m==='DELETE'){delete data.publicProfile;save();return respond({ok:true})}
    const next=await loadProfile((b.login||profile?.login||'').trim())
    data.publicProfile=next;save()
    return respond({login:next.login,synced_at:next.synced_at,repository_count:next.repos.length})
  }
  if(area==='repositories')return id?(rows.some(r=>r.owner_login===id&&r.name===action)?respond(rows.find(r=>r.owner_login===id&&r.name===action)):fail('Repository not found.')):respond(page(filtered(rows,q),q))
  if(area==='favorites'){
    const key=Number(id)
    if(!rows.some(r=>r.github_id===key))return fail('Repository not found.')
    data.favorites=m==='PUT'?[...new Set([...favorites,key])]:favorites.filter(v=>v!==key);save();return respond({ok:true})
  }
  if(area==='overview'){
    const totals={},count=rows.length
    for(const r of rows)if(r.primary_language)totals[r.primary_language]=(totals[r.primary_language]||0)+1
    return respond({total_repositories:count,public_repositories:rows.filter(r=>r.visibility==='public').length,total_stars:rows.reduce((n,r)=>n+r.stargazers_count,0),total_forks:rows.reduce((n,r)=>n+r.forks_count,0),archived_repositories:rows.filter(r=>r.archived).length,forked_repositories:rows.filter(r=>r.fork).length,favorites:rows.filter(r=>r.favorite).length,primary_languages:Object.entries(totals).sort((a,b)=>b[1]-a[1]).map(([language,n])=>({language,repositories:n,share:100*n/count})),recently_updated:rows.slice(0,8),synced_at:profile?.synced_at||null})
  }
  if(area==='collections'){
    const item=collections.find(c=>c.id===id), view=c=>({...c,repository_count:c.members.filter(k=>rows.some(r=>r.github_id===k)).length})
    if(!id&&m==='GET')return respond(collections.map(view))
    if(!id&&m==='POST'){const next={id:crypto.randomUUID(),name:b.name,color:b.color,members:[],created_at:new Date().toISOString()};collections.push(next);save();return respond(view(next))}
    if(!item)return fail('Collection not found.')
    if(action==='repositories'&&m==='GET')return respond(page(rows.filter(r=>item.members.includes(r.github_id)),q))
    if(action==='repositories'){const key=Number(kind);item.members=m==='PUT'?[...new Set([...item.members,key])]:item.members.filter(k=>k!==key)}
    else if(m==='PATCH'){item.name=b.name;item.color=b.color}
    else if(m==='DELETE')data.collections=collections.filter(c=>c.id!==id)
    save();return respond(view(item))
  }
  if(area==='activity'){
    const events=profile?(await github('/users/'+encodeURIComponent(profile.login)+'/events/public?per_page=30')).body:[]
    return respond({items:events.map(e=>({id:e.id,type:e.type,repository:e.repo.name,url:'https://github.com/'+e.repo.name,created_at:e.created_at,summary:e.payload?.action||e.type.replace(/Event$/,'')})),coverage_note:profile?'Recent public events from GitHub.':'Import a public GitHub profile in Repositories to see activity.'})
  }
  if(area==='explore'){
    const {body,remaining}=await github('/search/repositories?per_page=24&q='+encodeURIComponent(q.get('q')||'stars:>100'))
    return respond({items:body.items,total_count:body.total_count,rate_limit_remaining:remaining===null?null:Number(remaining)})
  }
  const repo=rows.find(r=>r.owner_login===id&&r.name===action)
  if(!repo)return fail('Repository not found.')
  if(m!=='GET')return fail('Open GitHub to publish this change.',409)
  if(!profile)return respond(kind==='readme'?[{id:'sample',title:'README.md',text:'# '+repo.name+'\n\n'+repo.description}]:[])
  return respond(await resources(repo,kind,ref))
}
