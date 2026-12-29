'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {runDeviceAcceptance}=require('./device-acceptance');
const NativeRecorder=require('./native-audio-recorder');
const {createNativeStore}=require('./audio-store');
const Backup=require('./sqlite-protected-backup');
const Migration=require('./sqlite-protected-migration');

function fixture(){
 const values=new Map(),files=new Map(),secureValues=new Map(),databases=new Map(),notifications=new Map();
 const storage={
  async readRaw(key){return values.get(key)??null},
  async writeRaw(key,value){values.set(key,String(value));return true},
  async removeRaw(key){values.delete(key);return true}
 };
 const filesystem={
  async mkdir(){},
  async writeFile({path,data}){files.set(path,String(data))},
  async readFile({path}){if(!files.has(path))throw new Error('File does not exist: '+path);return {data:files.get(path)}},
  async getUri({path}){return {uri:'file:///app/'+path}},
  async copy({from,to}){files.set(to,'mock-recording-aac-data')},
  async stat({path}){if(!files.has(path))throw new Error('File does not exist: '+path);return {size:Buffer.byteLength(files.get(path))}},
  async deleteFile({path}){if(!files.delete(path))throw new Error('File does not exist: '+path)},
  async readdir({path}){const prefix=path+'/';return {files:[...files.keys()].filter(name=>name.startsWith(prefix)).map(name=>({name:name.slice(prefix.length),type:'file'}))}},
  async rmdir({path}){for(const name of [...files.keys()])if(name.startsWith(path+'/'))files.delete(name)}
 };
 const secureStorage={
  async getItem(key){return secureValues.get(key)??null},
  async setItem(key,value){secureValues.set(key,String(value))},
  async removeItem(key){secureValues.delete(key)}
 };
 const sqlite={
  async createConnection({database}){databases.set(database,{rows:new Map(),transaction:null});return {result:true}},
  async open(){return {result:true}},
  async execute({database,statements}){
   const db=databases.get(database);if(!db)throw new Error('database missing');
   if(/DROP TABLE/i.test(statements))db.rows.clear();
   return {changes:{changes:0}};
  },
  async run({database,statement,values=[],transaction=true}){
   const db=databases.get(database);if(!db)throw new Error('database missing');
   if(db.transaction&&transaction!==false)throw new Error('Failed in beginTransactionAlready in transaction');
   if(statement.startsWith('DELETE FROM'))db.rows.clear();
   else if(statement.includes('INSERT'))db.rows.set(String(values[0]),String(values[1]));
   return {changes:{changes:1}};
  },
  async query({database,statement,values=[]}){
   const db=databases.get(database);if(!db)throw new Error('database missing');
   let rows=[...db.rows].map(([key,value])=>({key,value})).sort((a,b)=>a.key.localeCompare(b.key));
   if(statement.includes('WHERE key > ?'))rows=rows.filter(row=>row.key>values[0]);
   if(statement.includes('LIMIT ?'))rows=rows.slice(0,values[values.length-1]);
   return {values:rows};
  },
  async beginTransaction({database}){const db=databases.get(database);db.transaction=new Map(db.rows)},
  async commitTransaction({database}){databases.get(database).transaction=null},
  async rollbackTransaction({database}){const db=databases.get(database);db.rows=new Map(db.transaction||[]);db.transaction=null},
  async closeConnection(){return {result:true}},
  async deleteDatabase({database}){databases.delete(database);return {result:true}}
 };
 const deliveredNotifications=new Map(),notificationListeners=new Set(),removedDeliveredIds=[];
 const localNotifications={
  async checkPermissions(){return {display:'granted'}},
  async requestPermissions(){return {display:'granted'}},
  async schedule({notifications:items}){
   for(const item of items){notifications.set(item.id,item);for(const listener of notificationListeners)listener(item)}
  },
  async getPending(){return {notifications:[...notifications.values()]}},
  async getDeliveredNotifications(){
   for(const [id,item] of notifications)deliveredNotifications.set(id,item);
   return {notifications:[...deliveredNotifications.values()]}
  },
  async removeDeliveredNotifications(){throw new Error('Legacy removal requires a notification tag and must not be used by the acceptance check')},
  async removeDeliveredNotificationsById({ids}){removedDeliveredIds.push(...ids);for(const id of ids)deliveredNotifications.delete(id)},
  async addListener(_event,listener){notificationListeners.add(listener);return {remove:async()=>notificationListeners.delete(listener)}},
  async cancel({notifications:items}){for(const item of items)notifications.delete(item.id)}
 };
 let recording=false;
 const audioPlugin={
  async checkPermissions(){return {recordAudio:'granted'}},
  async requestPermissions(){return {recordAudio:'granted'}},
  async startRecording(){recording=true},
  async pauseRecording(){},
  async resumeRecording(){},
  async stopRecording(){recording=false;return {uri:'file:///cache/capture.aac',duration:1600}},
  async cancelRecording(){recording=false}
 };
 const capacitor={isNativePlatform:()=>true,getPlatform:()=>'android',convertFileSrc:uri=>'capacitor://localhost/'+uri,Plugins:{
  CapacitorSQLite:sqlite,Filesystem:filesystem,LocalNotifications:localNotifications,CapacitorAudioRecorder:audioPlugin
 }};
 const secureAdapter={getItem:key=>secureStorage.getItem(key),setItem:(key,value)=>secureStorage.setItem(key,value),removeItem:key=>secureStorage.removeItem(key)};
 const legacyStore={async list(){return []},async get(){return null},async remove(){return true}};
 const audioStore=createNativeStore({filesystem,storage,legacyStore});
 NativeRecorder.configure({capacitor,plugin:audioPlugin,filesystem,storage});
 const root={
  crypto:webcrypto,btoa:value=>Buffer.from(value,'binary').toString('base64'),atob:value=>Buffer.from(value,'base64').toString('binary'),
  Capacitor:capacitor,CollectorStorage:storage,CollectorNativeAudioRecorder:NativeRecorder,CollectorAudioStore:audioStore,
  CollectorAuthBundle:{createSecureStorageAdapter:()=>secureAdapter},
  CollectorProtectedSQLiteBackup:Backup,CollectorSQLiteProtectedMigration:Migration
 };
 return {root,values,files,secureValues,databases,notifications,deliveredNotifications,removedDeliveredIds,notificationListeners,audioStore,filesystem,storage,secureStorage,sqlite};
}

