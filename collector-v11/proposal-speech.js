(function(root){
 'use strict';
 const MAX_TEXT_CHARS=2400;
 function createController(options={}){
  const synthesis=Object.prototype.hasOwnProperty.call(options,'synthesis')?options.synthesis:root.speechSynthesis;
  const Utterance=Object.prototype.hasOwnProperty.call(options,'Utterance')?options.Utterance:root.SpeechSynthesisUtterance;
  const getLanguage=typeof options.getLanguage==='function'?options.getLanguage:()=>root.CollectorI18n?.speechLanguage?.()||root.document?.documentElement?.lang||'ro-RO';
  const isCaptureActive=typeof options.isCaptureActive==='function'?options.isCaptureActive:()=>false;
  const onState=typeof options.onState==='function'?options.onState:()=>{};
  const supported=!!synthesis&&typeof synthesis.speak==='function'&&typeof synthesis.cancel==='function'&&typeof Utterance==='function';
  let generation=0,current=null;
  function notify(state,detail){try{onState(state,detail)}catch(_){}}
  function stop(){
   generation++;
   const hadSpeech=!!current;
   current=null;
   try{synthesis?.cancel?.()}catch(error){notify('error',error)}
   notify('idle');
   return hadSpeech;
  }
  function speak(value){
   const text=String(value??'').replace(/\\s+/g,' ').trim();
   if(!text)return {ok:false,reason:'empty'};
   if(!supported){notify('unsupported');return {ok:false,reason:'unsupported'}}
   let recording=false;
   try{recording=isCaptureActive()===true}catch(error){notify('error',error);return {ok:false,reason:'capture-state-error',error}}
   if(recording){notify('blocked-recording');return {ok:false,reason:'recording'}}
   generation++;
   const requestId=generation;
   try{
    synthesis.cancel();
    const utterance=new Utterance(text.length>MAX_TEXT_CHARS?text.slice(0,MAX_TEXT_CHARS-1).trimEnd()+'…':text);
    const language=String(getLanguage()||'ro-RO').trim();
    utterance.lang=/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(language)?language:'ro-RO';
    utterance.rate=1;
    utterance.pitch=1;
    utterance.volume=1;
    const voices=typeof synthesis.getVoices==='function'?synthesis.getVoices():[];
    const normalized=utterance.lang.toLowerCase();
    const base=normalized.split('-')[0];
    const voice=voices.find(item=>String(item.lang||'').toLowerCase()===normalized)||
     voices.find(item=>String(item.lang||'').toLowerCase().split('-')[0]===base);
    if(voice)utterance.voice=voice;
    utterance.onstart=()=>{if(requestId===generation)notify('speaking')};
    utterance.onend=()=>{if(requestId===generation){current=null;notify('ended')}};
    utterance.onerror=event=>{if(requestId===generation){current=null;notify('error',event?.error||'speech-error')}};
    current=utterance;
    notify('starting');
    synthesis.speak(utterance);
    return {ok:true,truncated:text.length>MAX_TEXT_CHARS,language:utterance.lang};
   }catch(error){
    if(requestId===generation)current=null;
    notify('error',error);
    return {ok:false,reason:'error',error};
   }
  }
  return Object.freeze({supported,speak,stop,isSpeaking:()=>!!current});
 }
 const api=Object.freeze({createController,MAX_TEXT_CHARS});
 root.CollectorProposalSpeech=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
