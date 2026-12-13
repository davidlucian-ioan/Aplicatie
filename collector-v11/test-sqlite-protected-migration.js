'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {createProtectedSQLiteBackupStore}=require('./sqlite-protected-backup');
const {createSQLiteProtectedMigration,POINTER_KEY}=require('./sqlite-protected-migration');

function makeStorage(seed={}){
 const values=new Map(Object.entries(seed));
 return {values,get length(){return values.size},key(i){return [...values.keys()][i]??null},getItem(k){return values.has(k)?values.get(k):null},setItem(k,v){values.set(k,String(v))},removeItem(k){values.delete(k)}};
}
function makeFilesystem(){
 const files=new Map();return {files,async mkdir(){},async writeFile({path,data}){files.set(path,String(data))},async readFile({path}){if(!files.has(path))throw Error('missing file '+path);return {data:files.get(path)}},async readdir({path}){return {files:[...files.keys()].filter(k=>k.startsWith(path+'/')).map(k=>({name:k.slice(path.length+1)}))}},async deleteFile({path}){files.delete(path)},async rmdir({path}){for(const key of [...files.keys()])if(key.startsWith(path+'/'))files.delete(key)}};
}
function makeSecureStorage(){
 const values=new Map();return {values,async getItem(k){return values.get(k)??null},async setItem(k,v){values.set(k,String(v))},async removeItem(k){values.delete(k)}};
}
function makeSQLite(seed=[],{failInsertKey=null,transactions=true}={}){
 const rows=new Map(seed.map(row=>[row.key,row.value]));let before=null;
 const calls=[];
 const sqlite={
  rows,calls,
  async query({statement,values=[]}){
   calls.push(['query',statement,values]);
   let result=[...rows].map(([key,value])=>({key,value})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
   if(statement.includes('WHERE key > ?'))result=result.filter(row=>row.key>values[0]);
   const limit=values[values.length-1];if(statement.includes('LIMIT ?'))result=result.slice(0,limit);
   return {values:result};
  },
  async run({statement,values=[]}){
   calls.push(['run',statement,values]);
   if(statement.startsWith('DELETE')){rows.clear();return {changes:{changes:1}}}
   if(failInsertKey&&values[0]===failInsertKey)throw Error('injected protected restore failure');
   rows.set(values[0],values[1]);return {changes:{changes:1}};
  }
 };
 if(transactions){
  sqlite.beginTransaction=async()=>{before=new Map(rows);calls.push(['begin'])};
  sqlite.commitTransaction=async()=>{before=null;calls.push(['commit'])};
  sqlite.rollbackTransaction=async()=>{rows.clear();for(const [k,v] of before||[])rows.set(k,v);before=null;calls.push(['rollback'])};
 }
 return sqlite;
}
function makeCoordinator({sqlite,storage,pageSize=2}={}){
 const fs=makeFilesystem(),secure=makeSecureStorage();
 const backupStore=createProtectedSQLiteBackupStore({filesystem:fs,secureStorage:secure,cryptoImpl:webcrypto,chunkBytes:1024});
 const coordinator=createSQLiteProtectedMigration({sqlite,backupStore,storage,cryptoImpl:webcrypto,pageSize});
 return {coordinator,fs,secure,backupStore};
}

test('creates encrypted paginated snapshot, merges legacy values and gives SQLite precedence',async()=>{
 const sqlite=makeSQLite([
  {key:'collector_A','value':'db-uppercase'},
  {key:'collector_b','value':'db-wins'},
  {key:'collector_z','value':'db-last'},
  {key:'plain','value':'not-collector'}
 ]);
 const storage=makeStorage({collector_b:'legacy-loses',collector_c:'legacy-only',collector_d:'legacy-only-2',collector_cloud_opt_out:'1',unrelated:'x'});
 const {coordinator,fs,backupStore}=makeCoordinator({sqlite,storage,pageSize:2});
 const result=await coordinator.writeSnapshot();
 assert.equal(result.verified,true);assert.ok(result.totalRows>=5);
 const pointer=coordinator.readPointer();assert.equal(pointer.backupId,result.backupId);assert.ok(pointer.legacyBackupId);
 const snapshot=await backupStore.readSnapshot({backupId:result.backupId});const restored=[];for await(const row of snapshot.rows)restored.push(row);
 assert.equal(restored.length,6);assert.equal(restored.find(row=>row.key==='collector_b').value,'db-wins');assert.equal(restored.find(row=>row.key==='collector_c').value,'legacy-only');
 assert.ok([...fs.files.values()].every(value=>!value.includes('legacy-only')));
 assert.ok(sqlite.calls.filter(call=>call[0]==='query').length>=2,'database rows are read in multiple bounded keyset pages');
});

test('restore is transactional and a failed insert rolls back the original rows',async()=>{
 const source=makeSQLite([{key:'collector_old',value:'old'}]);
 const storage=makeStorage({collector_new:'new-a',collector_z:'new-z'});
 const target=makeSQLite([{key:'collector_existing',value:'must-survive'}],{failInsertKey:'collector_z'});
 // Use the same backup store instance that owns the committed encrypted files and key.
 const fs=makeFilesystem(),secure=makeSecureStorage();
 const sharedStore=createProtectedSQLiteBackupStore({filesystem:fs,secureStorage:secure,cryptoImpl:webcrypto,chunkBytes:1024});
 const snapshotStorage=makeStorage();
 const sourceCoordinator=createSQLiteProtectedMigration({sqlite:source,backupStore:sharedStore,storage,cryptoImpl:webcrypto,pageSize:1});
 const sharedBackup=await sourceCoordinator.writeSnapshot();
 const restoreCoordinator=createSQLiteProtectedMigration({sqlite:target,backupStore:sharedStore,storage,cryptoImpl:webcrypto,pageSize:1});
 await assert.rejects(restoreCoordinator.restoreSnapshot(sharedBackup.backupId),/injected protected restore failure/);
 assert.deepEqual([...target.rows],[['collector_existing','must-survive']]);
 assert.ok(target.calls.some(call=>call[0]==='rollback'));
 assert.ok(restoreCoordinator.readPointer());
});

test('recovers interrupted database changes from the authenticated protected snapshot',async()=>{
 const sqlite=makeSQLite([{key:'collector_old',value:'old'}]);
 const storage=makeStorage({collector_new:'new'});
 const {coordinator}=makeCoordinator({sqlite,storage,pageSize:1});
 const backup=await coordinator.writeSnapshot();
 sqlite.rows.clear();sqlite.rows.set('collector_partial','bad');
 const result=await coordinator.recoverPending();
 assert.equal(result.recovered,true);assert.equal(result.verified,true);
 assert.deepEqual([...sqlite.rows],[['collector_new','new'],['collector_old','old']]);
});

test('cleanup removes only unchanged legacy values and preserves backup until Core validation',async()=>{
 const sqlite=makeSQLite([{key:'collector_db',value:'db'}]);
 const storage=makeStorage({collector_old:'captured',collector_changed:'old',collector_cloud_opt_out:'1',unrelated:'x'});
 const {coordinator,fs,secure}=makeCoordinator({sqlite,storage,pageSize:1});
 const backup=await coordinator.writeSnapshot();
 storage.setItem('collector_changed','new-value');
 await assert.rejects(coordinator.complete(),/Core validation/);
 assert.ok(coordinator.readPointer());assert.ok(fs.files.size>0);
 sqlite.rows.set('collector_db','core-normalized-value');
 assert.equal(await coordinator.complete({coreValidated:true}),true);
 assert.equal(storage.getItem('collector_old'),null);
 assert.equal(storage.getItem('collector_changed'),'new-value');
 assert.equal(storage.getItem('collector_cloud_opt_out'),'1');
 assert.equal(storage.getItem('unrelated'),'x');
 assert.equal(storage.getItem(POINTER_KEY),null);
 assert.equal(fs.files.size,0);assert.equal(secure.values.size,0);
 assert.equal(backup.verified,true);
});

test('refuses to start over a corrupt pointer and fails closed without transaction APIs',async()=>{
 const storage=makeStorage({[POINTER_KEY]:'{bad'});
 const sqlite=makeSQLite();
 const {coordinator}=makeCoordinator({sqlite,storage});
 await assert.rejects(coordinator.writeSnapshot(),/pointer is unreadable/);
 const noTx=makeSQLite([], {transactions:false});
 const otherStorage=makeStorage({collector_a:'a'});
 const other=makeCoordinator({sqlite:noTx,storage:otherStorage}).coordinator;
 const backup=await other.writeSnapshot();
 await assert.rejects(other.restoreSnapshot(backup.backupId),/transaction APIs/);
});


test('refuses conversion when an older plaintext migration snapshot remains',async()=>{
 const legacyBackupKey='collector_sqlite_encryption_migration_backup_v1';
 const raw=JSON.stringify({version:1,database:'collector',phase:'prepared',entries:[{key:'collector_old',value:'recover-me'}]});
 const storage=makeStorage({[legacyBackupKey]:raw});
 const sqlite=makeSQLite();
 const {coordinator,fs}=makeCoordinator({sqlite,storage});
 assert.equal(coordinator.hasLegacyData(),true);
 await assert.rejects(coordinator.writeSnapshot(),/legacy plaintext SQLite migration backup exists/);
 assert.equal(storage.getItem(legacyBackupKey),raw);
 assert.equal(fs.files.size,0);
});
