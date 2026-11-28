const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {EventEmitter}=require('node:events');
const {loadSettings}=require('./settings.cjs');
const {downloadURL,safeName,createDownloads}=require('./downloads.cjs');
const {newer,manifest,createUpdater}=require('./updater.cjs');
const {createMonitor}=require('./monitor.cjs');
test('preferences persist allowlisted settings without accepting injected options',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dp-prefs-'));
 try{const a=await loadSettings(dir);await a.save({notifications:false,autoCheckUpdates:false,updateChannel:'beta',monitorInterval:5,arbitrary:'secret'});const b=await loadSettings(dir);assert.equal(b.get().notifications,false);assert.equal(b.get().monitorInterval,5);assert.equal(b.get().arbitrary,undefined)}finally{await fs.rm(dir,{recursive:true,force:true})}
});
test('downloads only allow HTTPS tool hosts and normalize traversal filenames',()=>{
 for(const url of ['file:///C:/secret','http://github.com/x','https://github.com.evil.example/x','https://a:b@github.com/x','https://github.com/x?token=secret'])assert.throws(()=>downloadURL(url));
 assert.equal(downloadURL('https://github.com/cayn-dev/DevPulse/releases'),'https://github.com/cayn-dev/DevPulse/releases');
 assert.equal(safeName('../../payload.exe'),'payload.exe');
});
test('download lifecycle persists completion, reserves unique paths and never automatically opens files',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dp-download-'));const session=new EventEmitter();session.webRequest={onBeforeRequest:()=>{}};
 class Item extends EventEmitter{getURLChain(){return [this.url]}getFilename(){return 'test.txt'}setSavePath(p){this.path=p}getTotalBytes(){return 8}getReceivedBytes(){return this.bytes||0}canResume(){return true}isPaused(){return !!this.paused}pause(){this.paused=true}resume(){this.paused=false}cancel(){this.emit('done',{},'cancelled')}}
 let latest;session.downloadURL=url=>{latest=new Item();latest.url=url;queueMicrotask(()=>session.emit('will-download',{},latest))};
 let opened=false;
 const args={app:{getPath:()=>dir},session,shell:{openPath:()=>{opened=true},showItemInFolder:()=>{}},dialog:{},window:()=>null,getSettings:()=>({}),emit:()=>{}};
 try{
  const manager=await createDownloads(args);const r=await manager.start('https://github.com/test/test/releases/download/v1/test.txt');
  await manager.action(r.id,'pause');assert.equal(manager.list()[0].state,'paused');
  await manager.action(r.id,'resume');assert.equal(manager.list()[0].state,'active');
  await fs.writeFile(latest.path,'12345678');latest.bytes=8;latest.emit('done',{},'completed');
  await manager.close();assert.equal(opened,false);
  const restored=await createDownloads({...args,session:Object.assign(new EventEmitter(),{webRequest:{onBeforeRequest:()=>{}},downloadURL:()=>{}})});
  assert.equal(restored.list()[0].state,'completed');assert.equal(restored.list()[0].received,8);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});
test('release selection rejects wrong repositories, missing checksums and downgrade',()=>{
 const v='0.5.0',prefix='https://github.com/cayn-dev/DevPulse/releases/download/v'+v+'/';
 const release={tag_name:'v'+v,assets:[{name:'DevPulse-Offline-'+v+'-x64.exe',browser_download_url:prefix+'DevPulse-Offline-'+v+'-x64.exe',size:2048},{name:'SHA256SUMS.txt',browser_download_url:prefix+'SHA256SUMS.txt'}]};
 assert.equal(manifest(release,'0.4.0','stable').available,true);assert.equal(manifest(release,'0.6.0','stable').available,false);
 assert.equal(newer('0.5.0','0.5.0-beta.2'),true);assert.equal(newer('0.5.0-beta.10','0.5.0-beta.2'),true);
 assert.throws(()=>manifest({...release,assets:release.assets.slice(0,1)},'0.4.0','stable'));
 assert.throws(()=>manifest({...release,assets:[{...release.assets[0],browser_download_url:'https://evil.example/installer.exe'},release.assets[1]]},'0.4.0','stable'));
});
test('updater verifies downloaded bytes and blocks a checksum mismatch',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dp-update-')),original=global.fetch;
 const payload=Buffer.alloc(2048,7),name='DevPulse-Offline-0.5.0-x64.exe',prefix='https://github.com/cayn-dev/DevPulse/releases/download/v0.5.0/';
 const release={tag_name:'v0.5.0',body:'Notes',assets:[{name,browser_download_url:prefix+name,size:payload.length},{name:'SHA256SUMS.txt',browser_download_url:prefix+'SHA256SUMS.txt'}]};
 let checksum=crypto.createHash('sha256').update(payload).digest('hex');
 global.fetch=async url=>new Response(url.includes('api.github.com')?JSON.stringify(release):url.endsWith('.txt')?checksum+'  '+name:payload);
 const updater=createUpdater({app:{getVersion:()=> '0.4.0',isPackaged:false,getPath:()=>dir},getSettings:()=>({updateChannel:'stable'}),emit:()=>{}});
 try{assert.equal((await updater.check()).status,'available');assert.equal((await updater.download()).status,'ready');assert.deepEqual(await fs.readFile(path.join(dir,'updates',name)),payload);await assert.rejects(updater.install());await updater.check();checksum='0'.repeat(64);assert.equal((await updater.download()).status,'error');assert.match(updater.state().error,/verification failed/)}finally{global.fetch=original;await fs.rm(dir,{recursive:true,force:true})}
});
test('monitor records service failures and does not announce pre-existing deployment errors',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dp-monitor-'));let alerts=0,round=0;
 const monitor=createMonitor({app:{getPath:()=>dir},settings:()=>({monitorRepositories:true,monitorDeployments:true,notifications:true}),request:async route=>{
  if(route==='/api/sync')throw Error('Connect GitHub first.');return [{uid:'dpl_'+round,name:'App',state:'ERROR'}];
 },notify:()=>alerts++,emit:()=>{}});
 try{await monitor.run();assert.equal(alerts,0);round++;await monitor.run();assert.equal(alerts,1);const state=await monitor.state();assert.equal(state.history.filter(r=>r.status==='failed').length,2);monitor.close()}finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('concurrent preference changes are merged in submission order',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dp-prefs-queue-'));
 try{const store=await loadSettings(dir);await Promise.all([store.save({notifications:false}),store.save({updateChannel:'beta'}),store.save({monitorInterval:30})]);const restored=await loadSettings(dir);assert.equal(restored.get().notifications,false);assert.equal(restored.get().updateChannel,'beta');assert.equal(restored.get().monitorInterval,30)}finally{await fs.rm(dir,{recursive:true,force:true})}
});
