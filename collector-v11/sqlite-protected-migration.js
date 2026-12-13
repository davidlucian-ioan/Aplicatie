(function(root){
 'use strict';
 const DB='collector',TABLE='collector_kv',POINTER_KEY='collector_sqlite_protected_migration_v1',LEGACY_BACKUP_KEY='collector_sqlite_encryption_migration_backup_v1',LEGACY_EXCLUDED='collector_cloud_opt_out';
 function validId(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(value)}
 function validRow(row){
  if(!row||typeof row.key!=='string'||!row.key.trim()||typeof row.value!=='string')throw new Error('Protected migration contains an invalid SQLite KV row.');
  return {key:row.key,value:row.value};
 }
 function compareKeys(a,b){
  const left=new TextEncoder().encode(a),right=new TextEncoder().encode(b),limit=Math.min(left.length,right.length);
  for(let i=0;i<limit;i++)if(left[i]!==right[i])return left[i]-right[i];
  return left.length-right.length;
 }
 function normalize(rows){
  if(!Array.isArray(rows))throw new Error('Protected migration legacy snapshot is invalid.');
  const seen=new Set(),out=rows.map(raw=>{const row=validRow(raw);if(seen.has(row.key))throw new Error('Protected migration contains duplicate KV keys.');seen.add(row.key);return row});
  return out.sort((a,b)=>compareKeys(a.key,b.key));
 }
 function readLegacy(storage){
  if(!storage||typeof storage.key!=='function'||typeof storage.getItem!=='function')throw new Error('Legacy storage is unavailable; protected migration is blocked.');
  const rows=[];
  for(let i=0;i<(Number(storage.length)||0);i++){
   const key=storage.key(i);
   if(!key||key===POINTER_KEY||key===LEGACY_BACKUP_KEY||key===LEGACY_EXCLUDED||!(key==='collector'||key.startsWith('collector_')||key.startsWith('collector-')||key.startsWith('collector:')))continue;
   const value=storage.getItem(key);if(value!==null)rows.push({key,value:String(value)});
  }
  return normalize(rows);
 }
 function createId(cryptoImpl){
  if(!cryptoImpl||typeof cryptoImpl.getRandomValues!=='function')throw new Error('Secure random unavailable; protected migration was not started.');
  const bytes=new Uint8Array(16);cryptoImpl.getRandomValues(bytes);
  return 'collector-mig-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 }
 function parsePointer(storage){
  const raw=storage?.getItem?.(POINTER_KEY);if(raw===null||raw===undefined)return null;
  let pointer;try{pointer=JSON.parse(raw)}catch(error){throw new Error('Protected migration pointer is unreadable; source data was preserved.')}
  if(!pointer||pointer.version!==1||pointer.database!==DB||pointer.phase!=='prepared'||!validId(pointer.backupId)||(pointer.legacyBackupId!==null&&!validId(pointer.legacyBackupId))||typeof pointer.createdAt!=='string'||!Number.isFinite(Date.parse(pointer.createdAt)))throw new Error('Protected migration pointer is invalid; source data was preserved.');
  return {raw,pointer};
 }
 function createSQLiteProtectedMigration({sqlite,backupStore,storage,cryptoImpl=root.crypto,database=DB,pageSize=500}={}){
  if(!sqlite||typeof sqlite.query!=='function'||typeof sqlite.run!=='function')throw new TypeError('SQLite query/write APIs are required for protected migration.');
  if(!backupStore||typeof backupStore.writeSnapshot!=='function'||typeof backupStore.readSnapshot!=='function'||typeof backupStore.removeBackup!=='function')throw new TypeError('Protected backup store APIs are incomplete.');
  if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function'||typeof storage.removeItem!=='function')throw new TypeError('Migration pointer storage APIs are incomplete.');
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>5000)throw new RangeError('SQLite migration page size must be between 1 and 5000.');
  async function* databaseRows(){
   let lastKey=null,total=0;
   while(true){
    const statement=lastKey===null
     ?'SELECT key,value FROM '+TABLE+' ORDER BY key LIMIT ?'
     :'SELECT key,value FROM '+TABLE+' WHERE key > ? ORDER BY key LIMIT ?';
    const values=lastKey===null?[pageSize]:[lastKey,pageSize];
    const result=await sqlite.query({database,statement,values,readonly:false});
    const page=result?.values||[];
    if(!Array.isArray(page)||page.length>pageSize)throw new Error('SQLite migration page response is invalid.');
    if(!page.length)return;
    for(const raw of page){
     const row=validRow(raw);
     if(lastKey!==null&&row.key<=lastKey)throw new Error('SQLite keyset pagination returned duplicate or unordered keys.');
     lastKey=row.key;total++;yield row;
    }
    if(page.length<pageSize)return;
    if(total>Number.MAX_SAFE_INTEGER)throw new Error('SQLite migration row count overflow.');
   }
  }
  async function* mergeDatabaseAndLegacy(legacyRows){
   const dbIterator=databaseRows()[Symbol.asyncIterator]();let dbNext=await dbIterator.next(),i=0;
   while(dbNext.done===false||i<legacyRows.length){
    if(dbNext.done){yield legacyRows[i++];continue}
    if(i>=legacyRows.length){yield dbNext.value;dbNext=await dbIterator.next();continue}
    const dbRow=dbNext.value,legacyRow=legacyRows[i];
    const order=compareKeys(dbRow.key,legacyRow.key);
    if(order<0){yield dbRow;dbNext=await dbIterator.next()}
    else if(order>0){yield legacyRow;i++}
    else{yield dbRow;dbNext=await dbIterator.next();i++}
   }
  }
  async function sameRows(left,right){
   const a=left[Symbol.asyncIterator](),b=right[Symbol.asyncIterator]();let count=0;
   while(true){const [x,y]=await Promise.all([a.next(),b.next()]);if(x.done||y.done)return x.done===y.done?{same:true,count}:{same:false,count};if(x.value.key!==y.value.key||x.value.value!==y.value.value)return {same:false,count};count++}
  }
  function hasLegacyData(){return readLegacy(storage).length>0||storage.getItem(LEGACY_BACKUP_KEY)!==null}
  async function writeSnapshot(){
   if(storage.getItem(LEGACY_BACKUP_KEY)!==null)throw new Error('A legacy plaintext SQLite migration backup exists; recover it before protected conversion. The original backup was preserved.');
   if(parsePointer(storage))throw new Error('A protected SQLite migration is already pending; recover it before creating another.');
   const legacyRows=readLegacy(storage),backupId=createId(cryptoImpl),legacyBackupId=legacyRows.length?createId(cryptoImpl):null;
   const result=await backupStore.writeSnapshot({backupId,rows:mergeDatabaseAndLegacy(legacyRows)});
   if(result?.verified!==true||result?.encrypted!==true)throw new Error('Protected SQLite snapshot was not verified; conversion is blocked.');
   if(legacyBackupId){
    const legacyResult=await backupStore.writeSnapshot({backupId:legacyBackupId,rows:legacyRows});
    if(legacyResult?.verified!==true||legacyResult?.encrypted!==true)throw new Error('Protected legacy snapshot was not verified; conversion is blocked.');
   }
   const pointer={version:1,database:DB,phase:'prepared',createdAt:new Date().toISOString(),backupId,legacyBackupId};
   const raw=JSON.stringify(pointer);storage.setItem(POINTER_KEY,raw);
   if(storage.getItem(POINTER_KEY)!==raw)throw new Error('Protected migration pointer read-back failed; conversion is blocked.');
   return Object.freeze({backupId,legacyBackupId,totalRows:result.totalRows,verified:true});
  }
  async function verifySnapshot(backupId){
   const snapshot=await backupStore.readSnapshot({backupId});
   return sameRows(databaseRows(),snapshot.rows);
  }
  async function restoreSnapshot(backupId){
   if(typeof sqlite.beginTransaction!=='function'||typeof sqlite.commitTransaction!=='function'||typeof sqlite.rollbackTransaction!=='function')throw new Error('SQLite transaction APIs are unavailable; protected restore was aborted.');
   const snapshot=await backupStore.readSnapshot({backupId});
   const options={database};await sqlite.beginTransaction(options);
   let restored=0;
   try{
    await sqlite.run({database,statement:'DELETE FROM '+TABLE,values:[]});
    for await(const row of snapshot.rows){
     const valid=validRow(row);
     await sqlite.run({database,statement:'INSERT INTO '+TABLE+' (key,value) VALUES (?,?)',values:[valid.key,valid.value]});
     restored++;
    }
    await sqlite.commitTransaction(options);
   }catch(error){
    try{await sqlite.rollbackTransaction(options)}catch(rollbackError){}
    throw error;
   }
   const verification=await verifySnapshot(backupId);
   if(!verification.same||verification.count!==restored)throw new Error('Protected SQLite restore verification failed; encrypted recovery snapshot was retained.');
   return Object.freeze({restored,verified:true});
  }
  async function recoverPending(){
   const record=parsePointer(storage);if(!record)return Object.freeze({pending:false,recovered:false});
   const check=await verifySnapshot(record.pointer.backupId);
   if(check.same)return Object.freeze({pending:true,recovered:false,verified:true});
   const restored=await restoreSnapshot(record.pointer.backupId);
   return Object.freeze({pending:true,recovered:true,verified:restored.verified,restored:restored.restored});
  }
  async function complete({coreValidated=false}={}){
   if(coreValidated!==true)throw new Error('Core validation is required before protected migration cleanup.');
   const record=parsePointer(storage);if(!record)return false;
   const pointer=record.pointer;
   const mainBackup=await backupStore.readSnapshot({backupId:pointer.backupId});
   let verifiedRows=0;for await(const row of mainBackup.rows){validRow(row);verifiedRows++}
   if(verifiedRows!==mainBackup.manifest.totalRows)throw new Error('Protected migration backup integrity check failed; cleanup was blocked.');
   if(pointer.legacyBackupId){
    const legacy=await backupStore.readSnapshot({backupId:pointer.legacyBackupId});
    for await(const row of legacy.rows){
     if(storage.getItem(row.key)===row.value){
      storage.removeItem(row.key);
      if(storage.getItem(row.key)===row.value)throw new Error('Legacy data cleanup could not be verified; protected backup retained.');
     }
    }
   }
   if(pointer.legacyBackupId){
    const updated={...pointer,legacyBackupId:null},updatedRaw=JSON.stringify(updated);
    storage.setItem(POINTER_KEY,updatedRaw);
    if(storage.getItem(POINTER_KEY)!==updatedRaw)throw new Error('Protected migration cleanup checkpoint could not be verified.');
    await backupStore.removeBackup({backupId:pointer.legacyBackupId});
   }
   await backupStore.removeBackup({backupId:pointer.backupId});
   storage.removeItem(POINTER_KEY);
   if(storage.getItem(POINTER_KEY)!==null)throw new Error('Protected migration pointer cleanup could not be verified.');
   return true;
  }
  return Object.freeze({hasLegacyData,writeSnapshot,verifySnapshot,restoreSnapshot,recoverPending,complete,readPointer:()=>parsePointer(storage)?.pointer||null});
 }
 const api=Object.freeze({createSQLiteProtectedMigration,POINTER_KEY});
 root.CollectorSQLiteProtectedMigration=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
