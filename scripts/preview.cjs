const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'preview-dist'));
const front=path.join(root,'frontend');
const build=spawnSync(process.execPath,[path.join(front,'node_modules/vite/bin/vite.js'),'build','--mode','preview','--configLoader','runner','--outDir',output],{cwd:front,stdio:'inherit'});
if(build.status!==0)process.exit(build.status||1);
