// Create reviewable release metadata only after all versioned artifacts and notes exist.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {createReadStream}=require('node:fs');
const root=path.resolve(__dirname,'..');
async function prepare(){
 const {version}=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
 if(!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version))throw Error('Invalid release version.');
 const log=await fs.readFile(path.join(root,'CHANGELOG.md'),'utf8');
 const heading='## ['+version+']';const index=log.indexOf(heading);
 if(index<0)throw Error('Add a CHANGELOG.md entry for '+version+' before releasing.');
 const rest=log.slice(index+heading.length);const end=rest.indexOf('\n## [');
 const section=(end<0?rest:rest.slice(0,end)).replace(/^[^\n]*\n/,'').trim();
 for(const title of ['Novità','Correzioni','Verifiche','Limiti'])if(!section.includes('### '+title))throw Error('Missing release notes section: '+title);
 const names=['DevPulse-Setup-'+version+'-x64.exe','DevPulse-Offline-'+version+'-x64.exe','DevPulse-Portable-'+version+'-x64.zip'];
 const folder=path.join(root,'release'),sums=await fs.readFile(path.join(folder,'SHA256SUMS.txt'),'utf8');
 const entries=sums.trim().split(/\r?\n/).map(line=>/^([a-f0-9]{64}) {2}(.+)$/.exec(line));
 if(entries.length!==3||entries.some(x=>!x)||new Set(entries.map(x=>x[2])).size!==3)throw Error('Expected three unique SHA-256 entries.');
 for(const name of names){const entry=entries.find(x=>x[2]===name);if(!entry)throw Error('Missing checksum: '+name);const digest=crypto.createHash('sha256');for await(const chunk of createReadStream(path.join(folder,name)))digest.update(chunk);if(digest.digest('hex')!==entry[1])throw Error('Artifact changed after checksums were written: '+name)}
 const base='https://github.com/cayn-dev/DevPulse/releases/download/v'+version+'/';
 const body=section+'\n\n### Download Windows x64\n\n'+names.map(name=>'- ['+name+']('+base+name+')').join('\n')+'\n- [SHA256SUMS.txt]('+base+'SHA256SUMS.txt)\n';
 await fs.writeFile(path.join(folder,'RELEASE_NOTES.md'),body);
 await fs.writeFile(path.join(folder,'github-release.json'),JSON.stringify({tag_name:'v'+version,name:'DevPulse '+version,body,draft:true,prerelease:version.includes('-')},null,2)+'\n');
 console.log('Release '+version+' prepared; three artifacts match SHA-256; notes are ready for review.');
}
prepare().catch(error=>{console.error(error.message);process.exitCode=1});
