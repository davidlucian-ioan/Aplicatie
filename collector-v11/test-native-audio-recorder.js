'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const NativeRecorder=require('./native-audio-recorder');

function fixture({permission='granted',request='granted'}={}){
 const calls=[],files=new Map(),storageValues=new Map();
 const storage={async readRaw(key){return storageValues.get(key)??null},async writeRaw(key,value){storageValues.set(key,String(value));return true},async removeRaw(key){storageValues.delete(key);return true}};
 const capacitor={isNativePlatform:()=>true,convertFileSrc:uri=>'capacitor://localhost/_capacitor_file_'+uri};
 const filesystem={
  async mkdir(value){calls.push(['mkdir',value])},
  async getUri(value){calls.push(['getUri',value]);return {uri:'file:///app/'+value.path}},
  async copy(value){calls.push(['copy',value]);files.set(value.to,Buffer.alloc(4096))},
  async stat(value){calls.push(['stat',value]);const file=files.get(value.path);if(!file)throw new Error('not found');return {size:file.length}},
  async deleteFile(value){calls.push(['deleteFile',value]);files.delete(value.path)}
 };
 const plugin={
  async checkPermissions(){calls.push(['checkPermissions']);return {recordAudio:permission}},
  async requestPermissions(){calls.push(['requestPermissions']);return {recordAudio:request}},
  async startRecording(value){calls.push(['startRecording',value])},
  async pauseRecording(){calls.push(['pauseRecording'])},
  async resumeRecording(){calls.push(['resumeRecording'])},
  async stopRecording(){calls.push(['stopRecording']);return {duration:2500,uri:'file:///cache/recording-note.aac'}},
  async cancelRecording(){calls.push(['cancelRecording'])}
 };
 NativeRecorder.configure({capacitor,plugin,filesystem,storage});
 return {calls,files,capacitor,filesystem,plugin,storageValues,storage};
}
test('native recorder accepts an existing app-private audio directory',async()=>{\n const x=fixture();\n x.filesystem.mkdir=async value=>{x.calls.push(['mkdir',value]);throw new Error("Directory at 'collector-audio/' already exists, cannot be overwritten.")};\n const session=await NativeRecorder.start({id:'existing-audio-directory'});\n assert.equal(session.filePath,'collector-audio/existing-audio-directory.aac');\n assert.ok(x.calls.some(call=>call[0]==='startRecording'));\n await NativeRecorder.cancel();\n});\n\ntest('native recorder requests mic permission and starts AAC in app-private storage',async()=>{
 const x=fixture({permission:'prompt'});
 const session=await NativeRecorder.start({id:'note-1'});
 assert.equal(session.filePath,'collector-audio/note-1.aac');
 assert.equal(session.filePath,'collector-audio/note-1.aac');
 assert.ok(x.calls.some(call=>call[0]==='requestPermissions'));
 const start=x.calls.find(call=>call[0]==='startRecording');
 assert.equal(start[1].format,'aac');assert.equal(start[1].uri,undefined);
 await NativeRecorder.cancel();
});
test('native recorder pauses, resumes and returns file metadata on stop',async()=>{
 const x=fixture();await NativeRecorder.start({id:'note-2'});
 await NativeRecorder.pause();await NativeRecorder.resume();
 const result=await NativeRecorder.stop();
 assert.equal(result.id,'note-2');assert.equal(result.durationMs,2500);assert.equal(result.size,4096);assert.equal(result.uri,'file:///app/collector-audio/note-2.aac');
 assert.equal(result.mimeType,'audio/aac');
 assert.ok(x.calls.some(call=>call[0]==='copy'&&call[1].from==='file:///cache/recording-note.aac'));
 assert.ok(x.calls.some(call=>call[0]==='deleteFile'&&call[1].path==='file:///cache/recording-note.aac'));
 assert.equal(NativeRecorder.toPlayableUrl(result.uri),x.capacitor.convertFileSrc(result.uri));
});
test('native recorder cancels and deletes partial audio',async()=>{
 const x=fixture();await NativeRecorder.start({id:'note-3'});
 assert.equal(await NativeRecorder.cancel(),true);
 assert.ok(x.calls.some(call=>call[0]==='cancelRecording'));
 assert.ok(x.calls.some(call=>call[0]==='deleteFile'));
 assert.equal(await NativeRecorder.cancel(),false);
});
test('native recorder refuses to start when microphone permission is denied',async()=>{
 fixture({permission:'denied',request:'denied'});
 await assert.rejects(NativeRecorder.start({id:'note-4'}),/Permisiunea pentru microfon nu a fost acordată/);
});

