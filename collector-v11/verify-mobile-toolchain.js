'use strict';
const fs=require('node:fs');
const path=require('node:path');

const EXPECTED=Object.freeze({
 '@capacitor/core':'8.6.2',
 '@capacitor/cli':'8.6.2',
 '@capacitor/local-notifications':'8.3.1',
 '@capacitor-community/sqlite':'8.1.1',
 '@capacitor/filesystem':'8.1.5',
 '@capgo/capacitor-audio-recorder':'8.4.1',
 '@supabase/supabase-js':'2.119.2',
 '@aparajita/capacitor-secure-storage':'8.0.1',
 '@revenuecat/purchases-capacitor':'14.1.2',
 'esbuild':'0.28.2',
 '@capacitor/android':'8.6.2',
 '@capacitor/ios':'8.6.2'
});

function readJson(file,label,errors){
 try{return JSON.parse(fs.readFileSync(file,'utf8'))}
 catch(error){errors.push(label+': missing or unreadable ('+error.message+')');return null}
}

function verifyMobileToolchain({root=__dirname,expected=EXPECTED,verifyProjectLock=true}={}){
 const errors=[],actual={};
 for(const [name,version] of Object.entries(expected)){
  const manifestPath=path.join(root,'node_modules',...name.split('/'),'package.json');
  const manifest=readJson(manifestPath,name+' installed package',errors);
  if(!manifest)continue;
  actual[name]=manifest.version;
  if(manifest.name!==name)errors.push(name+': manifest name mismatch ('+manifest.name+')');
  if(manifest.version!==version)errors.push(name+': expected '+version+', found '+manifest.version);
 }

 if(verifyProjectLock){
  const project=readJson(path.join(root,'package.json'),'package.json',errors);
  const lock=readJson(path.join(root,'package-lock.json'),'package-lock.json',errors);
  const rootLock=lock?.packages?.[''];
  for(const [name,version] of Object.entries(expected)){
   if(project?.devDependencies?.[name]!==version){
    errors.push(name+': package.json must pin '+version+' in devDependencies');
   }
   if(rootLock?.devDependencies?.[name]!==version){
    errors.push(name+': package-lock root entry must pin '+version);
   }
   const entry=lock?.packages?.['node_modules/'+name];
   if(!entry){
    errors.push(name+': missing from package-lock.json');
    continue;
   }
   if(entry.version!==version)errors.push(name+': lockfile expected '+version+', found '+entry.version);
   if(typeof entry.resolved!=='string'||!entry.resolved.startsWith('https://'))errors.push(name+': lockfile resolved URL is missing or not HTTPS');
   if(typeof entry.integrity!=='string'||!entry.integrity.startsWith('sha512-'))errors.push(name+': lockfile SHA-512 integrity is missing');
  }
 }
 return {ok:errors.length===0,actual,errors};
}

if(require.main===module){
 const result=verifyMobileToolchain();
 if(!result.ok){process.stderr.write('Mobile native toolchain verification failed:\\n'+result.errors.join('\\n')+'\\n');process.exitCode=1}
 else process.stdout.write('Mobile native toolchain versions and lockfile verified ('+Object.keys(result.actual).length+' packages).\\n');
}
module.exports={EXPECTED,verifyMobileToolchain};
