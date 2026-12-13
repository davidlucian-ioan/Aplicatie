'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {prepareSQLiteEncryption}=require('./sqlite-encryption-bootstrap');
const {createSQLiteStorageAdapter}=require('./storage-adapter');
const BACKUP_KEY='collector_sqlite_encryption_migration_backup_v1';
function mockStorage(initial={}){const map=new Map(Object.entries(initial));return {get length(){return map.size},key(i){return [...map.keys()][i]??null},getItem(k){return map.has(k)?map.get(k):null},setItem(k,v){map.set(k,String(v))},removeItem(k){map.delete(k)},dump(){return Object.fromEntries(map)}}}
function mockSQLite({exists=false,encrypted=false,secret=false,verifySecret=true,configEncryption=true,conversionSucceeds=true,verifyEncryption=true,failInsertKey=null}={}){
 const calls=[];let stored=secret,opened=false,dbEncrypted=encrypted,transactionSnapshot=null;const rows=new Map();
 return {calls,rows,sqlite:{
  async isDatabase(o){calls.push(['isDatabase',o]);return {result:exists}},
  async isDatabaseEncrypted(o){calls.push(['isDatabaseEncrypted',o]);return {result:verifyEncryption?dbEncrypted:false}},
  async isSecretStored(){calls.push(['isSecretStored']);return {result:stored}},
  async setEncryptionSecret(o){calls.push(['setEncryptionSecret',o]);stored=verifySecret},
  async isInConfigEncryption(){calls.push(['isInConfigEncryption']);return {result:configEncryption}},
  async isConnection(){return {result:opened}},
  async closeConnection(o){calls.push(['closeConnection',o]);opened=false},
  async createConnection(o){calls.push(['createConnection',o]);opened=true;if(o.mode==='secret')dbEncrypted=true;if(o.mode==='encryption'&&conversionSucceeds)dbEncrypted=true},
  async open(o){calls.push(['open',o]);opened=true},
  async execute(o){calls.push(['execute',o]);return {changes:{changes:0}}},
  async query(o){if(o.statement.includes('WHERE key')){const v=rows.get(o.values[0]);return {values:v===undefined?[]:[{value:v}]}}return {values:[...rows].map(([key,value])=>({key,value}))}},
  async run(o){calls.push(['run',o]);if(o.statement.startsWith('DELETE'))rows.clear();else if(o.statement.startsWith('INSERT')){const [k,v]=o.values||[];if(k===failInsertKey)throw Error('injected restore write failure');rows.set(k,v)}return {changes:{changes:1}}},
  async beginTransaction(o){calls.push(['beginTransaction',o]);transactionSnapshot=new Map(rows)},
  async commitTransaction(o){calls.push(['commitTransaction',o]);transactionSnapshot=null},
  async rollbackTransaction(o){calls.push(['rollbackTransaction',o]);if(transactionSnapshot){rows.clear();for(const [k,v] of transactionSnapshot)rows.set(k,v);transactionSnapshot=null}}
 }};
}
function fakeCrypto(){return {getRandomValues(bytes){for(let i=0;i<bytes.length;i++)bytes[i]=i;return bytes}}}
test('bootstrap pentru DB nou generează secret random, verifică secure store și selectează secret mode',async()=>{
 const m=mockSQLite({verifySecret:true});
 const state=await prepareSQLiteEncryption({sqlite:m.sqlite,cryptoImpl:fakeCrypto(),backupStorage:mockStorage()});
 assert.deepEqual(state,{encrypted:true,mode:'secret',state:'new-encrypted'});
 const secretCall=m.calls.find(c=>c[0]==='setEncryptionSecret');
 assert.equal(secretCall[1].passphrase.length,64);
 assert.notEqual(secretCall[1].passphrase,'collector');
 assert.ok(m.calls.some(c=>c[0]==='isSecretStored'));
});
test('DB nouă importă legacy localStorage în encrypted SQLite și păstrează backup până la Core validation',async()=>{
 const m=mockSQLite({verifySecret:true});
 const legacy=mockStorage({collector_mvp_v2:'snapshot-v7',collector_work_draft_v1:'draft',collector_cloud_opt_out:'1'});
 const state=await prepareSQLiteEncryption({sqlite:m.sqlite,cryptoImpl:fakeCrypto(),backupStorage:legacy});
 assert.deepEqual(state,{encrypted:true,mode:'secret',state:'new-encrypted-recovery'});
 assert.equal(m.rows.get('collector_mvp_v2'),'snapshot-v7');
 assert.equal(m.rows.get('collector_work_draft_v1'),'draft');
 assert.notEqual(legacy.getItem(BACKUP_KEY),null);
 const {completeSQLiteEncryptionMigration}=require('./sqlite-encryption-bootstrap');
 completeSQLiteEncryptionMigration({backupStorage:legacy,coreValidated:true});
 assert.equal(legacy.getItem('collector_mvp_v2'),null);
 assert.equal(legacy.getItem('collector_work_draft_v1'),null);
 assert.equal(legacy.getItem('collector_cloud_opt_out'),'1');
});
test('DB nouă nu se creează dacă verificarea stocării secretului eșuează',async()=>{
 const m=mockSQLite({verifySecret:false});
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,cryptoImpl:fakeCrypto(),backupStorage:mockStorage()}),/verification failed/);
 assert.equal(m.calls.some(c=>c[0]==='createConnection'),false);
});
test('DB criptată existentă se deschide doar cu secret secure store disponibil',async()=>{
 const m=mockSQLite({exists:true,encrypted:true,secret:true});
 const state=await prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:mockStorage()});
 assert.deepEqual(state,{encrypted:true,mode:'secret',state:'existing-encrypted'});
});
test('DB criptată cu secret lipsă intră în recovery fără mutații',async()=>{
 const m=mockSQLite({exists:true,encrypted:true,secret:false});
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:mockStorage()}),/secure key is missing/);
 assert.equal(m.calls.some(c=>c[0]==='createConnection'||c[0]==='setEncryptionSecret'),false);
});
test('migrarea plaintext face backup read-back, convertește și verifică toate KV rows',async()=>{
 const m=mockSQLite({exists:true,encrypted:false,secret:false});m.rows.set('collector_mvp_v2','{"schemaVersion":7}');m.rows.set('workDraft','draft');
 const backup=mockStorage();
 const state=await prepareSQLiteEncryption({sqlite:m.sqlite,cryptoImpl:fakeCrypto(),backupStorage:backup});
 assert.deepEqual(state,{encrypted:true,mode:'secret',state:'converted-existing'});
 assert.equal(m.rows.get('collector_mvp_v2'),'{"schemaVersion":7}');
 assert.equal(m.rows.get('workDraft'),'draft');
 assert.notEqual(backup.getItem(BACKUP_KEY),null,'backup must remain until Core replay validation');
 const {completeSQLiteEncryptionMigration}=require('./sqlite-encryption-bootstrap');
 assert.equal(completeSQLiteEncryptionMigration({backupStorage:backup,coreValidated:true}),true);
 assert.equal(backup.getItem(BACKUP_KEY),null);
 assert.ok(m.calls.some(c=>c[0]==='createConnection'&&c[1].mode==='encryption'));
 assert.ok(m.calls.some(c=>c[0]==='isDatabaseEncrypted'));
});
test('migrarea plaintext este blocată dacă backup verificat nu poate fi scris',async()=>{
 const m=mockSQLite({exists:true,encrypted:false,secret:false});
 const backup={getItem(){return null},setItem(){throw Error('quota')},removeItem(){}};
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,cryptoImpl:fakeCrypto(),backupStorage:backup}),/quota/);
 assert.equal(m.calls.some(c=>c[0]==='createConnection'&&c[1].mode==='encryption'),false);
});
test('migrarea păstrează backup la conversie eșuată',async()=>{
 const m=mockSQLite({exists:true,encrypted:false,secret:false,conversionSucceeds:false});m.rows.set('k','v');
 const backup=mockStorage();
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,cryptoImpl:fakeCrypto(),backupStorage:backup}),/did not produce an encrypted database/);
 const stored=JSON.parse(backup.getItem(BACKUP_KEY));
 assert.deepEqual(stored.entries,[{key:'k',value:'v'}]);
});
test('recuperarea unei migrări întrerupte restaurează snapshotul verificat în DB criptată',async()=>{
 const m=mockSQLite({exists:true,encrypted:true,secret:true});m.rows.set('partial','bad');
 const backup=mockStorage({[BACKUP_KEY]:JSON.stringify({version:1,database:'collector',phase:'prepared',createdAt:'x',entries:[{key:'good',value:'restored'}]})});
 const state=await prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:backup});
 assert.deepEqual(state,{encrypted:true,mode:'secret',state:'existing-encrypted-recovered'});
 assert.deepEqual([...m.rows],[['good','restored']]);
 assert.notEqual(backup.getItem(BACKUP_KEY),null,'recovery backup remains until Core validates');
 const {completeSQLiteEncryptionMigration}=require('./sqlite-encryption-bootstrap');
 assert.equal(completeSQLiteEncryptionMigration({backupStorage:backup,coreValidated:true}),true);
 assert.equal(backup.getItem(BACKUP_KEY),null);
});
test('bootstrap fail-closed dacă secure random nu este disponibil',async()=>{
 const m=mockSQLite();
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,cryptoImpl:null,backupStorage:mockStorage()}),/Secure random generator unavailable/);
 assert.equal(m.calls.some(c=>c[0]==='createConnection'),false);
});
test('adapterul requireEncryption creează DB encrypted și verifică encryption după open',async()=>{
 const m=mockSQLite({verifySecret:true});
 const bootstrap={prepareSQLiteEncryption:args=>prepareSQLiteEncryption({...args,cryptoImpl:fakeCrypto()})};
 const adapter=createSQLiteStorageAdapter({sqlite:m.sqlite,legacyStorage:mockStorage(),encryptionBootstrap:bootstrap,requireEncryption:true,protectedMigration:mockProtectedMigration()});
 await adapter.writeRaw('test','secure');
 const create=m.calls.find(c=>c[0]==='createConnection');
 assert.equal(create[1].encrypted,true);
 assert.equal(create[1].mode,'secret');
 assert.equal(await adapter.readRaw('test'),'secure');
 assert.equal(adapter.getEncryptionState().state,'new-encrypted');
 assert.ok(m.calls.some(c=>c[0]==='isDatabaseEncrypted'));
});
test('adapterul migrează plaintext în encrypted mode înainte să expună read/write',async()=>{
 const m=mockSQLite({exists:true,encrypted:false});m.rows.set('old','preserved');
 const legacy=mockStorage({collector_mvp_v1:'legacy-v6',collector_work_draft_v1:'draft',collector_cloud_opt_out:'1'});
 const migration=mockProtectedMigration({legacy:true});
 const adapter=createSQLiteStorageAdapter({sqlite:m.sqlite,legacyStorage:legacy,encryptionBootstrap:{prepareSQLiteEncryption:args=>prepareSQLiteEncryption({...args,cryptoImpl:fakeCrypto()})},requireEncryption:true,protectedMigration:migration});
 await adapter.initialize();
 assert.equal(adapter.getEncryptionState().state,'converted-existing-protected');
 assert.equal(await adapter.readRaw('old'),'preserved');
 assert.equal(await adapter.readRaw('collector_mvp_v1'),'legacy-v6');
 assert.equal(await adapter.readRaw('collector_work_draft_v1'),'draft');
 assert.ok(m.calls.some(c=>c[0]==='createConnection'&&c[1].mode==='encryption'));
 assert.ok(m.calls.some(c=>c[0]==='createConnection'&&c[1].mode==='secret'));
 assert.equal(legacy.getItem(BACKUP_KEY),null,'protected migration must not write a plaintext localStorage snapshot');
 assert.equal(await adapter.completeEncryptionMigration({coreValidated:true}),true);
 assert.equal(migration.completions,1);
 assert.equal(legacy.getItem('collector_mvp_v1'),'legacy-v6');
 assert.equal(legacy.getItem('collector_work_draft_v1'),'draft');
 assert.equal(legacy.getItem('collector_cloud_opt_out'),'1');
});
test('adapterul refuză acces dacă native config nu are encryption activ',async()=>{
 const m=mockSQLite({configEncryption:false});
 const adapter=createSQLiteStorageAdapter({sqlite:m.sqlite,legacyStorage:mockStorage(),encryptionBootstrap:{prepareSQLiteEncryption:args=>prepareSQLiteEncryption(args)},requireEncryption:true});
 await assert.rejects(adapter.initialize(),/disabled in Capacitor config/);
 assert.equal(m.calls.some(c=>c[0]==='createConnection'),false);
});
test('adapterul refuză DB dacă verificarea encryption post-open e falsă',async()=>{
 const m=mockSQLite({verifyEncryption:false});
 const adapter=createSQLiteStorageAdapter({sqlite:m.sqlite,legacyStorage:mockStorage(),encryptionBootstrap:{prepareSQLiteEncryption:args=>prepareSQLiteEncryption({...args,cryptoImpl:fakeCrypto()})},requireEncryption:true,protectedMigration:mockProtectedMigration()});
 await assert.rejects(adapter.initialize(),/did not produce an encrypted database|verification failed/);
});

