'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {buildMobile,WEB_FILES}=require('./build-mobile');

test('app.js parses without syntax errors',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 assert.doesNotThrow(()=>new vm.Script(app,{filename:'app.js'}),'app.js must parse before browser tests or mobile bundling');
 const acceptance=await fs.readFile(path.join(__dirname,'device-acceptance.js'),'utf8');
 assert.doesNotThrow(()=>new vm.Script(acceptance,{filename:'device-acceptance.js'}),'device acceptance runner must parse before mobile bundling');
});

test('mobile bundle include doar activele runtime necesare',async()=>{
 const root=await fs.mkdtemp(path.join(__dirname,'.tmp-mobile-'));
 try{
  const out=path.join(root,'www');
  const previousApiBase=process.env.COLLECTOR_API_BASE_URL,previousSupabaseUrl=process.env.COLLECTOR_SUPABASE_URL,previousAnonKey=process.env.COLLECTOR_SUPABASE_ANON_KEY,previousAcceptance=process.env.COLLECTOR_DEVICE_ACCEPTANCE,previousAcceptanceAutoRun=process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN;
  process.env.COLLECTOR_API_BASE_URL='https://api.example.test';process.env.COLLECTOR_SUPABASE_URL='https://project.supabase.co';process.env.COLLECTOR_SUPABASE_ANON_KEY='anon-public-test';process.env.COLLECTOR_DEVICE_ACCEPTANCE='false';process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN='false';
  let result;
  try{result=await buildMobile(out)}finally{if(previousApiBase===undefined)delete process.env.COLLECTOR_API_BASE_URL;else process.env.COLLECTOR_API_BASE_URL=previousApiBase;if(previousSupabaseUrl===undefined)delete process.env.COLLECTOR_SUPABASE_URL;else process.env.COLLECTOR_SUPABASE_URL=previousSupabaseUrl;if(previousAnonKey===undefined)delete process.env.COLLECTOR_SUPABASE_ANON_KEY;else process.env.COLLECTOR_SUPABASE_ANON_KEY=previousAnonKey;if(previousAcceptance===undefined)delete process.env.COLLECTOR_DEVICE_ACCEPTANCE;else process.env.COLLECTOR_DEVICE_ACCEPTANCE=previousAcceptance;if(previousAcceptanceAutoRun===undefined)delete process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN;else process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN=previousAcceptanceAutoRun}
  assert.deepEqual(result.files,WEB_FILES);
  for(const relative of WEB_FILES)await fs.access(path.join(out,relative));
  assert.ok(WEB_FILES.includes('image-optimizer.js'),'local image optimizer must ship in mobile bundle');
  assert.ok(WEB_FILES.includes('photo-memory.js'),'photo memory storage must ship in mobile bundle');
  assert.ok(WEB_FILES.includes('ai/photo-chronology.js'),'photo chronology helper must ship in mobile bundle');
  assert.ok(WEB_FILES.includes('proposal-speech.js'),'proposal speech controller must ship in mobile bundle');
  assert.ok(WEB_FILES.includes('collection-domains.js'),'collection domain catalog must ship in mobile bundle');
  assert.ok(WEB_FILES.includes('device-acceptance.js'),'native device acceptance runner must ship in mobile bundle');
  await assert.rejects(fs.access(path.join(out,'server.js')));
  await assert.rejects(fs.access(path.join(out,'.env')));
  await assert.rejects(fs.access(path.join(out,'test-engine.js')));
  const html=await fs.readFile(path.join(out,'index.html'),'utf8');
  assert.ok(html.includes('device-acceptance.js?v=0.1'),'native device acceptance runner must be loaded after the app bootstrap');
  const capacitorCore=await fs.readFile(path.join(out,'vendor','capacitor-core.js'),'utf8');
  assert.match(capacitorCore,/capacitorExports/,'Capacitor core IIFE must define the global expected by plugin.js bridges');
  assert.ok(html.indexOf('vendor/capacitor-core.js')>=0,'Capacitor core runtime must ship in the mobile bundle');
  assert.match(await fs.readFile(path.join(out,'collector-config.js'),'utf8'),/deviceAcceptanceAutoRunEnabled:false/,'device acceptance must not autorun in the installable tester APK');
  const acceptanceRunner=await fs.readFile(path.join(out,'device-acceptance.js'),'utf8');
  assert.ok(acceptanceRunner.includes("config.deviceAcceptanceAutoRunEnabled===true"),'native acceptance autorun must be gated by the dedicated CI build flag');
  assert.ok(acceptanceRunner.includes('COLLECTOR_DEVICE_ACCEPTANCE_RESULT '),'native acceptance runner must emit a machine-readable CI result');
  for(const bridge of ['vendor/capacitor-sqlite.js','vendor/capacitor-filesystem.js','vendor/local-notifications.js','vendor/capacitor-audio-recorder.js']){
   const bridgeIndex=html.indexOf(bridge);
   if(bridgeIndex>=0)assert.ok(html.indexOf('vendor/capacitor-core.js')<bridgeIndex,'Capacitor core runtime must load before '+bridge);
  }
  assert.match(html,/photo-memory\.js[^"]*"><\/script><script src="image-optimizer\.js/,'photo storage and optimizer must load before app.js');
  // Regression gate: the distributable mobile bundle must not contain server-side credentials.
  const bundleFiles=[];
  async function collectFiles(directory){
   for(const entry of await fs.readdir(directory,{withFileTypes:true})){
    const full=path.join(directory,entry.name);
    if(entry.isDirectory())await collectFiles(full);
    else bundleFiles.push(full);
   }
  }
  await collectFiles(out);
  const bundleText=(await Promise.all(bundleFiles.map(file=>fs.readFile(file,'utf8').catch(()=>'')))).join('\n');
  assert.doesNotMatch(bundleText,/OPENAI_API_KEY|SUPABASE_SERVICE_ROLE_KEY|REVENUECAT_WEBHOOK_AUTHORIZATION/);
  assert.doesNotMatch(bundleText,/sk-[A-Za-z0-9]{24,}/,'OpenAI secret-looking keys must never ship in the mobile bundle');
  assert.doesNotMatch(bundleText,/service-role-test|server-only-secret/,'server credential fixtures must never ship');
  assert.ok(html.includes('sqlite-protected-backup.js'));
  assert.ok(html.includes('sqlite-protected-migration.js'));
  assert.ok(WEB_FILES.includes('sqlite-protected-backup.js'));
  assert.ok(WEB_FILES.includes('sqlite-protected-migration.js'));
  assert.ok(html.includes('sqlite-encryption-bootstrap.js'));
  assert.ok(WEB_FILES.includes('sqlite-encryption-bootstrap.js'));
  assert.ok(WEB_FILES.includes('marketplace-listing-data.js'),'marketplace shipping and sale characteristics must ship in mobile bundle');
  assert.ok(html.includes('storage-adapter.js?v=0.3'));
  assert.ok(html.includes('reminders.js'));
  assert.ok(html.includes('native-audio-recorder.js'));
  assert.ok(html.includes('proposal-speech.js?v=0.1'),'spoken proposal readback must load before app.js');
  assert.ok(html.includes('Cheia OpenAI nu este stocată pe telefon.'));
  assert.ok(!html.includes('OPENAI_API_KEY'));
  const mobileConfig=await fs.readFile(path.join(out,'collector-config.js'),'utf8');
  assert.ok(mobileConfig.includes('apiBaseUrl'));
  assert.ok(mobileConfig.includes('https://api.example.test'));
  assert.ok(mobileConfig.includes('https://project.supabase.co'));
  assert.ok(mobileConfig.includes('anon-public-test'));
  const authBundle=await fs.readFile(path.join(out,'collector-auth-bundle.js'),'utf8');
  assert.ok(authBundle.includes('CollectorAuthBundle')||authBundle.length>1000);
  const authEntry=await fs.readFile(path.join(__dirname,'auth-client-entry.js'),'utf8');
  assert.ok(authEntry.includes('createSecureStorageAdapter'),'native auth entry must expose secure storage to the protected SQLite backup');
  assert.ok(html.includes('ai/core-port-browser.js'));
  for(const runtime of ['ai/structured-memory-browser.js','ai/structured-recall-browser.js','ai/audio-capture-recovery.js','ai/audio-transcript-checkpoints.js','audio-processing-lifecycle.js','ai/reminder-task.js','ai/task-command.js']){
   assert.ok(WEB_FILES.includes(runtime),runtime+' must be copied to the mobile bundle');
   await fs.access(path.join(out,runtime));
   assert.ok(html.includes(runtime),runtime+' must be loaded by the mobile entrypoint');
  }
  assert.ok(WEB_FILES.includes('ai/reminder-intent.js'));
  assert.ok(html.includes('ai/reminder-intent.js'));
  const capacitorConfig=JSON.parse(await fs.readFile(path.join(__dirname,'capacitor.config.json'),'utf8'));
  assert.equal(capacitorConfig.appName,'Collector');
  assert.equal(capacitorConfig.plugins.CapacitorSQLite.androidIsEncryption,false);
  assert.equal(capacitorConfig.plugins.CapacitorSQLite.iosIsEncryption,false);
  const notificationSource=path.join(__dirname,'node_modules','@capacitor','local-notifications','dist','plugin.js');
  let notificationsInstalled=true;
  try{await fs.access(notificationSource)}catch{notificationsInstalled=false}
  if(notificationsInstalled){
   await fs.access(path.join(out,'vendor','local-notifications.js'));
   assert.ok(html.indexOf('vendor/local-notifications.js')<html.indexOf('reminders.js'));
  }else{
   await assert.rejects(fs.access(path.join(out,'vendor','local-notifications.js')));
  }
  const filesystemSource=path.join(__dirname,'node_modules','@capacitor','filesystem','dist','plugin.js');
  let filesystemInstalled=true;
  try{await fs.access(filesystemSource)}catch{filesystemInstalled=false}
  if(filesystemInstalled){
   await fs.access(path.join(out,'vendor','capacitor-filesystem.js'));
   const synapseSource=path.join(__dirname,'node_modules','@capacitor','synapse','dist','synapse.mjs');
   await fs.access(synapseSource);
   const synapseBundle=await fs.readFile(path.join(out,'vendor','capacitor-synapse.js'),'utf8');
   assert.match(synapseBundle,/exposeSynapse/,'Filesystem UMD dependency must be bundled under the synapse global');
   assert.ok(html.indexOf('vendor/capacitor-synapse.js')<html.indexOf('vendor/capacitor-filesystem.js'),'Synapse must load before the Filesystem UMD bridge');
   assert.ok(html.indexOf('vendor/capacitor-filesystem.js')<html.indexOf('audio-store.js'))
  }
  else await assert.rejects(fs.access(path.join(out,'vendor','capacitor-filesystem.js')));
  const recorderSource=path.join(__dirname,'node_modules','@capgo','capacitor-audio-recorder','dist','plugin.js');
  let recorderInstalled=true;
  try{await fs.access(recorderSource)}catch{recorderInstalled=false}
  if(recorderInstalled){await fs.access(path.join(out,'vendor','capacitor-audio-recorder.js'));assert.ok(html.indexOf('vendor/capacitor-audio-recorder.js')<html.indexOf('native-audio-recorder.js'))}
  else await assert.rejects(fs.access(path.join(out,'vendor','capacitor-audio-recorder.js')));
  const sqliteSource=path.join(__dirname,'node_modules','@capacitor-community','sqlite','dist','plugin.js');
  let sqliteInstalled=true;
  try{await fs.access(sqliteSource)}catch{sqliteInstalled=false}
  if(sqliteInstalled){
   await fs.access(path.join(out,'vendor','capacitor-sqlite.js'));
   assert.ok(html.indexOf('vendor/capacitor-sqlite.js')<html.indexOf('storage-adapter.js'));
  }else{
   await assert.rejects(fs.access(path.join(out,'vendor','capacitor-sqlite.js')));
  }
 }finally{await fs.rm(root,{recursive:true,force:true})}
});

test('release bundle verifier rejects private files and server secrets',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'collector-release-audit-'));
 try{
  const {scan}=require('./verify-release-bundle');
  await fs.writeFile(path.join(root,'index.html'),'Collector public app');
  assert.deepEqual(scan(root),{files:1,violations:[]});
  await fs.writeFile(path.join(root,'server.js'),'server');
  assert.ok(scan(root).violations.some(v=>v.includes('Forbidden file: server.js')));
  await fs.unlink(path.join(root,'server.js'));
  await fs.writeFile(path.join(root,'config.js'),'OPENAI_API_KEY = "sk-abcdefghijklmnopqrstuvwx123456"');
  assert.ok(scan(root).violations.some(v=>v.includes('Server-secret marker')));
 }finally{await fs.rm(root,{recursive:true,force:true})}
});

