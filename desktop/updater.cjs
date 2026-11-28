const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const repository='cayn-dev/DevPulse';
function versionParts(v){const m=/^(\d+)\.(\d+)\.(\d+)(?:-([a-zA-Z0-9.-]+))?$/.exec(v);if(!m)throw Error('Invalid release version.');return [Number(m[1]),Number(m[2]),Number(m[3]),m[4]||'']}
function newer(a,b){const x=versionParts(a),y=versionParts(b);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i]}if(!x[3]&&y[3])return true;if(x[3]&&!y[3])return false;return x[3].localeCompare(y[3],undefined,{numeric:true})>0}
function manifest(release,current,channel){
 if(release.draft||release.prerelease&&channel!=='beta')throw Error('Release channel mismatch.');
 const version=String(release.tag_name||'').replace(/^v/,'');versionParts(version);
 const name='DevPulse-Offline-'+version+'-x64.exe';
 const asset=release.assets?.find(a=>a.name===name),sums=release.assets?.find(a=>a.name==='SHA256SUMS.txt');
 const prefix='https://github.com/'+repository+'/releases/download/v'+version+'/';
 if(!asset||!sums||asset.browser_download_url!==prefix+name||sums.browser_download_url!==prefix+'SHA256SUMS.txt'||!Number.isSafeInteger(asset.size)||asset.size<1024||asset.size>1073741824)throw Error('This release has no valid Windows installer and checksum file.');
 return {version,name,url:asset.browser_download_url,checksumURL:sums.browser_download_url,size:asset.size,notes:String(release.body||'').slice(0,24000),available:newer(version,current)};
}
async function digest(file){const h=crypto.createHash('sha256');for await(const c of fs.createReadStream(file))h.update(c);return h.digest('hex')}
async function githubJSON(url){
 const response=await fetch(url,{headers:{Accept:'application/vnd.github+json','User-Agent':'DevPulse-Updater'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error(response.status===403||response.status===429?'GitHub rate limit reached. Try checking later.':'Could not check GitHub Releases. Check your connection.');
 return response.json();
}
function createUpdater({app,getSettings,emit}){
 let state={status:'idle',current:app.getVersion(),version:'',notes:'',received:0,total:0,error:'',installable:app.isPackaged&&process.platform==='win32'&&fs.existsSync(path.join(path.dirname(process.execPath),'.devpulse-install'))};
 let release=null,verified='',expected='',busy=false,controller;
 const publish=patch=>{state={...state,...patch};emit('devpulse:update',{...state});return {...state}};
 async function check(){
  if(busy)return {...state};busy=true;
  publish({status:'checking',error:''});
  try{
   const channel=getSettings().updateChannel;
   let raw=await githubJSON('https://api.github.com/repos/'+repository+'/releases'+(channel==='stable'?'/latest':'?per_page=25'));
   if(Array.isArray(raw)){raw=raw.filter(x=>!x.draft&&/^v\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(x.tag_name)).sort((a,b)=>newer(a.tag_name.slice(1),b.tag_name.slice(1))?-1:1)[0]}
   if(!raw)throw Error('No published release is available.');
   release=manifest(raw,app.getVersion(),channel);verified='';expected='';
   return publish({status:release.available?'available':'current',version:release.version,notes:release.notes,received:0,total:release.size,checkedAt:new Date().toISOString()});
  }catch(e){return publish({status:'error',error:e.message})}finally{busy=false}
 }
 async function download(){
  if(busy)throw Error('An update operation is already running.');
  if(!release?.available)throw Error('Check for a newer release first.');
  busy=true;controller=new AbortController();const timer=setTimeout(()=>controller.abort(),600000);timer.unref();
  const dir=path.join(app.getPath('userData'),'updates'),file=path.join(dir,release.name),partial=file+'.part';
  publish({status:'downloading',received:0,total:release.size,error:''});
  try{
   await fsp.mkdir(dir,{recursive:true});
   const response=await fetch(release.checksumURL,{signal:controller.signal});
   if(!response.ok||Number(response.headers.get('content-length')||0)>64000)throw Error('The release checksum could not be read.');
   const sums=await response.text();if(sums.length>64000)throw Error('Invalid checksum manifest.');
   const line=sums.split(/\r?\n/).map(x=>/^([a-f0-9]{64})\s+\*?(.+)$/.exec(x)).find(x=>x&&x[2]===release.name);
   if(!line)throw Error('Installer checksum is missing. Installation has been blocked.');expected=line[1];
   const download=await fetch(release.url,{signal:controller.signal});
   if(!download.ok||!download.body)throw Error('The installer could not be downloaded.');
   const handle=await fsp.open(partial,'w',0o600);const hash=crypto.createHash('sha256');let bytes=0,last=0;
   try{for await(const chunk of download.body){bytes+=chunk.length;if(bytes>release.size)throw Error('Installer size exceeds the release metadata.');hash.update(chunk);await handle.writeFile(chunk);if(Date.now()-last>200){publish({received:bytes});last=Date.now()}}}finally{await handle.close()}
   publish({status:'verifying',received:bytes});
   if(bytes!==release.size||hash.digest('hex')!==expected)throw Error('Installer verification failed. Nothing was installed.');
   await fsp.rename(partial,file);verified=file;return publish({status:'ready'});
  }catch(e){await fsp.rm(partial,{force:true}).catch(()=>{});return publish({status:controller.signal.aborted?'available':'error',error:controller.signal.aborted?'Download cancelled.':e.message})}
  finally{clearTimeout(timer);busy=false}
 }
 async function install(){
  if(state.status!=='ready'||!verified||!state.installable)throw Error('Automatic installation requires an installed Windows copy of DevPulse.');
  if(await digest(verified)!==expected)throw Error('The downloaded installer changed. Download it again.');
  // NSIS receives its existing installation root as a separate, final argument.
  const target=path.dirname(path.dirname(process.execPath));
  const child=spawn(verified,['/UPDATE','/D='+target],{detached:true,stdio:'ignore',windowsHide:false});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',()=>reject(Error('Windows could not launch the installer.')))});
  child.unref();publish({status:'installing'});app.quit();return {...state};
 }
 return {state:()=>({...state}),check,download,install,cancel:()=>{controller?.abort();return {...state}}};
}
module.exports={createUpdater,versionParts,newer,manifest,digest};