test('auto adapter refuză web storage plaintext când encryption este obligatorie',()=>{
 const backing=mockStorage();
 assert.throws(()=>createSQLiteStorageAdapter({sqlite:null,legacyStorage:backing,requireEncryption:true}),/Pluginul Capacitor SQLite nu este disponibil/);
 const {createAutoStorageAdapter}=require('./storage-adapter');
 assert.throws(()=>createAutoStorageAdapter({capacitor:{isNativePlatform:()=>false},legacyStorage:backing,requireEncryption:true}),/unavailable on the web platform/);
});

test('backup corupt fail-closed înainte de accesul la DB',async()=>{
 const m=mockSQLite({exists:true,encrypted:true,secret:true});
 const backup=mockStorage({[BACKUP_KEY]:'{broken-json'});
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:backup}),/unreadable/);
 assert.equal(m.calls.some(c=>c[0]==='createConnection'),false,'must not open or mutate DB when backup cannot be parsed');
 assert.equal(backup.getItem(BACKUP_KEY),'{broken-json','corrupt recovery data must be preserved');
});
test('recovery restore failure rolls back SQLite rows and preserves verified backup',async()=>{
 const m=mockSQLite({exists:true,encrypted:true,secret:true,failInsertKey:'collector_b'});
 m.rows.set('collector_old','original');
 const entries=[{key:'collector_a',value:'snapshot-a'},{key:'collector_b',value:'snapshot-b'}];
 const raw=JSON.stringify({version:1,database:'collector',phase:'prepared',createdAt:'x',entries,legacyEntries:[]});
 const backup=mockStorage({[BACKUP_KEY]:raw});
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:backup}),/injected restore write failure/);
 assert.deepEqual([...m.rows],[['collector_old','original']],'transaction rollback must restore the pre-recovery rows');
 assert.equal(backup.getItem(BACKUP_KEY),raw,'verified backup must be retained after failed recovery');
 assert.ok(m.calls.some(call=>call[0]==='rollbackTransaction'));
});