test('mobile bundle respinge directoare de ieșire în afara proiectului',async()=>{
 await assert.rejects(buildMobile(os.tmpdir()),/interiorul proiectului/);
});


test('Android and iOS builds use the same lockfile-pinned native toolchain',async()=>{
 const workflow=await fs.readFile(path.join(__dirname,'..','.github','workflows','collector-mobile-build.yml'),'utf8');
 const iosJobStart=workflow.indexOf('  ios:');
 assert.notEqual(iosJobStart,-1,'iOS workflow job must exist');
 const iosSection=workflow.slice(iosJobStart);
 const androidJobStart=workflow.indexOf('  android:');
 assert.notEqual(androidJobStart,-1,'Android workflow job must exist');
 const androidSection=workflow.slice(androidJobStart,iosJobStart);
 const packageJson=JSON.parse(await fs.readFile(path.join(__dirname,'package.json'),'utf8'));
 const {EXPECTED}=require('./verify-mobile-toolchain');
 for(const [name,version] of Object.entries(EXPECTED)){
  assert.equal(packageJson.devDependencies[name],version,'package.json must pin '+name+'@'+version);
 }
 assert.match(iosSection,/run: npm run mobile:verify-toolchain && \.\/node_modules\/\.bin\/cap --version/);
 assert.match(iosSection,/run: \.\/node_modules\/\.bin\/cap add ios/);
 assert.match(iosSection,/run: \.\/node_modules\/\.bin\/cap sync ios/);
 assert.match(iosSection,/run: npm ci --no-audit --no-fund/,'iOS must install from the committed lockfile');
 assert.match(androidSection,/COLLECTOR_DEVICE_ACCEPTANCE:\s*'true'/,'Android debug build must enable the on-device acceptance panel');
 assert.match(iosSection,/COLLECTOR_DEVICE_ACCEPTANCE:\s*'true'/,'iOS debug build must enable the on-device acceptance panel');
 assert.match(androidSection,/run: npm run mobile:verify-toolchain && \.\/node_modules\/\.bin\/cap --version/);
 assert.match(androidSection,/run: \.\/node_modules\/\.bin\/cap add android/);
 assert.match(androidSection,/run: \.\/node_modules\/\.bin\/cap sync android/);
 assert.match(androidSection,/run: npm ci --no-audit --no-fund/,'Android must install from the committed lockfile');
 assert.doesNotMatch(workflow,/npm install .*@capacitor\/(android|ios)@/,'platform install must not prune shared CLI dependencies');
});

