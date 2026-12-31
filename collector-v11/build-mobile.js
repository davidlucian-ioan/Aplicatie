'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');

const ROOT=__dirname;
// Public client configuration for the connected Collector Supabase project.
// Publishable keys are intended for client use; privileged keys must never be added here.
const DEFAULT_API_BASE_URL='';
const DEFAULT_SUPABASE_URL='https://jmipgihhyqtzxtwgwxqe.supabase.co';
const DEFAULT_REVENUECAT_GOOGLE_API_KEY='goog_lwRBVehGdABxIURuISmOrHglRwi';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY='sb_publishable_n0IjWXbLqzby91Ir194AKg_VK1mnRG1';
const WEB_FILES=[
 'index.html',
 'style.css',
 'engine.js',
 'audio-store.js',
 'sqlite-encryption-bootstrap.js',
 'sqlite-protected-backup.js',
 'sqlite-protected-migration.js',
 'storage-adapter.js',
 'collector-config.js',
 'marketplace-client.js',
 'marketplace-listing-data.js',
 'collection-domains.js',
 'reminders.js',
 'native-audio-recorder.js',
 'auth-client.js',
 'collector-auth-bundle.js',
 'subscriptions.js',
 'i18n.js',
 'translated-catalogs.js',
 'proposal-speech.js',
 'app.js',
 'device-acceptance.js',
 'ai/core-port-browser.js',
 'ai/provider-openai-browser.js',
 'ai/structured-memory-browser.js',
 'ai/structured-recall-browser.js',
 'ai/audio-capture-recovery.js',
 'ai/audio-transcript-checkpoints.js',
 'audio-processing-lifecycle.js',
 'ai/reminder-intent.js',
 'ai/reminder-task.js',
 'ai/task-command.js',
 'photo-memory.js',
 'ai/photo-chronology.js',
 'image-optimizer.js'
];