test('recovery backup cu duplicate sau chei goale este respins fără acces la DB',async()=>{
 for(const entries of [
  [{key:'collector_a',value:'1'},{key:'collector_a',value:'2'}],
  [{key:'',value:'empty-key'}]
 ]){
  const m=mockSQLite({exists:true,encrypted:true,secret:true});
  const raw=JSON.stringify({version:1,database:'collector',phase:'prepared',createdAt:'x',entries});
  const backup=mockStorage({[BACKUP_KEY]:raw});
  await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:backup}),/invalid KV rows|duplicate KV keys/);
  assert.equal(m.calls.some(call=>call[0]==='createConnection'),false,'invalid recovery snapshot must block DB opening');
  assert.equal(backup.getItem(BACKUP_KEY),raw,'invalid snapshot remains intact for manual recovery');
 }
});

test('cleanup migrare nu șterge legacy keys modificate după snapshot',()=>{
 const {completeSQLiteEncryptionMigration}=require('./sqlite-encryption-bootstrap');
 const backup=mockStorage({
  collector_work_draft_v1:'old-draft',
  collector_mvp_v2:'snapshot-old',
  collector_cloud_opt_out:'1',
  [BACKUP_KEY]:JSON.stringify({version:1,database:'collector',phase:'prepared',createdAt:'x',entries:[],legacyEntries:[{key:'collector_work_draft_v1',value:'old-draft'},{key:'collector_mvp_v2',value:'snapshot-old'}]})
 });
 backup.setItem('collector_work_draft_v1','new-draft');
 assert.equal(completeSQLiteEncryptionMigration({backupStorage:backup,coreValidated:true}),true);
 assert.equal(backup.getItem('collector_work_draft_v1'),'new-draft','changed source key must survive cleanup');
 assert.equal(backup.getItem('collector_mvp_v2'),null,'unchanged captured key may be cleaned');
 assert.equal(backup.getItem('collector_cloud_opt_out'),'1','opt-out must never be migrated or deleted');
 assert.equal(backup.getItem(BACKUP_KEY),null);
});