test('mobile toolchain verifier matches exact package pins and runs in Android and iOS CI',async()=>{
 const packageJson=JSON.parse(await fs.readFile(path.join(__dirname,'package.json'),'utf8'));
 const {EXPECTED}=require('./verify-mobile-toolchain');
 for(const [name,version] of Object.entries(EXPECTED)){
  assert.equal(packageJson.devDependencies[name],version,'package.json must pin '+name+'@'+version);
 }
 const verifier=await fs.readFile(path.join(__dirname,'verify-mobile-toolchain.js'),'utf8');
 for(const name of Object.keys(EXPECTED))assert.ok(verifier.includes("'"+name+"'"),'verifier must check '+name);
 const workflow=await fs.readFile(path.join(__dirname,'..','.github','workflows','collector-mobile-build.yml'),'utf8');
 assert.equal((workflow.match(/npm run mobile:verify-toolchain/g)||[]).length,2,'Android and iOS CI must verify the toolchain');
});

test('toolchain verifier detects missing and mismatched package versions',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'collector-toolchain-'));
 try{
  const {EXPECTED,verifyMobileToolchain}=require('./verify-mobile-toolchain');
  for(const [name,version] of Object.entries(EXPECTED)){
   const packageDir=path.join(root,'node_modules',...name.split('/'));
   await fs.mkdir(packageDir,{recursive:true});
   await fs.writeFile(path.join(packageDir,'package.json'),JSON.stringify({name,version}));
  }
  assert.deepEqual(verifyMobileToolchain({root,verifyProjectLock:false}),{ok:true,actual:EXPECTED,errors:[]});
  const mismatchPath=path.join(root,'node_modules','@capacitor','core','package.json');
  await fs.writeFile(mismatchPath,JSON.stringify({name:'@capacitor/core',version:'0.0.0'}));
  const mismatch=verifyMobileToolchain({root,verifyProjectLock:false});
  assert.equal(mismatch.ok,false);assert.ok(mismatch.errors.some(error=>error.includes('expected 8.6.2, found 0.0.0')));
  await fs.unlink(mismatchPath);
  const missing=verifyMobileToolchain({root,verifyProjectLock:false});
  assert.equal(missing.ok,false);assert.ok(missing.errors.some(error=>error.includes('@capacitor/core installed package: missing or unreadable')));
 }finally{await fs.rm(root,{recursive:true,force:true})}
});

