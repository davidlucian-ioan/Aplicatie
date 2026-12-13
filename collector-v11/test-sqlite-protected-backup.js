'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {createProtectedSQLiteBackupStore}=require('./sqlite-protected-backup');
const ID='migration-test-0001';
function mockFilesystem({failManifest=false}={}){
 const files=new Map();return {files,
  async mkdir(){},
  async writeFile({path,data}){if(failManifest&&path.endsWith('/manifest.bin'))throw Error('simulated power loss');files.set(path,String(data))},
  async readFile({path}){if(!files.has(path))throw Error('File does not exist: '+path);return {data:files.get(path)}},
  async readdir({path}){const prefix=path+'/';return {files:[...files.keys()].filter(k=>k.startsWith(prefix)).map(k=>({name:k.slice(prefix.length)}))}},
  async deleteFile({path}){files.delete(path)},
  async rmdir({path}){for(const key of [...files.keys()])if(key.startsWith(path+'/'))files.delete(key)}
 };
}
function mockSecureStorage({failReadback=false}={}){
 const values=new Map();return {values,
  async getItem(key){return values.has(key)?values.get(key):null},
  async setItem(key,value){values.set(key,String(value));if(failReadback)values.set(key,'tampered-key')},
  async removeItem(key){values.delete(key)}
 };
}
function rows(count=20){return Array.from({length:count},(_,i)=>({key:'collector_record_'+i,value:'sensitive-value-'+i+'-'+('x'.repeat(180))}))}
async function collect(iterable){const out=[];for await(const item of iterable)out.push(item);return out}

test('protected backup encrypts bounded chunks and verifies the full snapshot on read-back',async()=>{
 const filesystem=mockFilesystem(),secureStorage=mockSecureStorage();
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto,chunkBytes:1024});
 const source=rows(24),result=await store.writeSnapshot({backupId:ID,rows:source});
 assert.equal(result.verified,true);assert.equal(result.encrypted,true);assert.equal(result.totalRows,24);assert.ok(result.chunkCount>1);
 for(const [path,data] of filesystem.files){assert.ok(path.endsWith('.bin'));assert.equal(data.includes('sensitive-value'),false);assert.equal(data.includes('collector_record_'),false)}
 const restored=await store.readSnapshot({backupId:ID});
 assert.equal(restored.manifest.totalRows,24);assert.deepEqual(await collect(restored.rows),source);
});

test('wrong secure key fails authenticated decryption and does not alter source files',async()=>{
 const filesystem=mockFilesystem(),secureStorage=mockSecureStorage();
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto});
 await store.writeSnapshot({backupId:ID,rows:rows(2)});
 const filesBefore=new Map(filesystem.files);secureStorage.values.set('collector-sqlite-backup:'+ID,'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
 await assert.rejects(store.readSnapshot({backupId:ID}),/authentication failed/);
 assert.deepEqual(filesystem.files,filesBefore);
});

test('modified encrypted chunk fails authentication',async()=>{
 const filesystem=mockFilesystem(),secureStorage=mockSecureStorage();
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto,chunkBytes:1024});
 await store.writeSnapshot({backupId:ID,rows:rows(8)});
 const chunk=[...filesystem.files.keys()].find(path=>path.endsWith('chunk-00000000.bin'));
 const value=filesystem.files.get(chunk),position=24,replacement=value[position]==='A'?'B':'A';
 filesystem.files.set(chunk,value.slice(0,position)+replacement+value.slice(position+1));
 const backup=await store.readSnapshot({backupId:ID});
 await assert.rejects(collect(backup.rows),/authentication failed/);
});

test('interrupted write before manifest commit is never exposed as a valid backup',async()=>{
 const filesystem=mockFilesystem({failManifest:true}),secureStorage=mockSecureStorage();
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto,chunkBytes:1024});
 await assert.rejects(store.writeSnapshot({backupId:ID,rows:rows(8)}),/simulated power loss/);
 assert.equal([...filesystem.files.keys()].some(path=>path.endsWith('/manifest.bin')),false);
 await assert.rejects(store.readSnapshot({backupId:ID}),/File does not exist/);
 assert.ok(filesystem.files.size>0,'uncommitted chunks remain available for diagnosis; source data is untouched');
});

test('secure-storage read-back failure prevents backup creation',async()=>{
 const filesystem=mockFilesystem(),secureStorage=mockSecureStorage({failReadback:true});
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto});
 await assert.rejects(store.writeSnapshot({backupId:ID,rows:rows(1)}),/read-back verification failed/);
 assert.equal(filesystem.files.size,0);
});

test('missing backup key fails closed without deleting encrypted backup files',async()=>{
 const filesystem=mockFilesystem(),secureStorage=mockSecureStorage();
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto});
 await store.writeSnapshot({backupId:ID,rows:rows(3)});
 secureStorage.values.clear();const before=new Map(filesystem.files);
 await assert.rejects(store.readSnapshot({backupId:ID}),/key is missing/);
 assert.deepEqual(filesystem.files,before);
});

test('backup cleanup removes private files and verifies secure-key removal',async()=>{
 const filesystem=mockFilesystem(),secureStorage=mockSecureStorage();
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto});
 await store.writeSnapshot({backupId:ID,rows:rows(3)});
 assert.equal(await store.removeBackup({backupId:ID}),true);
 assert.equal(filesystem.files.size,0);
 assert.equal(secureStorage.values.has('collector-sqlite-backup:'+ID),false);
});

test('invalid backup identifiers and incomplete native APIs are rejected',async()=>{
 assert.throws(()=>createProtectedSQLiteBackupStore({filesystem:{},secureStorage:{},cryptoImpl:webcrypto}),/Filesystem APIs are incomplete/);
 const filesystem=mockFilesystem(),secureStorage=mockSecureStorage();
 const store=createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl:webcrypto});
 await assert.rejects(store.readSnapshot({backupId:'../invalid'}),/Invalid SQLite backup identifier/);
});
