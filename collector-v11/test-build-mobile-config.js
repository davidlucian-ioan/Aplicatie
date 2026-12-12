'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {buildMobile}=require('./build-mobile');

test('mobile bundle păstrează explicit encryption gate dezactivat până la acceptanța pe dispozitive',async()=>{
 const outDir=await fs.mkdtemp(path.join(__dirname,'.tmp-mobile-config-'));
 try{
  await buildMobile(outDir);
  await fs.access(path.join(outDir,'i18n.js'));
  const generated=await fs.readFile(path.join(outDir,'collector-config.js'),'utf8');
  const context={};
  vm.runInNewContext(generated,context);
  assert.equal(context.CollectorConfig.sqliteEncryptionEnabled,false);
  const native=JSON.parse(await fs.readFile(path.join(__dirname,'capacitor.config.json'),'utf8'));
  assert.equal(native.plugins.CapacitorSQLite.androidIsEncryption,false);
  assert.equal(native.plugins.CapacitorSQLite.iosIsEncryption,false);
 }finally{
  await fs.rm(outDir,{recursive:true,force:true});
 }
});