test('Android CI retries only transient Maven throttling and limits Gradle workers',async()=>{
 const workflow=await fs.readFile(path.join(__dirname,'..','.github','workflows','collector-mobile-build.yml'),'utf8');
 const start=workflow.indexOf('name: Build Android debug APK (retry transient Maven throttling)');
 const end=workflow.indexOf('name: Upload Android debug APK',start);
 assert.notEqual(start,-1,'Android build step must exist');
 assert.notEqual(end,-1,'Android artifact upload step must exist');
 const step=workflow.slice(start,end);
 assert.match(step,/--max-workers=2/);
 assert.match(step,/for attempt in 1 2 3/);
 assert.match(step,/HTTP 429|status code 429|Too Many Requests/);
 assert.ok(step.includes('status code 5[0-9][0-9]'));
 const mirror=await fs.readFile(path.join(__dirname,'gradle-maven-mirror.init.gradle'),'utf8');
 assert.ok(mirror.includes('gradle.beforeSettings'),'Maven Central mirror must hook settings before settings.gradle is evaluated');
 assert.ok(mirror.includes('settings.pluginManagement.repositories.whenObjectAdded'),'Maven Central mirror must cover pluginManagement repositories');
 assert.ok(mirror.includes('project.buildscript.repositories.whenObjectAdded'),'Maven Central mirror must cover Android Gradle buildscript classpath repositories');
 assert.ok(mirror.includes('project.repositories.whenObjectAdded'),'Maven Central mirror must cover normal project dependencies');
 assert.ok(mirror.includes('repository.setUrl(mirrorUri)'),'Maven Central repositories must be rewritten to the mirror before resolution');
 assert.ok(mirror.includes('maven-central.storage-download.googleapis.com/maven2'),'the public Google Maven Central mirror must be configured');
});

