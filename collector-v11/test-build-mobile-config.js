'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {buildMobile}=require('./build-mobile');

test('mobile bundle include clientul public Supabase conectat și păstrează encryption gate dezactivat',async()=>{
 const browserConfig=await fs.readFile(path.join(__dirname,'collector-config.js'),'utf8');
 const browserContext={};
 vm.runInNewContext(browserConfig,browserContext);
 assert.equal(browserContext.CollectorConfig.apiBaseUrl,'','web/local config must not call authenticated cloud endpoints without a session');

 const outDir=await fs.mkdtemp(path.join(__dirname,'.tmp-mobile-config-'));
 const envKeys=['COLLECTOR_API_BASE_URL','COLLECTOR_SUPABASE_URL','COLLECTOR_SUPABASE_ANON_KEY','COLLECTOR_REVENUECAT_GOOGLE_API_KEY'];
 const previousEnv=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
 for(const key of envKeys)process.env[key]='';
 try{
  await buildMobile(outDir);
  await fs.access(path.join(outDir,'i18n.js'));
  const generated=await fs.readFile(path.join(outDir,'collector-config.js'),'utf8');
  const context={};
  vm.runInNewContext(generated,context);
  assert.equal(context.CollectorConfig.supabaseUrl,'https://jmipgihhyqtzxtwgwxqe.supabase.co');
  assert.equal(context.CollectorConfig.supabaseAnonKey,'sb_publishable_n0IjWXbLqzby91Ir194AKg_VK1mnRG1');
  assert.equal(context.CollectorConfig.apiBaseUrl,'','mobile API host must stay disabled until a verified deployment is configured');
  assert.equal(context.CollectorConfig.revenueCatGoogleApiKey,'goog_lwRBVehGdABxIURuISmOrHglRwi');
  assert.equal(context.CollectorConfig.sqliteEncryptionEnabled,false);
  const native=JSON.parse(await fs.readFile(path.join(__dirname,'capacitor.config.json'),'utf8'));
  assert.equal(native.plugins.CapacitorSQLite.androidIsEncryption,false);
  assert.equal(native.plugins.CapacitorSQLite.iosIsEncryption,false);
 }finally{
  for(const key of envKeys){if(previousEnv[key]===undefined)delete process.env[key];else process.env[key]=previousEnv[key]}
  await fs.rm(outDir,{recursive:true,force:true});
 }
});

test('mobile bundle honors explicit Cloud API and RevenueCat overrides',async()=>{
 const outDir=await fs.mkdtemp(path.join(__dirname,'.tmp-mobile-config-override-'));
 const envKeys=['COLLECTOR_API_BASE_URL','COLLECTOR_REVENUECAT_GOOGLE_API_KEY'];
 const previousEnv=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
 process.env.COLLECTOR_API_BASE_URL='https://api.collector.example/';
 process.env.COLLECTOR_REVENUECAT_GOOGLE_API_KEY='goog_test_override';
 try{
  await buildMobile(outDir);
  const generated=await fs.readFile(path.join(outDir,'collector-config.js'),'utf8');
  const context={};
  vm.runInNewContext(generated,context);
  assert.equal(context.CollectorConfig.apiBaseUrl,'https://api.collector.example');
  assert.equal(context.CollectorConfig.revenueCatGoogleApiKey,'goog_test_override');
 }finally{
  for(const key of envKeys){if(previousEnv[key]===undefined)delete process.env[key];else process.env[key]=previousEnv[key]}
  await fs.rm(outDir,{recursive:true,force:true});
 }
});
