const fs=require('node:fs/promises');
const path=require('node:path');
function createMonitor({app,settings,request,notify,emit}){
 const file=path.join(app.getPath('userData'),'automation-history.json');let running=false,closed=false,history=[],seen=new Set(),initialized=false,queue=Promise.resolve(),last=0;
 const snapshot=()=>({running,history:history.slice(-100).reverse()});
 async function save(){const text=JSON.stringify({history:history.slice(-100),seen:[...seen].slice(-500),initialized});queue=queue.catch(()=>{}).then(async()=>{await fs.writeFile(file+'.tmp',text);await fs.rename(file+'.tmp',file)});await queue}
 async function restore(){try{const data=JSON.parse(await fs.readFile(file,'utf8'));history=(data.history||[]).slice(-100);seen=new Set((data.seen||[]).slice(-500));initialized=!!data.initialized}catch{}}
 const ready=restore();
 async function run(manual=false){
  await ready;if(running||closed)return snapshot();
  const prefs=settings();if(!manual&&Date.now()-last<(prefs.monitorInterval||15)*60000)return snapshot();
  if(!prefs.monitorRepositories&&!prefs.monitorDeployments)return snapshot();
  running=true;last=Date.now();emit('devpulse:monitor',snapshot());
  for(const [enabled,kind] of [[prefs.monitorRepositories,'Repository refresh'],[prefs.monitorDeployments,'Deployment monitor']]){
   if(!enabled)continue;
   try{
    let detail;
    if(kind==='Repository refresh'){const result=await request('/api/sync','POST');detail='Synchronized '+result.repository_count+' repositories.'}
    else{const result=await request('/api/vercel/deployments','GET');let failures=0;
     for(const build of result){if(build.state==='ERROR'&&!seen.has(build.uid)){failures++;if(initialized&&prefs.notifications)notify(build.name+' deployment failed.')}seen.add(build.uid)}
     initialized=true;detail='Checked '+result.length+' deployments. '+failures+' newly observed failures.'}
    history.push({time:new Date().toISOString(),name:kind,status:'completed',detail});
   }catch(e){history.push({time:new Date().toISOString(),name:kind,status:'failed',detail:e.message})}
  }
  running=false;await save();emit('devpulse:monitor',snapshot());return snapshot();
 }
 const timer=setInterval(()=>{void run().catch(()=>{})},60000);timer.unref();
 return {state:async()=>{await ready;return snapshot()},run:()=>run(true),close:()=>{closed=true;clearInterval(timer)}};
}
module.exports={createMonitor};
