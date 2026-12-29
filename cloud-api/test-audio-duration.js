'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {probeAudioDurationSeconds}=require('./audio-duration');

test('ffprobe duration is parsed from the server-side temporary audio file',async()=>{
 let call;
 const seconds=await probeAudioDurationSeconds(Buffer.from('audio'),'audio/webm',{
  execFileImpl:async(binary,args,options)=>{
   call={binary,args,options};
   return {stdout:'42.75\n',stderr:''};
  }
 });
 assert.equal(seconds,42.75);
 assert.equal(call.binary,'ffprobe');
 assert.ok(call.args.some(value=>String(value).endsWith('.webm')));
 assert.equal(call.options.timeout,10_000);
});
test('duration probe rejects malformed and unsupported audio before returning a duration',async()=>{
 await assert.rejects(()=>probeAudioDurationSeconds(Buffer.from('audio'),'text/plain'),{status:415});
 await assert.rejects(()=>probeAudioDurationSeconds(Buffer.from('audio'),'audio/webm',{
  execFileImpl:async()=>({stdout:'N/A',stderr:''})
 }),{status:422});
 await assert.rejects(()=>probeAudioDurationSeconds(Buffer.from('audio'),'audio/webm',{
  execFileImpl:async()=>{throw new Error('ffprobe unavailable')}
 }),{status:422});
});
