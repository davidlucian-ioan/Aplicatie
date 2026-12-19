'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {verifyMobileToolchain}=require('./verify-mobile-toolchain');

async function withPackages(run){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'collector-toolchain-'));
 try{return await run(root)}finally{await fs.rm(root,{recursive:true,force:true})}
}
async function installManifest(root,name,version){
 const file=path.join(root,'node_modules',...name.split('/'),'package.json');
 await fs.mkdir(path.dirname(file),{recursive:true});
 await fs.writeFile(file,JSON.stringify({name,version}));
}
async function writeProjectLock(root,expected,{omitResolved=false,omitIntegrity=false,lockVersions={}}={}){
 await fs.writeFile(path.join(root,'package.json'),JSON.stringify({devDependencies:expected}));
 const packages={'':{devDependencies:expected}};
 for(const [name,version] of Object.entries(expected)){
  const entry={version:lockVersions[name]||version};
  if(!omitResolved)entry.resolved='https://registry.npmjs.org/'+encodeURIComponent(name)+'/-/'+name.split('/').pop()+'-'+entry.version+'.tgz';
  if(!omitIntegrity)entry.integrity='sha512-test-integrity';
  packages['node_modules/'+name]=entry;
 }
 await fs.writeFile(path.join(root,'package-lock.json'),JSON.stringify({lockfileVersion:3,packages}));
}

test('toolchain verifier accepts exact installed versions backed by an integrity-pinned project lockfile',async()=>{
 await withPackages(async root=>{
  const expected={'@capacitor/core':'8.6.2','@capacitor-community/sqlite':'8.1.1','esbuild':'0.28.2'};
  for(const [name,version] of Object.entries(expected))await installManifest(root,name,version);
  await writeProjectLock(root,expected);
  assert.deepEqual(verifyMobileToolchain({root,expected}),{ok:true,actual:expected,errors:[]});
 });
});

test('toolchain verifier reports missing installed packages without throwing',async()=>{
 await withPackages(async root=>{
  const expected={'@capacitor/core':'8.6.2'};
  await writeProjectLock(root,expected);
  const result=verifyMobileToolchain({root,expected});
  assert.equal(result.ok,false);
  assert.match(result.errors[0],/@capacitor\/core installed package: missing or unreadable/);
 });
});

test('toolchain verifier rejects wrong installed package identity and version drift',async()=>{
 await withPackages(async root=>{
  const expected={'@capacitor/core':'8.6.2'};
  await installManifest(root,'@capacitor/core','8.6.3');
  await writeProjectLock(root,expected);
  const result=verifyMobileToolchain({root,expected});
  assert.equal(result.ok,false);
  assert.ok(result.errors.includes('@capacitor/core: expected 8.6.2, found 8.6.3'));
 });
});

test('toolchain verifier rejects a missing package-lock dependency entry',async()=>{
 await withPackages(async root=>{
  const expected={'@capacitor/core':'8.6.2'};
  await installManifest(root,'@capacitor/core','8.6.2');
  await fs.writeFile(path.join(root,'package.json'),JSON.stringify({devDependencies:expected}));
  await fs.writeFile(path.join(root,'package-lock.json'),JSON.stringify({lockfileVersion:3,packages:{'':{devDependencies:expected}}}));
  const result=verifyMobileToolchain({root,expected});
  assert.equal(result.ok,false);
  assert.ok(result.errors.includes('@capacitor/core: missing from package-lock.json'));
 });
});

test('toolchain verifier rejects lockfile version drift and missing integrity metadata',async()=>{
 await withPackages(async root=>{
  const expected={'@capacitor/core':'8.6.2'};
  await installManifest(root,'@capacitor/core','8.6.2');
  await writeProjectLock(root,expected,{omitIntegrity:true,lockVersions:{'@capacitor/core':'8.6.3'}});
  const result=verifyMobileToolchain({root,expected});
  assert.equal(result.ok,false);
  assert.ok(result.errors.includes('@capacitor/core: lockfile expected 8.6.2, found 8.6.3'));
  assert.ok(result.errors.includes('@capacitor/core: lockfile SHA-512 integrity is missing'));
 });
});

test('toolchain verifier rejects unpinned project dependencies and non-HTTPS resolved URLs',async()=>{
 await withPackages(async root=>{
  const expected={'@capacitor/core':'8.6.2'};
  await installManifest(root,'@capacitor/core','8.6.2');
  await fs.writeFile(path.join(root,'package.json'),JSON.stringify({devDependencies:{'@capacitor/core':'^8.6.2'}}));
  await fs.writeFile(path.join(root,'package-lock.json'),JSON.stringify({lockfileVersion:3,packages:{
   '':{devDependencies:{'@capacitor/core':'8.6.2'}},
   'node_modules/@capacitor/core':{version:'8.6.2',resolved:'http://registry.npmjs.org/core.tgz',integrity:'sha512-test'}
  }}));
  const result=verifyMobileToolchain({root,expected});
  assert.equal(result.ok,false);
  assert.ok(result.errors.includes('@capacitor/core: package.json must pin 8.6.2 in devDependencies'));
  assert.ok(result.errors.includes('@capacitor/core: lockfile resolved URL is missing or not HTTPS'));
 });
});