async function buildMobile(outDir=path.join(ROOT,'www')){
 const target=path.resolve(outDir);
 if(target===ROOT||!target.startsWith(ROOT+path.sep))throw new Error('Directorul de ieșire trebuie să fie în interiorul proiectului.');
 await fs.rm(target,{recursive:true,force:true});
 await fs.mkdir(target,{recursive:true});
 for(const relative of WEB_FILES){
  const source=path.join(ROOT,relative),destination=path.join(target,relative);
  await fs.access(source);
  await fs.mkdir(path.dirname(destination),{recursive:true});
  await fs.copyFile(source,destination);
 }
 // Bundle native Capacitor plugin bridges only when their packages are installed.
 const indexPath=path.join(target,'index.html');
 let html=await fs.readFile(indexPath,'utf8');
 // Capacitor's plugin.js IIFEs reference the global exported by core/dist/capacitor.js.
 // Load the core runtime before every plugin bridge; the native bridge alone does not define capacitorExports.
 const coreRuntime=path.join(ROOT,'node_modules','@capacitor','core','dist','capacitor.js');
 await fs.access(coreRuntime);
 const vendorDir=path.join(target,'vendor');
 await fs.mkdir(vendorDir,{recursive:true});
 await fs.copyFile(coreRuntime,path.join(vendorDir,'capacitor-core.js'));
 if(!html.includes('<head>'))throw new Error('Nu găsesc <head> pentru runtime-ul Capacitor.');
 html=html.replace('<head>','<head><script src="vendor/capacitor-core.js"></script>');
 const bridges=[
  {source:path.join(ROOT,'node_modules','@capacitor-community','sqlite','dist','plugin.js'),file:'capacitor-sqlite.js',marker:'<script src="storage-adapter.js?v=0.3"></script>'},
  {source:path.join(ROOT,'node_modules','@capacitor','filesystem','dist','plugin.js'),file:'capacitor-filesystem.js',marker:'<script src="audio-store.js?v=0.1"></script>'},
  {source:path.join(ROOT,'node_modules','@capacitor','local-notifications','dist','plugin.js'),file:'local-notifications.js',marker:'<script src="reminders.js?v=0.2"></script>'},
  {source:path.join(ROOT,'node_modules','@capgo','capacitor-audio-recorder','dist','plugin.js'),file:'capacitor-audio-recorder.js',marker:'<script src="native-audio-recorder.js?v=0.1"></script>'}
 ];
 for(const bridge of bridges){
  let installed=true;
  try{await fs.access(bridge.source)}catch(error){if(error.code==='ENOENT')installed=false;else throw error}
  if(!installed)continue;
  const vendorDir=path.join(target,'vendor');
  await fs.mkdir(vendorDir,{recursive:true});
  await fs.copyFile(bridge.source,path.join(vendorDir,bridge.file));
  if(!html.includes(bridge.marker))throw new Error('Nu găsesc punctul de încărcare pentru pluginul '+bridge.file+'.');
  if(bridge.file==='capacitor-filesystem.js'){
   // Filesystem 8.1.x emits a UMD bridge with an external "synapse" global.
   // Bundle the exact pinned dependency under that global name before loading the plugin.
   const synapseEntry=path.join(ROOT,'node_modules','@capacitor','synapse','dist','synapse.mjs');
   await fs.access(synapseEntry);
   const esbuild=require('esbuild');
   await esbuild.build({
    entryPoints:[synapseEntry],
    bundle:true,
    platform:'browser',
    format:'iife',
    globalName:'synapse',
    target:['es2020'],
    outfile:path.join(vendorDir,'capacitor-synapse.js')
   });
   html=html.replace(bridge.marker,'<script src="vendor/capacitor-synapse.js"></script><script src="vendor/'+bridge.file+'"></script>'+bridge.marker);
  }else{
   html=html.replace(bridge.marker,'<script src="vendor/'+bridge.file+'"></script>'+bridge.marker);
  }
 }
 const apiBaseUrl=String(process.env.COLLECTOR_API_BASE_URL||DEFAULT_API_BASE_URL).trim().replace(/\/+$/,'');
 const supabaseUrl=String(process.env.COLLECTOR_SUPABASE_URL||DEFAULT_SUPABASE_URL).trim().replace(/\/+$/,'');
 const supabaseAnonKey=String(process.env.COLLECTOR_SUPABASE_ANON_KEY||DEFAULT_SUPABASE_PUBLISHABLE_KEY).trim();
 const revenueCatAppleApiKey=String(process.env.COLLECTOR_REVENUECAT_APPLE_API_KEY||'').trim();
 const revenueCatGoogleApiKey=String(process.env.COLLECTOR_REVENUECAT_GOOGLE_API_KEY||DEFAULT_REVENUECAT_GOOGLE_API_KEY).trim();
 const deviceAcceptanceEnabled=String(process.env.COLLECTOR_DEVICE_ACCEPTANCE||'').toLowerCase()==='true';
 const deviceAcceptanceAutoRunEnabled=String(process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN||'').toLowerCase()==='true';
 if(apiBaseUrl&&!/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/.*)?$/i.test(apiBaseUrl))throw new Error('COLLECTOR_API_BASE_URL trebuie să fie un URL HTTPS valid.');
 if(supabaseUrl&&!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(supabaseUrl))throw new Error('COLLECTOR_SUPABASE_URL trebuie să fie un URL HTTPS valid.');
 await fs.writeFile(path.join(target,'collector-config.js'),"(function(root){'use strict';root.CollectorConfig=Object.freeze({apiBaseUrl:"+JSON.stringify(apiBaseUrl)+",supabaseUrl:"+JSON.stringify(supabaseUrl)+",supabaseAnonKey:"+JSON.stringify(supabaseAnonKey)+",revenueCatAppleApiKey:"+JSON.stringify(revenueCatAppleApiKey)+",revenueCatGoogleApiKey:"+JSON.stringify(revenueCatGoogleApiKey)+",deviceAcceptanceEnabled:"+JSON.stringify(deviceAcceptanceEnabled)+",deviceAcceptanceAutoRunEnabled:"+JSON.stringify(deviceAcceptanceAutoRunEnabled)+",sqliteEncryptionEnabled:false});})(typeof window!=='undefined'?window:globalThis);\n");
 let esbuild=null;
 try{esbuild=require('esbuild');require.resolve('@supabase/supabase-js');require.resolve('@aparajita/capacitor-secure-storage')}catch{}
 if(esbuild){
  await esbuild.build({entryPoints:[path.join(ROOT,'auth-client-entry.js')],bundle:true,platform:'browser',format:'iife',target:['es2020'],minify:true,outfile:path.join(target,'collector-auth-bundle.js')});
  try{
   require.resolve('@revenuecat/purchases-capacitor');
   await esbuild.build({entryPoints:[path.join(ROOT,'purchases-client-entry.js')],bundle:true,platform:'browser',format:'iife',target:['es2020'],minify:true,outfile:path.join(target,'collector-purchases-bundle.js')});
   const purchaseMarker='<script src="subscriptions.js?v=0.1"></script>';
   if(!html.includes(purchaseMarker))throw new Error('Nu găsesc punctul de încărcare pentru RevenueCat.');
   html=html.replace(purchaseMarker,'<script src="collector-purchases-bundle.js"></script>'+purchaseMarker);
  }catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error}
 }

 await fs.writeFile(indexPath,html);
 return {outDir:target,files:WEB_FILES.slice()};
}

if(require.main===module){
 buildMobile().then(result=>{
  process.stdout.write('Collector mobile bundle: '+result.files.length+' fișiere în '+result.outDir+'\n');
 }).catch(error=>{
  process.stderr.write('Mobile bundle failed: '+error.message+'\n');
  process.exitCode=1;
 });
}
module.exports={buildMobile,WEB_FILES};