test('device acceptance runner exercises native storage, files, secure keys, reminders, audio and SQLite recovery',async()=>{
 const x=fixture();await x.audioStore.initialize();
 const report=await runDeviceAcceptance({environment:x.root,delay:async()=>{}});
 assert.equal(report.platform,'android');
 assert.equal(report.failed,0,JSON.stringify(report.results.filter(item=>item.status==='FAIL')));
 assert.equal(report.passed,7);
 const notificationResult=report.results.find(item=>item.name.startsWith('Notificări native'));
 assert.equal(notificationResult?.detail?.delivered,true,'notification test must verify that the synthetic notification was actually delivered');
 assert.equal(notificationResult?.detail?.foregroundEventReceived,true,'notification test must verify foreground event delivery in the native fixture');
 assert.deepEqual(x.removedDeliveredIds,[notificationResult?.detail?.notificationId],'delivered test notification must be removed by id without relying on an optional Android notification tag');
 assert.deepEqual(report.results.map(item=>item.name),[
  'Platformă și pluginuri native',
  'SQLite nativ — scriere, citire și ștergere verificată',
  'Filesystem app-private — scriere, citire și ștergere',
  'SecureStorage — ciclu de viață cheie',
  'Notificări native — livrare efectivă, verificare și cleanup',
  'Recorder AAC — captură, persistență, readback și ștergere',
  'SQLite temporar — migrare și recovery tranzacțional cu date sintetice'
 ]);
 assert.equal(x.notifications.size,0,'test notification must be cancelled');
 assert.equal(x.deliveredNotifications.size,0,'delivered test notification must be removed from the notification center');
 assert.equal(x.notificationListeners.size,0,'temporary native notification listener must be removed after the test');
 assert.equal(x.databases.size,0,'scratch SQLite database must be deleted');
 assert.equal(x.secureValues.size,0,'all synthetic SecureStorage values must be removed');
 assert.equal([...x.files.keys()].some(path=>path.startsWith('collector-device-acceptance/')),false,'Filesystem probe file must be deleted');
 assert.equal([...x.files.keys()].some(path=>path.endsWith('.aac')),false,'synthetic audio file must be deleted');
});

test('device acceptance continues independent checks and reports microphone denial',async()=>{
 const x=fixture();
 x.root.Capacitor.Plugins.CapacitorAudioRecorder.checkPermissions=async()=>({recordAudio:'denied'});
 x.root.Capacitor.Plugins.CapacitorAudioRecorder.requestPermissions=async()=>({recordAudio:'denied'});
 await x.audioStore.initialize();
 const report=await runDeviceAcceptance({environment:x.root,delay:async()=>{}});
 assert.equal(report.failed,1);
 assert.equal(report.results.find(item=>item.name.startsWith('Recorder AAC')).status,'FAIL');
 assert.equal(report.results.at(-1).status,'PASS','SQLite acceptance must run even when microphone permission is denied');
 assert.equal(x.notifications.size,0);
 assert.equal(x.deliveredNotifications.size,0);
 assert.equal(x.notificationListeners.size,0);
 assert.equal(x.databases.size,0);
});
