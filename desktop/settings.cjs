const fs=require('node:fs/promises');
const path=require('node:path');
const defaults={autoCheckUpdates:true,updateChannel:'stable',notifications:true,startAtLogin:false,downloadDirectory:'',vscodePath:'',monitorRepositories:false,monitorDeployments:false,monitorInterval:15};
function clean(input){
 const out={};
 if([5,15,30,60].includes(input?.monitorInterval))out.monitorInterval=input.monitorInterval;
 for(const key of ['autoCheckUpdates','notifications','startAtLogin','monitorRepositories','monitorDeployments'])if(typeof input?.[key]==='boolean')out[key]=input[key];
 if(['stable','beta'].includes(input?.updateChannel))out.updateChannel=input.updateChannel;
 for(const key of ['downloadDirectory','vscodePath'])if(typeof input?.[key]==='string'&&input[key].length<4096)out[key]=input[key];
 return out;
}
async function loadSettings(dir){
 const file=path.join(dir,'desktop-settings.json');let values={...defaults},queue=Promise.resolve();
 try{values={...values,...clean(JSON.parse(await fs.readFile(file,'utf8')))}}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
 return {get:()=>({...values}),save:async patch=>{
  const validated=clean(patch);
  queue=queue.catch(()=>{}).then(async()=>{const next={...values,...validated};await fs.writeFile(file+'.tmp',JSON.stringify(next),{mode:0o600});await fs.rename(file+'.tmp',file);values=next;return {...values}});
  return queue;
 }};
}
module.exports={loadSettings,clean};
