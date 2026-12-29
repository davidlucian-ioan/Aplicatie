(function(root){
 'use strict';
 const POINTER_KEY='collector_sqlite_protected_migration_v1';
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 function assert(condition,message){if(!condition)throw new Error(message)}
 function makeId(prefix,cryptoImpl=root.crypto){
  const bytes=new Uint8Array(8);
  if(!cryptoImpl?.getRandomValues)throw new Error('Generatorul criptografic nu este disponibil.');
  cryptoImpl.getRandomValues(bytes);
  return prefix+'_'+Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
 }
 async function runDeviceAcceptance({environment=root,delay=wait,onResult=()=>{}}={}){
  const results=[],startedAt=new Date().toISOString();
  async function check(name,task){
   const start=Date.now();
   try{
    const detail=await task();
    const result={name,status:'PASS',durationMs:Date.now()-start,detail:detail||null};
    results.push(result);onResult(result);return result;
   }catch(error){
    const result={name,status:'FAIL',durationMs:Date.now()-start,error:String(error?.message||error).slice(0,500)};
    results.push(result);onResult(result);return result;
   }
  }
  const cap=environment.Capacitor,plugins=cap?.Plugins||{};
  await check('Platformă și pluginuri native',async()=>{
   assert(typeof cap?.isNativePlatform==='function'&&cap.isNativePlatform(),'Aplicația nu rulează în containerul nativ Capacitor.');
   const platform=cap.getPlatform?.()||'unknown';
   assert(['android','ios'].includes(platform),'Platformă nesuportată pentru acceptanță: '+platform);
   for(const name of ['CapacitorSQLite','Filesystem','LocalNotifications','CapacitorAudioRecorder'])assert(!!plugins[name],'Plugin nativ indisponibil: '+name);
   assert(!!environment.CollectorStorage,'StorageAdapter nu este inițializat.');
   return {platform,plugins:['CapacitorSQLite','Filesystem','LocalNotifications','CapacitorAudioRecorder']};
  });
  await check('SQLite nativ — scriere, citire și ștergere verificată',async()=>{
   const storage=environment.CollectorStorage;
   assert(storage&&['writeRaw','readRaw','removeRaw'].every(method=>typeof storage[method]==='function'),'API SQLite StorageAdapter incomplet.');
   const key=makeId('collector_device_acceptance_sqlite');
   const value='device-acceptance:'+makeId('value');
   try{
    assert(await storage.writeRaw(key,value)===true,'SQLite nu a confirmat scrierea.');
    assert(await storage.readRaw(key)===value,'SQLite readback nu corespunde.');
   }finally{
    assert(await storage.removeRaw(key)===true,'SQLite nu a confirmat ștergerea.');
   }
   assert(await storage.readRaw(key)===null,'Cheia de test a rămas în SQLite după ștergere.');
   return {key,writeReadDelete:true};
  });
  await check('Filesystem app-private — scriere, citire și ștergere',async()=>{
   const fs=plugins.Filesystem;assert(fs,'Filesystem plugin indisponibil.');
   const directory='collector-device-acceptance',path=directory+'/'+makeId('probe')+'.txt';
   const message='Collector native filesystem probe '+makeId('payload');

   let wrote=false;
   try{
    await fs.mkdir({path:directory,directory:'DATA',recursive:true});
    await fs.writeFile({path,data:message,directory:'DATA',encoding:'utf8',recursive:true});wrote=true;
    const read=await fs.readFile({path,directory:'DATA',encoding:'utf8'});
    assert(typeof read?.data==='string','Filesystem nu a returnat conținutul fișierului.');
    const decoded=read.data;
    assert(decoded===message,'Conținutul citit din Filesystem diferă de cel scris.');
   }finally{if(wrote)await fs.deleteFile({path,directory:'DATA'})}
   let exists=true;try{await fs.stat({path,directory:'DATA'})}catch(error){if(/not.?found|does not exist|no such file/i.test(String(error?.message||error)))exists=false;else throw error}
   assert(!exists,'Fișierul de test a rămas în Filesystem.');
   return {directory,readback:true,deleted:true};
  });
  await check('SecureStorage — ciclu de viață cheie',async()=>{
   const secure=environment.CollectorAuthBundle?.createSecureStorageAdapter?.();
   assert(secure,'SecureStorage adapter indisponibil.');
   const key=makeId('device-acceptance-key'),value=makeId('secret-probe');
   await secure.setItem(key,value);
   assert(await secure.getItem(key)===value,'SecureStorage readback nu corespunde.');
   await secure.removeItem(key);
   const remaining=await secure.getItem(key);
   assert(remaining===null||remaining===undefined,'Cheia SecureStorage persistă după ștergere.');
   return {keyLifecycle:true,plaintextFallback:false};
  });
  await check('Notificări native — livrare efectivă, verificare și cleanup',async()=>{
   const plugin=plugins.LocalNotifications;assert(plugin,'Local Notifications plugin indisponibil.');
   let permissions=await plugin.checkPermissions();
   if(permissions?.display!=='granted')permissions=await plugin.requestPermissions();
   assert(permissions?.display==='granted','Permisiunea pentru notificări nu a fost acordată.');
   assert(typeof plugin.getPending==='function'&&typeof plugin.getDeliveredNotifications==='function','Local Notifications trebuie să expună pending și delivered readback.');
   assert(typeof plugin.removeDeliveredNotificationsById==='function'||typeof plugin.removeDeliveredNotifications==='function','Local Notifications nu poate curăța notificarea livrată fără a atinge alte notificări.');
   const id=(Date.now()%2147483646)+1;
   let scheduled=false,listener=null,receivedEvent=null,delivered=false;
   try{
    if(typeof plugin.addListener==='function'){
     listener=await plugin.addListener('localNotificationReceived',notification=>{
      if(Number(notification?.id)===id)receivedEvent=notification;
     });
    }
    await plugin.schedule({notifications:[{id,title:'Collector device test',body:'Notificare sintetică de acceptanță; eliminată automat.',schedule:{at:new Date(Date.now()+4000)},extra:{collectorDeviceAcceptance:true},isExactNotification:false}]});
    scheduled=true;
    const pending=await plugin.getPending();
    assert(Array.isArray(pending?.notifications)&&pending.notifications.some(item=>Number(item.id)===id),'Notificarea programată nu apare în getPending.');
    for(let attempt=0;attempt<12;attempt++){
     const result=await plugin.getDeliveredNotifications();
     const match=(result?.notifications||[]).find(item=>Number(item.id)===id);
     if(match){delivered=true;break}
     await delay(1000);
    }
    assert(delivered,'Notificarea nu a fost livrată de sistem în 12 secunde sau nu apare în delivered readback.');
   }finally{
    if(scheduled){
     try{await plugin.cancel({notifications:[{id}]})}catch(error){}
     if(typeof plugin.getDeliveredNotifications==='function'){
      const result=await plugin.getDeliveredNotifications();
      const matches=(result?.notifications||[]).filter(item=>Number(item.id)===id);
      if(matches.length&&typeof plugin.removeDeliveredNotificationsById==='function')await plugin.removeDeliveredNotificationsById({ids:[id]});
      else if(matches.length)await plugin.removeDeliveredNotifications({notifications:matches});
     }
    }
    await listener?.remove?.();
   }
   let finalPending,finalDelivered;
   for(let attempt=0;attempt<4;attempt++){
    finalPending=await plugin.getPending();
    finalDelivered=await plugin.getDeliveredNotifications();
    const pendingMatch=finalPending?.notifications?.some(item=>Number(item.id)===id);
    const deliveredMatch=finalDelivered?.notifications?.some(item=>Number(item.id)===id);
    if(!pendingMatch&&!deliveredMatch)break;
    if(pendingMatch)await plugin.cancel({notifications:[{id}]});
    if(deliveredMatch){
     if(typeof plugin.removeDeliveredNotificationsById==='function')await plugin.removeDeliveredNotificationsById({ids:[id]});
     else await plugin.removeDeliveredNotifications({notifications:finalDelivered.notifications.filter(item=>Number(item.id)===id)});
    }
    if(attempt<3)await delay(250);
   }
   assert(!finalPending?.notifications?.some(item=>Number(item.id)===id),'Notificarea de test a rămas programată după cleanup.');
   assert(!finalDelivered?.notifications?.some(item=>Number(item.id)===id),'Notificarea de test a rămas în notification center după cleanup.');
   return {notificationId:id,delivered:true,foregroundEventReceived:!!receivedEvent,removedOnlyTestNotification:true};
  });
  await check('Recorder AAC — captură, persistență, readback și ștergere',async()=>{
   const recorder=environment.CollectorNativeAudioRecorder,audio=environment.CollectorAudioStore;
   const recorderAvailable=recorder?.isAvailable?.();
   assert(recorderAvailable,'Recorderul AAC nativ nu este disponibil (native='+String(cap?.isNativePlatform?.())+', recorderPlugin='+String(!!plugins.CapacitorAudioRecorder)+', recorderStart='+String(typeof plugins.CapacitorAudioRecorder?.startRecording)+', filesystem='+String(!!plugins.Filesystem)+', storageReady='+String(!!environment.CollectorStorage)+').');
   assert(audio&&typeof audio.saveNative==='function'&&typeof audio.get==='function'&&typeof audio.remove==='function','AudioStore nativ nu este inițializat.');
   const pending=await recorder.getPending();
   assert(!pending,'Există o înregistrare întreruptă. Rezolvă recovery-ul existent înainte de testul nou.');
   const id=makeId('device_acceptance_audio');
   let started=false,stopped=false,stored=false,completed=false;
   try{
    await recorder.start({id});started=true;
    await delay(1600);
    const record=await recorder.stop();stopped=true;
    assert(record?.id===id&&record.size>0&&record.uri,'Recorderul nu a produs o înregistrare AAC validă.');
    const saved=await audio.saveNative({...record,createdAt:new Date().toISOString(),title:'Collector device acceptance'});
    stored=true;
    const readback=await audio.get(id);
    assert(readback?.id===id&&Number(readback.size)>0&&readback.filePath===saved.filePath,'Metadata audio nu a trecut verificarea readback.');
    assert(await recorder.complete(id)===true,'Checkpointul audio nu a putut fi închis după persistență.');
    completed=true;
    assert(await audio.remove(id)===true,'AudioStore nu a confirmat ștergerea fișierului de test.');
    const remaining=await audio.get(id);
    assert(!remaining,'Înregistrarea de test a rămas în index după ștergere.');
    let exists=true;
    try{await plugins.Filesystem.stat({path:record.filePath,directory:'DATA'})}
    catch(error){if(/not.?found|does not exist|no such file/i.test(String(error?.message||error)))exists=false;else throw error}
    assert(!exists,'Fișierul audio de test persistă după ștergere.');
   }catch(error){
    if(started&&!stopped){try{await recorder.cancel()}catch(cancelError){error.message+='; cancel a eșuat, checkpointul trebuie recuperat: '+String(cancelError?.message||cancelError)}}
    if(stopped&&stored&&!completed)error.message+='; audio este salvat, dar checkpointul a rămas pentru recovery.';
    throw error;
   }
   return {recorded:true,persisted:true,readback:true,deleted:true,durationMs:1600};
  });
  await check('SQLite temporar — migrare și recovery tranzacțional cu date sintetice',async()=>{
   const sqlite=plugins.CapacitorSQLite,fs=plugins.Filesystem,secure=environment.CollectorAuthBundle?.createSecureStorageAdapter?.();
   const backupFactory=environment.CollectorProtectedSQLiteBackup?.createProtectedSQLiteBackupStore;
   const migrationFactory=environment.CollectorSQLiteProtectedMigration?.createSQLiteProtectedMigration;
   assert(sqlite&&fs&&secure&&typeof backupFactory==='function'&&typeof migrationFactory==='function','SQLite, Filesystem, SecureStorage sau protected migration nu sunt disponibile.');
   const database=makeId('collector_device_acceptance');
   const pointerValues=new Map();
   const pointerStorage={get length(){return pointerValues.size},key(index){return [...pointerValues.keys()][index]??null},getItem(key){return pointerValues.get(key)??null},setItem(key,value){pointerValues.set(key,String(value))},removeItem(key){pointerValues.delete(key)}};
   let connected=false,tableCreated=false,backupStore=null,migration=null,backup=null;
   try{
    await sqlite.createConnection({database,encrypted:false,mode:'no-encryption',version:1,readonly:false});
    connected=true;
    await sqlite.open({database});
    await sqlite.execute({database,statements:'CREATE TABLE IF NOT EXISTS collector_kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)'});
    tableCreated=true;
    const sourceRows=[
     {key:'collector_acceptance_a',value:makeId('synthetic-a')},
     {key:'collector_acceptance_b',value:makeId('synthetic-b')}
    ];
    for(const row of sourceRows)await sqlite.run({database,statement:'INSERT OR REPLACE INTO collector_kv (key,value) VALUES (?,?)',values:[row.key,row.value]});
    backupStore=backupFactory({filesystem:fs,secureStorage:secure,cryptoImpl:environment.crypto});
    migration=migrationFactory({sqlite,backupStore,storage:pointerStorage,database,pageSize:1});
    backup=await migration.writeSnapshot();
    assert(backup?.verified===true&&backup.totalRows===sourceRows.length,'Snapshotul DB temporar nu a fost verificat.');
    const before=await migration.verifySnapshot(backup.backupId);
    assert(before.same===true&&before.count===sourceRows.length,'Snapshotul inițial nu corespunde bazei temporare.');
    await sqlite.run({database,statement:'INSERT OR REPLACE INTO collector_kv (key,value) VALUES (?,?)',values:[sourceRows[1].key,'deliberate-synthetic-corruption']});
    await sqlite.run({database,statement:'INSERT OR REPLACE INTO collector_kv (key,value) VALUES (?,?)',values:['collector_acceptance_extra','must-be-rolled-back']});
    const recovered=await migration.recoverPending();
    assert(recovered.recovered===true&&recovered.verified===true,'Recovery-ul tranzacțional nu a restaurat snapshotul sintetic.');
    const after=await sqlite.query({database,statement:'SELECT key,value FROM collector_kv ORDER BY key',values:[],readonly:false});
    const actual=(after?.values||[]).map(row=>({key:String(row.key),value:String(row.value)}));
    assert(JSON.stringify(actual)===JSON.stringify(sourceRows),'Rândurile SQLite diferă după recovery.');
    assert(await migration.complete({coreValidated:true})===true,'Cleanup-ul snapshotului de test nu s-a încheiat.');
    backup=null;
    return {database,syntheticRows:sourceRows.length,paginated:true,transactionalRestore:true,readback:true,cleanup:true};
   }finally{
    if(migration&&backupStore){
     const pointer=migration.readPointer();
     if(pointer?.backupId){
      await backupStore.removeBackup({backupId:pointer.backupId});
      if(pointer.legacyBackupId)await backupStore.removeBackup({backupId:pointer.legacyBackupId});
      pointerStorage.removeItem(POINTER_KEY);
     }
    }
    if(connected){
     if(tableCreated)try{await sqlite.execute({database,statements:'DROP TABLE IF EXISTS collector_kv'})}catch(error){}
     try{await sqlite.closeConnection({database})}catch(error){}
     try{await sqlite.deleteDatabase({database})}catch(error){}
    }
   }
  });
  const finishedAt=new Date().toISOString();
  return Object.freeze({startedAt,finishedAt,platform:cap?.getPlatform?.()||'unknown',passed:results.filter(item=>item.status==='PASS').length,failed:results.filter(item=>item.status==='FAIL').length,results});
 }
 function mount(){
  const config=root.CollectorConfig,cap=root.Capacitor;
  if(config?.deviceAcceptanceEnabled!==true||typeof cap?.isNativePlatform!=='function'||!cap.isNativePlatform())return;
  const audit=root.document?.getElementById('audit');if(!audit||root.document.getElementById('deviceAcceptancePanel'))return;
  const panel=root.document.createElement('section');panel.id='deviceAcceptancePanel';panel.className='panel';
  const heading=root.document.createElement('h2');heading.textContent='Acceptanță dispozitiv (build de test)';
  const description=root.document.createElement('p');description.textContent='Rulează verificări pe serviciile native ale acestui telefon. Testul audio înregistrează aproximativ 2 secunde și șterge fișierul de test; testul de notificări livrează o notificare sintetică după aproximativ 4 secunde și o elimină individual după verificare; migrarea și recovery-ul rulează într-o bază SQLite temporară separată, cu rânduri sintetice. SQLite-ul Collector curent este verificat numai printr-o cheie temporară scrisă, citită și ștearsă.';
  const warning=root.document.createElement('p');warning.className='note';warning.textContent='Rulează numai când recorderul nu este activ și nu există o sesiune audio întreruptă. Acordă permisiunile solicitate. Migrarea distructivă și restore-ul bazei de date nu sunt executate pe baza live.';
  const button=root.document.createElement('button');button.type='button';button.className='secondary';button.textContent='Rulează testele native';
  const status=root.document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.textContent='Testele nu au fost rulate încă.';
  const list=root.document.createElement('ol');
  const download=root.document.createElement('button');download.type='button';download.className='secondary';download.textContent='Descarcă raport JSON';download.disabled=true;
  panel.append(heading,description,warning,button,status,list,download);audit.append(panel);
  let report=null;
  button.addEventListener('click',async()=>{
   button.disabled=true;download.disabled=true;list.replaceChildren();status.textContent='Testele rulează…';
   try{
    const main=root.document?.getElementById('mainContent');
    for(let attempt=0;main?.inert===true&&attempt<120;attempt++)await new Promise(resolve=>root.setTimeout(resolve,250));
    if(main?.inert===true)throw new Error('Aplicația încă se inițializează; acceptanța nativă nu a pornit.');
    report=await runDeviceAcceptance({environment:root,onResult(result){
     const item=root.document.createElement('li');item.textContent=result.status+' — '+result.name+(result.error?': '+result.error:result.detail?' — '+JSON.stringify(result.detail):'');list.append(item);
    }});
    status.textContent='Rezultat: '+report.passed+' PASS, '+report.failed+' FAIL. Platformă: '+report.platform+'.';
    download.disabled=false;
    if(config.deviceAcceptanceAutoRunEnabled===true)root.console?.info?.('COLLECTOR_DEVICE_ACCEPTANCE_RESULT '+JSON.stringify(report));
   }catch(error){
    status.textContent='Rularea testelor a eșuat: '+String(error?.message||error);
    if(config.deviceAcceptanceAutoRunEnabled===true)root.console?.error?.('COLLECTOR_DEVICE_ACCEPTANCE_ERROR '+String(error?.message||error));
   }
   finally{button.disabled=false}
  });
  if(config.deviceAcceptanceAutoRunEnabled===true){
   status.textContent='Testele native vor porni automat pentru verificarea CI după inițializarea aplicației…';
   root.setTimeout(()=>button.click(),1500);
  }
  download.addEventListener('click',()=>{
   if(!report)return;
   const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
   const url=URL.createObjectURL(blob),anchor=root.document.createElement('a');
   anchor.href=url;anchor.download='collector-device-acceptance-'+report.platform+'.json';anchor.click();URL.revokeObjectURL(url);
  });
 }
 if(root.document){if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',mount,{once:true});else mount()}
 const api=Object.freeze({runDeviceAcceptance,mount});
 root.CollectorDeviceAcceptance=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