test('all HTML entrypoints expose the same searchable Think and Work-first UI',async()=>{
 const entrypoints=['index.html','index-server.html','Deschide-prin-dublu-click.html'];
 const pageHeadings=['Entități','Relații și locații','Populații și solduri','Financiar','Atribute','Evenimente','Istoric','Audit și integritate'];
 const filterTargets=['relationList','locationList','stockList','financeList','attributeList','eventList','auditList'];
 for(const entrypoint of entrypoints){
  const html=await fs.readFile(path.join(__dirname,entrypoint),'utf8');
  for(const heading of pageHeadings)assert.ok(html.includes('<h2>'+heading+'</h2>'),entrypoint+' missing heading '+heading);
  for(const target of filterTargets)assert.ok(html.includes('data-filter-target="'+target+'"'),entrypoint+' missing search filter '+target);
  assert.ok(html.includes('id="entitySearch"'),entrypoint+' missing entity search');
  assert.ok(html.includes('id="entitySearchCount"'),entrypoint+' missing entity search result count');
  assert.match(html,/id="assistant" class="page active work-layout"/);
  const recorder=html.indexOf('class="panel recorder-panel work-recorder"');
  const command=html.indexOf('class="panel work-command"');
  const reminders=html.indexOf('class="panel reminders-panel work-reminders"');
  assert.ok(recorder>=0&&command>recorder&&reminders>command,entrypoint+' must expose Work in recorder → command → reminders order');
  assert.ok(html.includes('id="audioRecoverPending"'),entrypoint+' missing interrupted-audio recovery action');
  assert.ok(html.includes('ai/reminder-intent.js?v=1.0'),entrypoint+' missing AI reminder validator');
  assert.ok(html.includes('reminders.js?v=0.2'),entrypoint+' missing current reminder service');
  assert.ok(html.includes('app.js?v=0.8'),entrypoint+' missing current Work UI');
  assert.ok(html.includes('subscriptions.js?v=0.1'),entrypoint+' missing subscriptions client');
 }
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 assert.ok(app.includes("addEventListener('click',recoverInterruptedAudio)"),'recovery button must invoke the recovery handler');
 const css=await fs.readFile(path.join(__dirname,'style.css'),'utf8');
 assert.ok(css.includes('.page.active.work-layout{display:grid}'),'active Work page must use the capture grid');
});

test('HTML entrypoints are balanced and Work layout CSS is parseable',async()=>{
 for(const file of ['index.html','index-server.html','Deschide-prin-dublu-click.html']){
  const html=await fs.readFile(path.join(__dirname,file),'utf8');
  assert.equal((html.match(/<div\b/g)||[]).length,(html.match(/<\/div>/g)||[]).length,file+' must have balanced div elements');
 }
 const css=await fs.readFile(path.join(__dirname,'style.css'),'utf8');
 assert.ok(css.includes('grid-template-columns:repeat(auto-fit,minmax(180px,1fr))'),'finance grid repeat() must be closed');
 assert.ok(css.includes('.page.active.work-layout{display:grid}'));
 assert.ok(css.includes('.work-recorder{order:1'));
 assert.ok(css.includes('.work-command{order:2'));
 assert.ok(css.includes('.work-reminders{order:3}'));
 assert.ok(!css.includes('\\n/* Work capture'),'CSS must not contain escaped source line breaks');
});

test('all entrypoints expose guarded full local-data erasure without cloud account deletion',async()=>{
 for(const file of ['index.html','index-server.html','Deschide-prin-dublu-click.html']){
  const html=await fs.readFile(path.join(__dirname,file),'utf8');
  assert.ok(html.includes('id="clearLocalData"'),file+' missing local data erasure control');
  assert.ok(html.includes('id="localDataClearStatus"'),file+' missing local data erasure status');
  assert.ok(html.includes('Contul cloud, sesiunea de autentificare și abonamentul din Google Play / App Store rămân active'),file+' must distinguish local erase from cloud and billing');
 }
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 assert.ok(app.includes('if(audioStartPending||audioRecorder||nativeAudioSession)'));
 assert.ok(app.includes('await mutationQueue.catch(()=>undefined)'));
 assert.ok(app.includes('await window.CollectorNativeAudioRecorder?.discardPending?.()'));
 assert.ok(app.includes('await window.CollectorAudioStore.clearAll()'));
 assert.ok(app.includes("if(typeof window.CollectorReminders?.clearAll!=='function')throw new Error('Ștergerea alarmelor locale nu este disponibilă; datele nu pot fi declarate șterse complet.');"));
 assert.ok(app.includes('await window.CollectorReminders.clearAll({discardPendingCoreEvents:true})'));
 assert.ok(app.includes('await storageAdapter.clearCollectorData()'));
});