test('migration cleanup fails closed if legacy key deletion is not verified and keeps the backup',()=>{
 const {completeSQLiteEncryptionMigration}=require('./sqlite-encryption-bootstrap');
 const backup=mockStorage({
  collector_mvp_v2:'captured',
  [BACKUP_KEY]:JSON.stringify({version:1,database:'collector',phase:'prepared',createdAt:'x',entries:[],legacyEntries:[{key:'collector_mvp_v2',value:'captured'}]})
 });
 const remove=backup.removeItem.bind(backup);
 backup.removeItem=key=>{if(key==='collector_mvp_v2')return;remove(key)};
 assert.throws(()=>completeSQLiteEncryptionMigration({backupStorage:backup,coreValidated:true}),/Legacy migration cleanup read-back failed/);
 assert.notEqual(backup.getItem(BACKUP_KEY),null,'backup must remain available for recovery');
});
test('migration cleanup fails closed if backup deletion is not verified',()=>{
 const {completeSQLiteEncryptionMigration}=require('./sqlite-encryption-bootstrap');
 const backup=mockStorage({[BACKUP_KEY]:JSON.stringify({version:1,database:'collector',phase:'prepared',createdAt:'x',entries:[],legacyEntries:[]})});
 const remove=backup.removeItem.bind(backup);
 backup.removeItem=key=>{if(key===BACKUP_KEY)return;remove(key)};
 assert.throws(()=>completeSQLiteEncryptionMigration({backupStorage:backup,coreValidated:true}),/backup cleanup read-back failed/);
 assert.notEqual(backup.getItem(BACKUP_KEY),null,'unverified backup deletion must never be treated as complete');
});

