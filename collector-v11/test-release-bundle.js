'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {scan}=require('./verify-release-bundle');

async function withBundle(run){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'collector-release-audit-'));
 try{return await run(root)}finally{await fs.rm(root,{recursive:true,force:true})}
}

test('release audit accepts a clean allowlisted bundle',async()=>{
 await withBundle(async root=>{
  await fs.mkdir(path.join(root,'assets'),{recursive:true});
  await fs.writeFile(path.join(root,'index.html'),'<main>Collector</main>');
  await fs.writeFile(path.join(root,'assets','app.js'),'window.Collector={ready:true};');
  assert.deepEqual(scan(root),{files:2,violations:[]});
 });
});

test('release audit rejects server-only files even when their contents look harmless',async()=>{
 await withBundle(async root=>{
  await fs.writeFile(path.join(root,'server.js'),'console.log("not a secret")');
  assert.deepEqual(scan(root).violations,['Forbidden file: server.js']);
 });
});

test('release audit rejects hidden files and directories',async()=>{
 await withBundle(async root=>{
  await fs.mkdir(path.join(root,'.private'),{recursive:true});
  await fs.writeFile(path.join(root,'.private','config.txt'),'placeholder');
  assert.deepEqual(scan(root).violations,['Forbidden file: .private/config.txt']);
 });
});

test('release audit detects server secret assignments and provider-key-shaped values',async()=>{
 await withBundle(async root=>{
  await fs.writeFile(path.join(root,'config.js'),'const OPENAI_API_KEY = "placeholder";');
  await fs.writeFile(path.join(root,'vendor.js'),'const leaked = "sk-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456";');
  const violations=scan(root).violations;
  assert.ok(violations.includes('Server-secret marker: config.js'));
  assert.ok(violations.includes('Secret-looking value: vendor.js'));
 });
});

test('release audit scans nested files rather than only the bundle root',async()=>{
 await withBundle(async root=>{
  await fs.mkdir(path.join(root,'nested','deep'),{recursive:true});
  await fs.writeFile(path.join(root,'nested','deep','openai-provider-server.js'),'');
  assert.deepEqual(scan(root).violations,['Forbidden file: nested/deep/openai-provider-server.js']);
 });
});