test('reminder initialization remains retryable after transient service setup failure',async()=>{
 const reminders=await fs.readFile(path.join(__dirname,'reminders.js'),'utf8');
 const initialize=reminders.slice(reminders.indexOf('async function initialize('),reminders.indexOf('root.CollectorReminders='));
 assert.ok(initialize.includes('try{service=createService({storage,plugin,onCoreEvent:coreEventHandler})}'));
 assert.ok(initialize.includes('catch(error){if(status)status.textContent=error.message;return}'),'failed setup must return without marking initialized');
 const nativeSetup=initialize.slice(initialize.indexOf('const storage='));
 const setupTry=nativeSetup.indexOf('try{service=createService({storage,plugin,onCoreEvent:coreEventHandler})}');
 const setupCatch=nativeSetup.indexOf('catch(error){if(status)status.textContent=error.message;return}',setupTry);
 const successfulInit=nativeSetup.indexOf('initialized=true;',setupCatch);
 assert.ok(setupTry>=0&&setupCatch>setupTry&&successfulInit>setupCatch,'native service initialization is marked complete only after successful setup');
 assert.ok(initialize.includes('if(!form)return;'),'missing UI must not permanently consume initialization');
 assert.ok(initialize.includes('service.recoverPendingSchedules()'),'interrupted native schedule intents must be reconciled before Core sync');
});

test('Work draft autosave operations are serialized so a stale write cannot overwrite a clear',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const draft=app.slice(app.indexOf('function initializeWorkDraft()'),app.indexOf('async function clearAllLocalData()'));
 assert.ok(draft.includes('let writeVersion=0,draftWriteQueue=Promise.resolve()'),'draft writes must have a serial queue');
 assert.ok(draft.includes('draftWriteQueue=draftWriteQueue.catch(()=>undefined).then('),'each write/removal must follow the previous storage operation');
 assert.ok(draft.includes('const version=++writeVersion,value=input.value'),'typing must invalidate stale restore/status operations');
 assert.ok(draft.includes('await enqueueDraftWrite(\'\',version)'),'clear must enqueue removal after pending autosaves');
 assert.ok(draft.includes('storageAdapter[(value.trim()?\'writeRaw\':\'removeRaw\')]'),'empty drafts must remove the key through the serialized queue');
});

test('audio playback is detached before deleting the currently playing recording',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 assert.ok(app.includes('audioPlaybackRecordId=null'));
 assert.ok(app.includes('function clearAudioPlayback(){'));
 assert.ok(app.includes('if(audioPlaybackRecordId===recordId)clearAudioPlayback()'));
 assert.ok(app.includes('function setAudioPlayback(recordId,source,ownedObjectUrl=null){'));
 assert.ok(app.includes('audioObjectUrl=ownedObjectUrl'));
 assert.ok(app.includes('setAudioPlayback(record.id,objectUrl,objectUrl)'),'blob playback must retain ownership of its object URL');
 assert.ok(app.includes('audioPlaybackRecordId=recordId'));
 const nativeStop=app.slice(app.indexOf('async function stopAudioRecording()'),app.indexOf('async function playAudioRecording('));
 assert.ok(nativeStop.includes('setAudioPlayback(record.id,window.CollectorNativeAudioRecorder.toPlayableUrl(record.uri))'),'native stop must register playback ownership so deleting the active recording cleans the player');

 assert.ok(app.includes('clearAudioPlayback()'),'local data erasure must stop and release the active player');
});