test('recovery backup must identify the Collector database and prepared phase',async()=>{
 const m=mockSQLite({exists:true,encrypted:true,secret:true});
 const raw=JSON.stringify({version:1,database:'other-app',phase:'prepared',createdAt:'x',entries:[{key:'collector_mvp_v2',value:'snapshot'}]});
 const backup=mockStorage({[BACKUP_KEY]:raw});
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:backup}),/recovery backup is invalid/);
 assert.equal(backup.getItem(BACKUP_KEY),raw,'foreign backup must be preserved unchanged');
 assert.equal(m.calls.some(c=>c[0]==='createConnection'),false,'invalid backup must block DB access');
});

test('cleanup migrare refuză ștergerea backupului înainte de validarea Core',()=>{
 const {completeSQLiteEncryptionMigration}=require('./sqlite-encryption-bootstrap');
 const backup=mockStorage({[BACKUP_KEY]:JSON.stringify({version:1,database:'collector',phase:'prepared',createdAt:'x',entries:[],legacyEntries:[]})});
 assert.throws(()=>completeSQLiteEncryptionMigration({backupStorage:backup}),/Core validation is required/);
 assert.notEqual(backup.getItem(BACKUP_KEY),null,'backup must survive until Core validation succeeds');
 assert.equal(completeSQLiteEncryptionMigration({backupStorage:backup,coreValidated:true}),true);
 assert.equal(backup.getItem(BACKUP_KEY),null);
});


