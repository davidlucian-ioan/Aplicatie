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

test('toolchain verifier accepts every exact native dependency version',async()=>{
 await withPackages(async root=>{
  const expected={'@capacitor/core':'8.6.2','@capacitor-community/sqlite':'8.1.1','esbuild':'0.28.2'};
  for(const [name,version] of Object.entries(expected))await installManifest(root,name,version);
  assert.deepEqual(verifyMobileToolchain({root,expected}),{ok:true,actual:expected,errors:[]});
 });
});

test('toolchain verifier reports missing packages without throwing',async()=>{
 await withPackages(async root=>{
  const result=verifyMobileToolchain({root,expected:{'@capacitor/core':'8.6.2'}});
  assert.equal(result.ok,false);
  assert.match(result.errors[0],/@capacitor\/core: package manifest missing/);
 });
});

test('toolchain verifier rejects wrong package identity and version drift',async()=>{
 await withPackages(async root=>{
  await installManifest(root,'@capacitor/core','8.6.3');
  const result=verifyMobileToolchain({root,expected:{'@capacitor/core':'8.6.2'}});
  assert.equal(result.ok,false);
  assert.deepEqual(result.errors,[
   '@capacitor/core: expected 8.6.2, found 8.6.3'
  ]);
 });
});
