(function(root){
 'use strict';
 const DB='collector',TABLE='collector_kv';
 function classifySQLiteEncryptionState({databaseExists,encrypted,secretStored}={}){
  if(typeof databaseExists!=='boolean'||typeof secretStored!=='boolean'||(databaseExists&&typeof encrypted!=='boolean'))return Object.freeze({action:'inspect-required',reason:'state-incomplete'});
  if(!databaseExists)return Object.freeze({action:'create-encrypted',reason:'new-database',reuseStoredSecret:secretStored});
  if(encrypted===true){
   if(secretStored)return Object.freeze({action:'open-encrypted',reason:'encrypted-db-and-secret-present'});
   return Object.freeze({action:'recovery-required',reason:'encrypted-db-secret-missing'});
  }
  if(encrypted===false)return Object.freeze({action:'convert-existing',reason:'plaintext-db-preserve-source',generateSecret:!secretStored,requiresVerifiedBackup:true});
  return Object.freeze({action:'inspect-required',reason:'encryption-state-unknown'});
 }

 function isCollectorDataKey(key){return typeof key==='string'&&key!=='collector_cloud_opt_out'&&(key==='collector'||key.startsWith('collector_')||key.startsWith('collector-')||key.startsWith('collector:'))}
 function listCollectorDataKeys(backing){
  if(!backing||typeof backing.key!=='function')return [];
  const keys=[];
  for(let index=0;index<backing.length;index++){const key=backing.key(index);if(isCollectorDataKey(key))keys.push(key)}
  return keys.sort();
 }
 function removeCollectorKeys(backing){
  if(!backing||typeof backing.key!=='function'||typeof backing.removeItem!=='function')return 0;
  const keys=[];
  for(let index=backing.length-1;index>=0;index--){
   const key=backing.key(index);
   if(isCollectorDataKey(key))keys.push(key);
  }
  for(const key of keys)backing.removeItem(key);
  return keys.length;
 }
 function createWebStorageAdapter(storage){
  const backing=storage||root.localStorage;
  if(!backing)throw new Error('Web Storage nu este disponibil.');
  let queue=Promise.resolve(),initialization=null;
  return Object.freeze({
   async initialize(){if(!initialization)initialization=Promise.resolve().then(()=>true);return initialization},
   async readRaw(key){await this.initialize();return backing.getItem(String(key))},
   async writeRaw(key,value){
    await this.initialize();
    const name=String(key),serialized=String(value);
    const operation=queue.then(()=>{backing.setItem(name,serialized);return true});
    queue=operation.catch(()=>false);
    return operation;
   },
   async removeRaw(key){
    await this.initialize();
    const name=String(key);
    const operation=queue.then(()=>{backing.removeItem(name);return true});
    queue=operation.catch(()=>false);
    return operation;
   },
   async listRawKeys(prefix=''){
    await this.initialize();await this.flush();
    const matches=[];
    for(let index=0;index<backing.length;index++){
     const key=backing.key(index);
     if(typeof key==='string'&&key.startsWith(String(prefix)))matches.push(key);
    }
    return matches.sort();
   },
   async verifyCollectorDataCleared(){await this.initialize();await this.flush();return listCollectorDataKeys(backing)},
   async clearCollectorData(){
    await this.initialize();
    const operation=queue.then(()=>{const removed=removeCollectorKeys(backing),remaining=listCollectorDataKeys(backing);if(remaining.length)throw new Error('Ștergerea datelor Collector nu a eliminat toate cheile: '+remaining.join(', '));return removed});
    queue=operation.catch(()=>0);
    return operation;
   },
   async flush(){await queue;return true}
  });
 }
 function createSQLiteStorageAdapter({sqlite,legacyStorage=root.localStorage,database=DB,encryptionBootstrap=null,requireEncryption=false,protectedBackupStore=null,protectedMigration=null}={}){
  if(!sqlite||typeof sqlite.createConnection!=='function'||typeof sqlite.query!=='function'||typeof sqlite.run!=='function')throw new TypeError('Pluginul Capacitor SQLite nu este disponibil.');
  let queue=Promise.resolve(),initialization=null;
  const legacy=legacyStorage;
  const connection={database,readonly:false};
  let encryptionState=null,activeProtectedMigration=protectedMigration;
  function getProtectedMigration(){
   if(activeProtectedMigration)return activeProtectedMigration;
   if(!protectedBackupStore)throw new Error('Protected SQLite backup store missing; refusing plaintext migration backup.');
   if(!root.CollectorSQLiteProtectedMigration?.createSQLiteProtectedMigration)throw new Error('Protected SQLite migration coordinator is unavailable.');
   activeProtectedMigration=root.CollectorSQLiteProtectedMigration.createSQLiteProtectedMigration({sqlite,backupStore:protectedBackupStore,storage:legacy,database});
   return activeProtectedMigration;
  }
  async function initialize(){
   if(!initialization)initialization=(async()=>{
    if(requireEncryption){
     if(!encryptionBootstrap||typeof encryptionBootstrap.prepareSQLiteEncryption!=='function')throw new Error('Encryption bootstrap missing; refusing plaintext SQLite.');
     if(typeof sqlite.isInConfigEncryption==='function'&&(await sqlite.isInConfigEncryption()).result!==true)throw new Error('Native SQLite encryption is disabled in Capacitor config; refusing database access.');
     const migration=getProtectedMigration();
     encryptionState=await encryptionBootstrap.prepareSQLiteEncryption({sqlite,database,backupStorage:legacy,protectedMigration:migration});
    }
    const connectionOptions={database,encrypted:encryptionState?.encrypted===true,mode:encryptionState?.mode||'no-encryption',version:1,readonly:false};
     let connectionExists=null;
     let databaseOpen=false;
     if(typeof sqlite.isConnection==='function'){
      try{
       const state=await sqlite.isConnection(connection);
       connectionExists=state?.result===true;
      }catch(error){
       const message=String(error?.message||error);
       if(!/isConnection.*not implemented|not implemented.*isConnection/i.test(message))throw error;
       // capacitor-community/sqlite 8.1.1 Android has a generated JS proxy for
       // isConnection but its native plugin does not implement that method.
       connectionExists=null;
      }
     }
     if(connectionExists===true&&requireEncryption){
      if(typeof sqlite.closeConnection!=='function')throw new Error('Cannot safely refresh existing SQLite connection for encryption verification.');
      await sqlite.closeConnection(connection);
      await sqlite.createConnection(connectionOptions);
     }else if(connectionExists===false){
      await sqlite.createConnection(connectionOptions);
     }else if(connectionExists===null){
      if(typeof sqlite.isDBOpen==='function'){
       try{databaseOpen=(await sqlite.isDBOpen(connection))?.result===true}
       catch(error){
        if(!/connection.*not.*found|no.*connection|connection.*does not exist/i.test(String(error?.message||error)))throw error;
       }
      }
      if(!databaseOpen){
       try{await sqlite.createConnection(connectionOptions)}
       catch(error){
        if(!/already exists|connection.*exists|exists.*connection|already connected/i.test(String(error?.message||error)))throw error;
       }
      }
      if(requireEncryption)throw new Error('Cannot verify an existing SQLite connection on this native plugin version; encrypted migration remains blocked.');
     }
     if(typeof sqlite.isDBOpen==='function'){
      const openState=databaseOpen?{result:true}:await sqlite.isDBOpen(connection);
      if(!openState?.result)await sqlite.open(connection);
     }else await sqlite.open(connection);
    await sqlite.execute({database,statements:'CREATE TABLE IF NOT EXISTS '+TABLE+' (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)'});
    if(requireEncryption){
     const encrypted=(await sqlite.isDatabaseEncrypted({database})).result;
     if(encrypted!==true)throw new Error('SQLite encryption verification failed after opening; database access blocked.');
    }
    return true;
   })().catch(error=>{initialization=null;throw error});
   return initialization;
  }
  function enqueue(action){
   const operation=queue.then(action);
   queue=operation.catch(()=>undefined);
   return operation;
  }
  return Object.freeze({
   initialize,
   getEncryptionState(){return encryptionState;},
   async completeEncryptionMigration(options={}){if(!requireEncryption)return false;const migration=getProtectedMigration();return migration.complete({coreValidated:options?.coreValidated===true});},
   async readRaw(key){
    await initialize();
    const result=await sqlite.query({database,statement:'SELECT value FROM '+TABLE+' WHERE key = ?',values:[String(key)],readonly:false});
    const value=result?.values?.[0]?.value;
    if(value!==undefined&&value!==null)return String(value);
    // First-run migration path: keep legacy browser data readable until Core validates and rewrites it.
    return legacy?.getItem?legacy.getItem(String(key)):null;
   },
   async writeRaw(key,value){
    await initialize();
    const name=String(key),serialized=String(value);
    return enqueue(async()=>{
     await sqlite.run({database,statement:'INSERT OR REPLACE INTO '+TABLE+' (key,value) VALUES (?,?)',values:[name,serialized]});
     return true;
    });
   },
   async removeRaw(key){
    await initialize();
    const name=String(key);
    return enqueue(async()=>{
     await sqlite.run({database,statement:'DELETE FROM '+TABLE+' WHERE key = ?',values:[name]});
     if(legacy?.removeItem)legacy.removeItem(name);
     return true;
    });
   },
   async listRawKeys(prefix=''){
    await initialize();
    return enqueue(async()=>{
     const result=await sqlite.query({database,statement:'SELECT key FROM '+TABLE+' WHERE key LIKE ? ORDER BY key',values:[String(prefix)+'%'],readonly:false});
     const keys=(result?.values||[]).map(row=>String(row.key)).filter(key=>key.startsWith(String(prefix)));
     if(legacy?.length){
      for(let index=0;index<legacy.length;index++){const key=legacy.key(index);if(typeof key==='string'&&key.startsWith(String(prefix))&&!keys.includes(key))keys.push(key)}
     }
     return keys.sort();
    });
   },
   async verifyCollectorDataCleared(){
    await initialize();
    return enqueue(async()=>{
     const result=await sqlite.query({database,statement:'SELECT key FROM '+TABLE+' ORDER BY key',values:[],readonly:false});
     const native=(result?.values||[]).map(row=>String(row.key)).filter(isCollectorDataKey);
     return [...new Set([...native,...listCollectorDataKeys(legacy)])].sort();
    });
   },
   async clearCollectorData(){
    await initialize();
    return enqueue(async()=>{
     await sqlite.run({database,statement:'DELETE FROM '+TABLE,values:[]});
     removeCollectorKeys(legacy);
     const result=await sqlite.query({database,statement:'SELECT key FROM '+TABLE+' ORDER BY key',values:[],readonly:false});
     const remaining=(result?.values||[]).map(row=>String(row.key)).filter(isCollectorDataKey);
     const legacyRemaining=listCollectorDataKeys(legacy);
     if(remaining.length||legacyRemaining.length)throw new Error('Ștergerea datelor Collector nu a eliminat toate cheile: '+[...remaining,...legacyRemaining].join(', '));
     return true;
    });
   },
   async flush(){await queue;return true}
  });
 }
 function createAutoStorageAdapter({capacitor=root.Capacitor,sqlite=capacitor?.Plugins?.CapacitorSQLite,legacyStorage=root.localStorage,encryptionBootstrap=null,requireEncryption=false,protectedBackupStore=null}={}){
  const native=typeof capacitor?.isNativePlatform==='function'&&capacitor.isNativePlatform();
  if(!native){if(requireEncryption)throw new Error('SQLite at-rest encryption is unavailable on the web platform; refusing plaintext storage.');return createWebStorageAdapter(legacyStorage);}
  if(!sqlite)throw new Error('Collector mobil necesită pluginul SQLite nativ. Build-ul nu este configurat corect.');
  return createSQLiteStorageAdapter({sqlite,legacyStorage,encryptionBootstrap,requireEncryption,protectedBackupStore});
 }
 const api=Object.freeze({classifySQLiteEncryptionState,createWebStorageAdapter,createSQLiteStorageAdapter,createAutoStorageAdapter});
 root.CollectorStorageAdapter=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