function mockProtectedMigration({legacy=false,pending=false}={}){
 let hasPending=pending,writes=0,recoveries=0,completions=0;
 return {
  get writes(){return writes},get recoveries(){return recoveries},get completions(){return completions},
  hasLegacyData(){return legacy},
  readPointer(){return hasPending?{backupId:'collector-mig-test-0001',legacyBackupId:null}:null},
  async writeSnapshot(){writes++;hasPending=true;return {verified:true}},
  async recoverPending(){recoveries++;return {pending:hasPending,recovered:false,verified:true}},
  async complete({coreValidated=false}={}){if(!coreValidated)throw Error('Core validation is required');completions++;hasPending=false;return true}
 };
}

test('protected bootstrap converts plaintext DB using encrypted paginated snapshot, not localStorage payload',async()=>{
 const m=mockSQLite({exists:true,encrypted:false});
 m.rows.set('collector_old','database-value');
 const legacy=mockStorage({collector_legacy:'legacy-value',collector_cloud_opt_out:'1'});
 const migration=mockProtectedMigration({legacy:true});
 const state=await prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:legacy,cryptoImpl:fakeCrypto(),protectedMigration:migration});
 assert.equal(state.state,'converted-existing-protected');
 assert.equal(state.encrypted,true);
 assert.equal(migration.writes,1);
 assert.equal(migration.recoveries,1);
 assert.equal(legacy.getItem(BACKUP_KEY),null,'no plaintext JSON migration snapshot is written');
 assert.ok(m.calls.some(call=>call[0]==='createConnection'&&call[1].mode==='encryption'));
 assert.ok(m.calls.some(call=>call[0]==='createConnection'&&call[1].mode==='encryption'));
});

test('protected bootstrap creates new encrypted DB and migrates legacy-only rows through recovery',async()=>{
 const m=mockSQLite({exists:false,encrypted:false});
 const migration=mockProtectedMigration({legacy:true});
 const state=await prepareSQLiteEncryption({sqlite:m.sqlite,backupStorage:mockStorage({collector_legacy:'v'}),cryptoImpl:fakeCrypto(),protectedMigration:migration});
 assert.equal(state.state,'new-encrypted');
 assert.equal(migration.writes,1);
 assert.equal(migration.recoveries,1);
 assert.equal(m.calls.some(call=>call[0]==='createConnection'&&call[1].mode==='secret'),true);
});

test('protected bootstrap refuses migration when protected coordinator is unavailable',async()=>{
 const m=mockSQLite({exists:true,encrypted:false});
 await assert.rejects(prepareSQLiteEncryption({sqlite:m.sqlite,protectedMigration:null}),/Protected SQLite migration coordinator unavailable/);
 assert.equal(m.calls.some(call=>call[0]==='createConnection'),false);
});
