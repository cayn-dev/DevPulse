// Browser projects belong to this origin. Native projects use the FastAPI filesystem adapter.
function clean(path) {
  if (typeof path !== 'string' || !path || path.length > 400 || /[\\\x00-\x1f]/.test(path) ||
      path.split('/').some(part => !part || ['.','..','__proto__','prototype','constructor'].includes(part))) {
    throw Error('Enter a relative path inside this project.')
  }
  return path
}
async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), n=>n.toString(16).padStart(2,'0')).join('')
}
export async function fileRequest({action,m,b,u,id,project,data,save,sample,respond}) {
  const seeded = sample && id.startsWith('preview-')
  const initial = seeded ? {'README.md':'# '+project.name+'\n\nAn editable example in your browser preview.\n','src/index.ts':'export const workspace = "DevPulse"\n'} : {}
  const fs = data.files[id] ??= {...initial}
  const folders = (data.folders ??= {})[id] ??= []
  const paths = Object.keys(fs)
  const dirs = new Set(folders)
  for (const path of paths.concat(folders)) {
    const parts=path.split('/')
    while(parts.length>1){parts.pop();dirs.add(parts.join('/'))}
  }
  const rel=u.searchParams.get('path')||''
  const exists = path => Object.hasOwn(fs,path) || dirs.has(path)
  function checkParent(path) {
    const parts=path.split('/')
    while(parts.length>1){parts.pop();if(Object.hasOwn(fs,parts.join('/')))throw Error('A file occupies the parent folder.')}
  }
  const failure=(detail,status=409)=>respond({detail},status)
  if (action==='tree') {
    const prefix=rel?clean(rel)+'/':''
    const children=[...dirs].map(path=>({path,directory:true,size:null})).concat(paths.map(path=>({path,directory:false,size:new Blob([fs[path]]).size})))
      .filter(item=>item.path.startsWith(prefix)&&!item.path.slice(prefix.length).includes('/'))
      .map(item=>({...item,name:item.path.slice(prefix.length)}))
      .sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name))
    return respond({items:children,limited:false})
  }
  if(action==='file') {
    const path=clean(m==='PUT'?b.path:rel)
    if(m==='PUT') {
      checkParent(path)
      if(dirs.has(path))return failure('A folder already uses that path.')
      const current=Object.hasOwn(fs,path)?await digest(fs[path]):null
      if(current!==b.expected_hash)return failure('This file changed. Reopen it before saving.')
      if(typeof b.content!=='string')return failure('Enter file content.',422)
      fs[path]=b.content
      save()
    }
    if(!Object.hasOwn(fs,path))return failure('File not found.',404)
    return respond({path,content:fs[path],hash:await digest(fs[path])})
  }
  if(action==='files' && m==='POST') {
    const path=clean(b.path)
    if(b.action==='mkdir') {
      if(exists(path))return failure('This path already exists.')
      checkParent(path);folders.push(path)
    } else {
      if(!Object.hasOwn(fs,path))return failure('File not found.',404)
      if(await digest(fs[path])!==b.expected_hash)return failure('This file changed. Reopen it before continuing.')
      if(b.action==='rename') {
        const next=clean(b.destination)
        if(exists(next))return failure('The destination already exists.')
        checkParent(next);fs[next]=fs[path]
      } else if(b.action!=='delete')return failure('Unknown file operation.',422)
      delete fs[path]
    }
    save();return respond({path:b.action==='rename'?b.destination:path})
  }
  if(action==='search') {
    const q=(u.searchParams.get('q')||'').toLowerCase()
    const matches=[]
    for(const path of paths) {
      const lines=fs[path].split('\n')
      for(let i=0;q && i<lines.length;i++)if(lines[i].toLowerCase().includes(q)){
        matches.push({path,line:i+1,text:lines[i]})
        if(matches.length===500)return respond({matches,limited:true})
      }
    }
    return respond({matches,limited:false})
  }
  if(action==='git' && m==='GET')return respond({is_repository:false,branch:null,changes:[],branches:[],commits:[]})
  if(action==='diff')return respond({path:rel,original:fs[rel]||'',modified:fs[rel]||'',diff:''})
  if(action==='terminal' && ['pwd','ls'].includes(b.command))return respond({command:b.command,output:b.command==='pwd'?project.path:[...dirs,...paths].sort().join('\n')})
  return failure('Open this project in DevPulse Desktop to use native tools.')
}