test('mobile installer uses npm ci and all native packages are integrity-pinned in the project lockfile',async()=>{
 const manifest=JSON.parse(await fs.readFile(path.join(__dirname,'package.json'),'utf8'));
 const lock=JSON.parse(await fs.readFile(path.join(__dirname,'package-lock.json'),'utf8'));
 const {EXPECTED}=require('./verify-mobile-toolchain');
 const install=manifest.scripts['mobile:install-toolchain'];
 assert.equal(install,'npm ci --no-audit --no-fund && npm run mobile:verify-toolchain');
 for(const [name,version] of Object.entries(EXPECTED)){
  assert.equal(manifest.devDependencies[name],version,'package.json must pin '+name);
  assert.equal(lock.packages['']?.devDependencies?.[name],version,'lockfile root must pin '+name);
  const entry=lock.packages['node_modules/'+name];
  assert.ok(entry,'lockfile must include '+name);
  assert.equal(entry.version,version,'lockfile version must match for '+name);
  assert.match(entry.resolved||'',/^https:\/\//,'lockfile resolved URL must use HTTPS for '+name);
  assert.match(entry.integrity||'',/^sha512-/,'lockfile must include SHA-512 integrity for '+name);
 }
 assert.ok(manifest.scripts['mobile:verify-toolchain'].includes('verify-mobile-toolchain.js'),'installer must expose the version verification gate');
});

test('mobile builds do not cancel an in-progress simulator build when newer commits arrive',async()=>{
 const workflow=(await fs.readFile(path.join(__dirname,'../.github/workflows/collector-mobile-build.yml'),'utf8')).replace(/\r\n/g,'\n');
 assert.match(workflow,/concurrency:\s+[\s\S]*?group:[^\n]+\n\s+cancel-in-progress:\s*false/);
});

test('Cloud API PR workflow runs on every PR HEAD so the integration baseline has all three checks',async()=>{
 const workflow=await fs.readFile(path.join(__dirname,'../.github/workflows/collector-cloud-api.yml'),'utf8');
 const prTrigger=workflow.slice(workflow.indexOf('  pull_request:'),workflow.indexOf('permissions:'));
 assert.match(prTrigger,/branches:\s*\[main\]/);
 assert.doesNotMatch(prTrigger,/paths:/,'PR Cloud API test must not be silently skipped by path filters');
});

test('native CI installs and launches both mobile apps on platform emulators',async()=>{
 const workflow=(await fs.readFile(path.join(__dirname,'../.github/workflows/collector-mobile-build.yml'),'utf8')).replace(/\r\n/g,'\n');
 const androidScript=path.join(__dirname,'scripts','smoke-android-emulator.sh');
 const iosScript=path.join(__dirname,'scripts','smoke-ios-simulator.sh');
 const {spawnSync}=require('node:child_process');
 for(const script of [androidScript,iosScript]){
  await fs.access(script);
  if(process.platform!=='win32'){
   const syntax=spawnSync('bash',['-n',script],{encoding:'utf8'});
   assert.equal(syntax.status,0,script+' must pass bash -n: '+syntax.stderr);
  }
 }
 assert.ok(workflow.includes('reactivecircus/android-emulator-runner@a421e43855164a8197daf9d8d40fe71c6996bb0d'),'Android smoke test must use the pinned emulator-runner action');
 assert.match(workflow,/  android:\n\s+name: Android debug APK\n\s+# Ubuntu hosted runners provide KVM for the x86_64 Android emulator\.\n\s+runs-on: ubuntu-24\.04/,'Android emulator smoke test must run on an Ubuntu host with KVM support');
 assert.match(workflow,/name: Enable KVM group permissions\n\s+run: \|\n[\s\S]*?udevadm control --reload-rules[\s\S]*?udevadm trigger --name-match=kvm[\s\S]*?test -r \/dev\/kvm && test -w \/dev\/kvm/,'Linux emulator CI must configure readable/writable KVM access before boot');
 assert.match(workflow,/name: Smoke test Android install and launch on API 36 emulator\n\s+uses: reactivecircus\/android-emulator-runner@[a-f0-9]+[^\n]*\n\s+with:\n\s+api-level: 36\n\s+target: google_apis\n\s+arch: x86_64\n\s+profile: pixel_7_pro\n\s+force-avd-creation: true\n\s+emulator-boot-timeout: 1200/,'Android target-36 app must use a clean API 36 x86_64 Pixel 7 Pro AVD and allow a 20-minute boot');
 assert.match(workflow,/timeout 10s adb devices -l[\s\S]*timeout 15s adb logcat/,'diagnostic collection must be bounded and must not hang when ADB loses the emulator');
 const androidArtifact=workflow.indexOf('name: Upload Android debug APK');
 const androidAcceptance=workflow.indexOf('name: Build Android native acceptance APK');
 const androidSmoke=workflow.indexOf('name: Smoke test Android install and launch on API 36 emulator');
 assert.ok(androidArtifact>=0&&androidAcceptance>androidArtifact&&androidSmoke>androidAcceptance,'manual installable APK must be uploaded before the dedicated CI acceptance build and emulator tests');
 assert.ok(workflow.includes('COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN=true npm run mobile:build'),'Android CI must run native acceptance checks in a separate test-only bundle');
 const smokeSource=await fs.readFile(androidScript,'utf8');
 assert.ok(smokeSource.includes('COLLECTOR_DEVICE_ACCEPTANCE_RESULT'),'Android emulator test must wait for the real native acceptance report');
 assert.ok(smokeSource.includes('Notificări native — livrare efectivă, verificare și cleanup'),'Android emulator must require the updated delivered-notification acceptance check');
 assert.ok(smokeSource.includes('report.failed !== 0 || report.passed !== required.length'),'Android emulator test must fail unless every native acceptance check passes');
 assert.ok(smokeSource.includes('android.permission.RECORD_AUDIO'),'Android emulator test must grant microphone permission before recording');
 assert.ok(workflow.includes('gpu swiftshader_indirect'),'Linux emulator must use software rendering when no host GPU is exposed');
 const imageProvision=workflow.slice(workflow.indexOf('name: Preinstall Android API 36 x86_64 system image with retry'),workflow.indexOf('name: Smoke test Android install and launch on API 36 emulator'));
 assert.match(imageProvision,/for attempt in 1 2 3/,'Android system image install must retry transient/corrupt SDK downloads');
 assert.ok(imageProvision.includes('localPackage path="system-images;android-36;google_apis;x86_64"'),'Android emulator image must be verified through its installed package.xml before launch');
 assert.ok(imageProvision.includes('rm -rf "$image_dir"'),'corrupt partial system images must be removed before retry');
 assert.ok(workflow.includes('bash collector-v11/scripts/smoke-android-emulator.sh'),'Android workflow must install and launch the built APK');
 const androidSmokeSource=await fs.readFile(androidScript,'utf8');
 assert.match(androidSmokeSource,/JavaScript Error:|E\/Capacitor\/Console/,'Android smoke test must fail on WebView JavaScript errors, not only native crashes');
 assert.ok(workflow.includes('bash collector-v11/scripts/smoke-ios-simulator.sh'),'iOS workflow must install and launch the simulator app');
 assert.ok(workflow.includes('collector-android-emulator-smoke'),'Android smoke diagnostics must be retained');
 assert.ok(workflow.includes('collector-ios-simulator-smoke'),'iOS smoke diagnostics must be retained');
});

test('AI proposal speech readback stays opt-in, localized, and separate from Core confirmation',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const speech=await fs.readFile(path.join(__dirname,'proposal-speech.js'),'utf8');
 assert.ok(app.includes("readBackButton.onclick=()=>readBackProposal("),'speech must start only from an explicit button click');
 assert.ok(app.includes("document.getElementById('confirmCoreCommand').onclick=confirmCoreCommand"),'Core commit remains behind the explicit confirmation button');
 assert.ok(app.includes("isCaptureActive:()=>audioStartPending||!!audioRecorder||!!nativeAudioSession||!!activeRecognition||voiceSessionActive"),'spoken readback must be blocked while audio capture, one-shot dictation, or live speech recognition is active');
 assert.ok(app.includes("window.CollectorI18n?.speechLanguage?.()"),'speech language must follow the selected voice locale or device language');
 assert.ok(app.includes("stopProposalSpeech();"),'speech must stop on commit/navigation/background and before capture');
 assert.ok(speech.includes('MAX_TEXT_CHARS=2400'),'readback input must be bounded');
 for(const file of ['index.html','index-server.html','Deschide-prin-dublu-click.html']){
  const html=await fs.readFile(path.join(__dirname,file),'utf8');
  assert.match(html,/i18n\.js[^"]*"><\/script><script src="proposal-speech\.js/);
  assert.match(html,/proposal-speech\.js[^"]*"><\/script><script src="marketplace-client\.js[^"]*"><\/script><script src="marketplace-listing-data\.js[^"]*"><\/script><script src="collection-domains\.js[^"]*"><\/script><script src="app\.js/);
 }
});

test('native device acceptance UI is enabled only in explicit mobile test builds',async()=>{
 const root=await fs.mkdtemp(path.join(__dirname,'.tmp-device-acceptance-build-'));
 const previous=process.env.COLLECTOR_DEVICE_ACCEPTANCE,previousAutoRun=process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN;
 try{
  process.env.COLLECTOR_DEVICE_ACCEPTANCE='true';delete process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN;
  await buildMobile(path.join(root,'www'));
  const config=await fs.readFile(path.join(root,'www','collector-config.js'),'utf8');
  assert.match(config,/deviceAcceptanceEnabled:true/,'debug CI build must enable the on-device acceptance panel');
  assert.match(config,/deviceAcceptanceAutoRunEnabled:false/,'manual installable test APK must not start microphone or notifications automatically');
  await fs.access(path.join(root,'www','device-acceptance.js'));
  process.env.COLLECTOR_DEVICE_ACCEPTANCE='false';
  await buildMobile(path.join(root,'www-release'));
  const releaseConfig=await fs.readFile(path.join(root,'www-release','collector-config.js'),'utf8');
  assert.match(releaseConfig,/deviceAcceptanceEnabled:false/,'normal build must keep the acceptance panel disabled');
  assert.match(releaseConfig,/deviceAcceptanceAutoRunEnabled:false/,'normal build must keep device acceptance autorun disabled');
  process.env.COLLECTOR_DEVICE_ACCEPTANCE='true';process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN='true';
  await buildMobile(path.join(root,'www-ci-acceptance'));
  const ciAcceptanceConfig=await fs.readFile(path.join(root,'www-ci-acceptance','collector-config.js'),'utf8');
  assert.match(ciAcceptanceConfig,/deviceAcceptanceAutoRunEnabled:true/,'only the dedicated CI acceptance build may autorun native tests');
 }finally{
  if(previous===undefined)delete process.env.COLLECTOR_DEVICE_ACCEPTANCE;else process.env.COLLECTOR_DEVICE_ACCEPTANCE=previous;
  if(previousAutoRun===undefined)delete process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN;else process.env.COLLECTOR_DEVICE_ACCEPTANCE_AUTORUN=previousAutoRun;
  await fs.rm(root,{recursive:true,force:true});
 }
});
