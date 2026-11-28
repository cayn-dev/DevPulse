const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const hosts=['github.com','objects.githubusercontent.com','release-assets.githubusercontent.com','github-releases.githubusercontent.com','download.visualstudio.microsoft.com','update.code.visualstudio.com','code.visualstudio.com','nodejs.org','ollama.com','desktop.docker.com','cursor.com','downloads.cursor.com'];
function downloadURL(value){
 if(typeof value!=='string'||value.length>4096)throw Error('Enter a supported HTTPS download address.');
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.includes(u.hostname))throw Error('Use an HTTPS download from GitHub or a supported tool provider.');
 if([...u.searchParams.keys()].some(k=>/token|secret|password|authorization/i.test(k)))throw Error('Use a public download URL without credentials.');
 return u.href;
}
function safeName(value){return path.basename(String(value||'download').replaceAll('\\','/')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'').slice(0,180)||'download'}
async function createDownloads({app,session,shell,dialog,window,getSettings,emit}){
 const file=path.join(app.getPath('userData'),'downloads.json');let records=[],queue=Promise.resolve();
 const items=new Map(),pending=new Map(),reserved=new Set();
 try{records=JSON.parse(await fsp.readFile(file,'utf8')).filter(r=>r&&typeof r.id==='string'&&typeof r.path==='string').slice(-100).map(r=>({...r,state:['active','paused'].includes(r.state)?'interrupted':r.state,canResume:false,speed:0}))}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
 const list=()=>records.map(r=>({...r}));
 function persist(){const data=JSON.stringify(records.slice(-100));queue=queue.catch(()=>{}).then(async()=>{await fsp.writeFile(file+'.tmp',data,{mode:0o600});await fsp.rename(file+'.tmp',file)});return queue}
 const notify=()=>emit('devpulse:downloads',list());
 session.webRequest.onBeforeRequest((details,callback)=>{let allowed=false;try{const u=new URL(details.url);allowed=u.protocol==='https:'&&hosts.includes(u.hostname)}catch{}callback({cancel:!allowed})});
 session.on('will-download',(_event,item)=>{
  const source=item.getURLChain()[0],job=pending.get(source);
  if(!job){item.cancel();return}
  pending.delete(source);clearTimeout(job.timeout);
  let base=safeName(item.getFilename()),dest=path.join(job.directory,base),n=1;
  while(fs.existsSync(dest)||reserved.has(dest)){const ext=path.extname(base);dest=path.join(job.directory,path.basename(base,ext)+' ('+(n++)+')'+ext)}
  reserved.add(dest);item.setSavePath(dest);
  const record={id:crypto.randomUUID(),name:path.basename(dest),url:source,path:dest,state:'active',received:0,total:item.getTotalBytes(),speed:0,canResume:false,createdAt:new Date().toISOString(),error:''};
  records.push(record);items.set(record.id,item);let previous=0,when=Date.now(),lastEmit=0;
  item.on('updated',(_e,state)=>{
   const now=Date.now(),bytes=item.getReceivedBytes();
   record.received=bytes;record.total=item.getTotalBytes();record.canResume=item.canResume();
   record.state=state==='interrupted'?'interrupted':item.isPaused()?'paused':'active';
   if(now-when>=500){record.speed=record.state==='active'?Math.max(0,(bytes-previous)*1000/(now-when)):0;previous=bytes;when=now}
   if(now-lastEmit>=250){notify();lastEmit=now}
  });
  item.once('done',(_e,state)=>{
   record.state=state;record.received=item.getReceivedBytes();record.speed=0;record.canResume=false;
   record.error=state==='interrupted'?'Download interrupted. Check your connection, free disk space and folder permissions.':'';
   items.delete(record.id);reserved.delete(dest);void persist().catch(()=>{});notify();
  });
  void persist().catch(()=>{});notify();job.resolve({...record});
 });
 async function start(raw){
  const url=downloadURL(raw);
  if(pending.has(url))throw Error('This download is already being started.');
  let directory=getSettings().downloadDirectory||app.getPath('downloads');
  directory=await fsp.realpath(directory);await fsp.access(directory,fs.constants.W_OK);
  if(!((await fsp.stat(directory)).isDirectory()))throw Error('Choose a download folder in Settings.');
  return new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{pending.delete(url);reject(Error('The download did not start. Check the URL and connection.'))},30000);timeout.unref();
   pending.set(url,{directory,resolve,reject,timeout});
   try{session.downloadURL(url)}catch{clearTimeout(timeout);pending.delete(url);reject(Error('Could not start the download.'))}
  });
 }
 async function action(id,action){
  const r=records.find(r=>r.id===id);if(!r)throw Error('Download not found.');
  const item=items.get(id);
  if(action==='pause'&&item){item.pause();r.state='paused';r.speed=0;r.canResume=item.canResume()}
  else if(action==='resume'&&item&&item.canResume()){item.resume();r.state='active'}
  else if(action==='cancel'&&item){item.cancel()}
  else if(action==='retry'&&['interrupted','cancelled'].includes(r.state))return start(r.url);
  else if(action==='folder'){await fsp.access(r.path);shell.showItemInFolder(r.path)}
  else if(action==='open'&&r.state==='completed'){
   await fsp.access(r.path);
   const answer=await dialog.showMessageBox(window(),{type:'question',buttons:['Cancel','Open file'],defaultId:0,cancelId:0,title:'Open downloaded file',message:r.name,detail:'Open this file using its associated application. Only open files from a source you trust.'});
   if(answer.response===1){const error=await shell.openPath(r.path);if(error)throw Error(error)}
  }else throw Error('This action is unavailable for the current download state.');
  notify();await persist();return list();
 }
 return {list,start,action,close:async()=>{for(const item of items.values())item.cancel();await persist()}};
}
module.exports={createDownloads,downloadURL,safeName};
