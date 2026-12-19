'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createController,MAX_TEXT_CHARS}=require('./proposal-speech');

function fixture({captureActive=false,language='en-GB',voices=[{lang:'en-GB',name:'English'}],available=true}={}){
 const calls=[],states=[],utterances=[];
 class FakeUtterance{
  constructor(text){this.text=text;utterances.push(this)}
 }
 const synthesis=available?{
  getVoices(){return voices},
  cancel(){calls.push('cancel')},
  speak(utterance){calls.push('speak');calls.push(utterance)}
 }:null;
 const controller=createController({
  synthesis,Utterance:available?FakeUtterance:null,
  getLanguage:()=>language,isCaptureActive:()=>captureActive,
  onState:(state,detail)=>states.push({state,detail})
 });
 return {controller,calls,states,utterances};
}

test('speech readback is opt-in and uses the selected language voice',()=>{
 const x=fixture();
 assert.equal(x.controller.supported,true);
 assert.equal(x.calls.length,0,'creating a controller must never speak automatically');
 const result=x.controller.speak('  Collector  a pregătit propunerea.  ');
 assert.deepEqual(result,{ok:true,truncated:false,language:'en-GB'});
 assert.equal(x.calls.filter(call=>call==='speak').length,1);
 const utterance=x.utterances[0];
 assert.equal(utterance.text,'Collector a pregătit propunerea.');
 assert.equal(utterance.lang,'en-GB');
 assert.equal(utterance.voice.name,'English');
 assert.equal(utterance.rate,1);
 assert.equal(x.controller.isSpeaking(),true);
 utterance.onstart();
 assert.equal(x.states.at(-1).state,'speaking');
 utterance.onend();
 assert.equal(x.controller.isSpeaking(),false);
 assert.equal(x.states.at(-1).state,'ended');
});

test('speech readback refuses to overlap an active microphone capture',()=>{
 const x=fixture({captureActive:true});
 const result=x.controller.speak('Check B3.');
 assert.deepEqual(result,{ok:false,reason:'recording'});
 assert.equal(x.calls.includes('speak'),false);
 assert.equal(x.states.at(-1).state,'blocked-recording');
});

test('speech stop cancels playback and invalidates delayed callbacks',()=>{
 const x=fixture();
 x.controller.speak('Read this proposal.');
 const stale=x.utterances[0];
 assert.equal(x.controller.stop(),true);
 assert.equal(x.controller.isSpeaking(),false);
 assert.equal(x.calls.filter(call=>call==='cancel').length,2,'starting and stopping both cancel prior engine speech');
 stale.onend();
 assert.equal(x.states.at(-1).state,'idle','a stale end callback must not re-enable or overwrite the stopped state');
 assert.equal(x.controller.stop(),false);
});

test('unsupported engines and empty text fail without throwing or speaking',()=>{
 const missing=fixture({available:false});
 assert.deepEqual(missing.controller.speak('Hello'),{ok:false,reason:'unsupported'});
 assert.equal(missing.states.at(-1).state,'unsupported');
 const empty=fixture();
 assert.deepEqual(empty.controller.speak('   '),{ok:false,reason:'empty'});
 assert.equal(empty.calls.includes('speak'),false);
});

test('long readbacks are bounded and unsupported locale strings fall back safely',()=>{
 const x=fixture({language:'<script>'});
 const result=x.controller.speak('x'.repeat(MAX_TEXT_CHARS+20));
 assert.equal(result.ok,true);
 assert.equal(result.truncated,true);
 assert.equal(result.language,'ro-RO');
 assert.equal(x.utterances[0].text.length,MAX_TEXT_CHARS);
 assert.equal(x.utterances[0].text.endsWith('…'),true);
});

test('speech engine errors clear the active utterance and are reported',()=>{
 const x=fixture();
 x.controller.speak('Test');
 x.utterances[0].onerror({error:'not-allowed'});
 assert.equal(x.controller.isSpeaking(),false);
 assert.deepEqual(x.states.at(-1),{state:'error',detail:'not-allowed'});
});

test('a later readback invalidates completion callbacks from the previous proposal',()=>{
 const x=fixture();
 x.controller.speak('First');
 const previous=x.utterances[0];
 x.controller.speak('Second');
 previous.onend();
 assert.equal(x.controller.isSpeaking(),true);
 assert.equal(x.states.at(-1).state,'starting');
 assert.equal(x.utterances[1].text,'Second');
});