test('session checkpoint is persisted before native recording starts',async()=>{
 const x=fixture();await NativeRecorder.start({id:'checkpoint-1'});
 const pending=JSON.parse(x.storageValues.get('collector_audio_pending_session_v1'));
 assert.equal(pending.id,'checkpoint-1');assert.ok(pending.startedAt>0);
 assert.ok(x.calls.some(call=>call[0]==='startRecording'));
});
test('interrupted session is restored and can be recovered after recorder reinitialization',async()=>{
 const x=fixture();await NativeRecorder.start({id:'interrupted-1'});
 const saved=x.storageValues.get('collector_audio_pending_session_v1');
 NativeRecorder.configure({capacitor:x.capacitor,plugin:x.plugin,filesystem:x.filesystem,storage:x.storage});
 x.storageValues.set('collector_audio_pending_session_v1',saved);
 await NativeRecorder.initialize();
 const pending=await NativeRecorder.getPending();assert.equal(pending.id,'interrupted-1');
 const result=await NativeRecorder.stop();
 assert.equal(result.id,'interrupted-1');assert.equal(result.recovered,true);
 assert.match(result.warning,/Sesiunea întreruptă/);
 await NativeRecorder.complete(result.id);
 assert.equal(await NativeRecorder.getPending(),null);
});
test('failed recovery keeps checkpoint for another attempt',async()=>{
 const x=fixture();await NativeRecorder.start({id:'retry-recovery'});
 x.plugin.stopRecording=async()=>{throw new Error('native session unavailable')};
 await assert.rejects(NativeRecorder.stop(),/native session unavailable/);
 assert.equal((await NativeRecorder.getPending()).id,'retry-recovery');
});

test('recovery prefers an already copied app-private audio file after metadata failure',async()=>{
 const x=fixture();const session=await NativeRecorder.start({id:'already-copied'});
 x.files.set(session.filePath,Buffer.from('saved-audio'));
 const stopCallsBefore=x.calls.filter(call=>call[0]==='stopRecording').length;
 const result=await NativeRecorder.stop();
 assert.equal(result.filePath,session.filePath);assert.equal(result.size,11);
 assert.equal(x.calls.filter(call=>call[0]==='stopRecording').length,stopCallsBefore);
 assert.equal(x.files.has(session.filePath),true);
 await NativeRecorder.complete(result.id);
});

test('interrupted native audio can be discarded with its private file and checkpoint',async()=>{
 const x=fixture();const session=await NativeRecorder.start({id:'discard-interrupted'});
 x.files.set(session.filePath,Buffer.from('partial-audio'));
 const saved=x.storageValues.get('collector_audio_pending_session_v1');
 NativeRecorder.configure({capacitor:x.capacitor,plugin:x.plugin,filesystem:x.filesystem,storage:x.storage});
 x.storageValues.set('collector_audio_pending_session_v1',saved);
 await NativeRecorder.initialize();
 assert.equal(await NativeRecorder.discardPending(),true);
 assert.equal(await NativeRecorder.getPending(),null);
 assert.equal(x.files.has(session.filePath),false);
});
test('malformed pending checkpoint path is rejected and preserved before filesystem access',async()=>{
 const values=new Map([['collector_audio_pending_session_v1',JSON.stringify({id:'rec-1',filePath:'collector-audio/../secret.aac',startedAt:Date.now(),format:'aac'})]]);
 const calls=[];
 const storage={async readRaw(k){return values.get(k)||null},async writeRaw(k,v){values.set(k,v)},async removeRaw(k){values.delete(k)}};
 const filesystem={async mkdir(){calls.push('mkdir')},async stat(){calls.push('stat');throw Error('not found')},async deleteFile(){calls.push('delete')}};
 const plugin={async checkPermissions(){return {recordAudio:'granted'}},async requestPermissions(){return {recordAudio:'granted'}}};
 const capacitor={isNativePlatform(){return true}};
 const recorder=require('./native-audio-recorder');
 recorder.configure({capacitor,plugin,filesystem,storage});
 await assert.rejects(recorder.initialize(),/cale nepermisă/);
 assert.deepEqual(calls,[],'invalid checkpoint must not touch filesystem');
 assert.ok(values.has('collector_audio_pending_session_v1'),'checkpoint remains for inspection/recovery');
});

test('native audio refuses to discard an active recording',async()=>{
 const x=fixture();const session=await NativeRecorder.start({id:'active-do-not-delete'});
 await assert.rejects(NativeRecorder.discardPending(),/Oprește și salvează/);
 assert.equal((await NativeRecorder.getPending()).id,session.id);
});


test('native recorder refuses to overwrite a pending session before initialize recovery runs',async()=>{
 const x=fixture();await NativeRecorder.start({id:'pending-protected'});
 NativeRecorder.configure({capacitor:x.capacitor,plugin:x.plugin,filesystem:x.filesystem,storage:x.storage});
 await assert.rejects(NativeRecorder.start({id:'new-session'}),/necesită recuperare sau eliminare/);
 assert.equal(JSON.parse(x.storageValues.get('collector_audio_pending_session_v1')).id,'pending-protected');
 assert.equal(x.calls.filter(call=>call[0]==='startRecording').length,1);
});

test('native recorder verifies pending checkpoint writes before starting microphone capture',async()=>{
 const x=fixture();
 x.storage.readRaw=async()=>null;
 await assert.rejects(NativeRecorder.start({id:'readback-fails'}),/Verificarea checkpointului audio după scriere/);
 assert.equal(x.calls.some(call=>call[0]==='startRecording'),false);
 assert.equal(x.storageValues.has('collector_audio_pending_session_v1'),true);
});

test('native recorder verifies pending checkpoint removal before reporting completion',async()=>{
 const x=fixture();await NativeRecorder.start({id:'clear-verify'});
 x.storage.removeRaw=async()=>true;
 await assert.rejects(NativeRecorder.complete('clear-verify'),/a rămas în stocare/);
 assert.equal((await NativeRecorder.getPending()).id,'clear-verify');
});


test('native recorder refuses microphone capture when storage rejects the pending checkpoint',async()=>{
 const x=fixture();x.storage.writeRaw=async()=>false;
 await assert.rejects(NativeRecorder.start({id:'unacknowledged-write'}),/nu a confirmat checkpointul/);
 assert.equal(x.calls.some(call=>call[0]==='startRecording'),false);
});

test('native recorder keeps the pending session when storage refuses checkpoint removal',async()=>{
 const x=fixture();await NativeRecorder.start({id:'unacknowledged-remove'});
 x.storage.removeRaw=async()=>false;
 await assert.rejects(NativeRecorder.complete('unacknowledged-remove'),/nu a confirmat ștergerea checkpointului/);
 assert.equal((await NativeRecorder.getPending()).id,'unacknowledged-remove');
});


test('native recorder retains a recoverable checkpoint when cancelling cannot delete the partial file',async()=>{
 const x=fixture();const session=await NativeRecorder.start({id:'cancel-delete-fails'});
 let fail=true;
 x.filesystem.deleteFile=async value=>{x.calls.push(['deleteFile',value]);if(fail){fail=false;throw new Error('storage busy')}x.files.delete(value.path)};
 await assert.rejects(NativeRecorder.cancel(),/fișierul audio parțial nu a putut fi șters/);
 assert.equal((await NativeRecorder.getPending()).id,session.id);
 assert.equal(x.storageValues.has('collector_audio_pending_session_v1'),true);
 assert.equal(await NativeRecorder.discardPending(),true);
 assert.equal(await NativeRecorder.getPending(),null);
});
