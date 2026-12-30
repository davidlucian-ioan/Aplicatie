(function(root){
  'use strict';
  function apiBase(){return String(root.CollectorConfig?.apiBaseUrl||'').trim().replace(/\/+$/,'')}
  function apiUrl(path){return apiBase()+path}
  function isNative(){return typeof root.Capacitor?.isNativePlatform==='function'&&root.Capacitor.isNativePlatform()}
  async function accessToken(){return await root.CollectorAuth?.getAccessToken?.()||null}
  async function authHeaders(){
    if(!isNative())return {};
    const token=await accessToken();
    return token?{Authorization:'Bearer '+token}:null;
  }
  async function status(){
    if(isNative()&&!apiBase())return {provider:'openai',configured:false,unavailable:true,model:null,error:'Backend-ul cloud Collector nu este încă configurat.'};
    const auth=await authHeaders();
    if(!auth)return {provider:'openai',configured:false,unauthenticated:true,model:null,error:'Autentificarea cloud nu este configurată.'};
    const response=await fetch(apiUrl('/api/ai/status'),{headers:{Accept:'application/json',...auth}});
    if(response.status===401&&isNative())return {provider:'openai',configured:false,unauthenticated:true,model:null};
    const body=await response.json();
    if(!response.ok)throw new Error(body.error||'Nu pot verifica providerul AI.');
    return body;
  }
  async function interpret(text,context){
    if(isNative()&&!apiBase())throw new Error('AI cloud nu este configurat pentru această versiune a aplicației.');
    const auth=await authHeaders();
    if(!auth)throw new Error('Autentificarea cloud nu este configurată pentru această versiune.');
    const response=await fetch(apiUrl('/api/ai/interpret'),{
      method:'POST',
      headers:{'Content-Type':'application/json',Accept:'application/json',...auth},
      body:JSON.stringify({text,context})
    });
    const body=await response.json().catch(()=>({}));
    if(response.status===401&&isNative())throw new Error('Sesiunea cloud a expirat. Reconectează-te pentru a folosi AI.');
    if(!response.ok)throw new Error(body.error||'Cererea AI a eșuat.');
    return body;
  }
  async function transcribe(blob){
    if(isNative()&&!apiBase())throw new Error('AI cloud nu este configurat pentru transcriere.');
    if(!(blob instanceof Blob)||!blob.size)throw new Error('Înregistrarea audio este goală sau indisponibilă.');
    if(blob.size>25*1024*1024)throw new Error('Înregistrarea depășește limita de 25 MB pentru transcriere.');
    const auth=await authHeaders();if(!auth)throw new Error('Autentificarea cloud nu este configurată.');
    const type=blob.type||'audio/webm',controller=new AbortController(),timer=setTimeout(()=>controller.abort(),70_000);
    let response;
    const locale=root.CollectorI18n?.speechLanguage?.();
    try{response=await fetch(apiUrl('/api/ai/transcribe'),{method:'POST',headers:{'Content-Type':type,Accept:'application/json',...(locale?{'X-Collector-Locale':locale}:{}),...auth},body:blob,signal:controller.signal})}
    catch(error){if(error?.name==='AbortError')throw new Error('Transcrierea a depășit timpul de așteptare. Înregistrarea originală este păstrată; verifică starea înainte de a relua cererea.');throw error}
    finally{clearTimeout(timer)}
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(body.error||'Transcrierea audio a eșuat.');
    if(typeof body.text!=='string'||!body.text.trim())throw new Error('Transcrierea nu a returnat text.');
    return body;
  }
  async function analyzePhoto(blob,entity){
    if(isNative()&&!apiBase())throw new Error('AI cloud nu este configurat pentru analiza fotografiilor.');
    if(!(blob instanceof Blob)||!blob.size)throw new Error('Fotografia nu este disponibilă local.');
    if(blob.size>8*1024*1024)throw new Error('Fotografia depășește limita de 8 MB pentru Vision.');
    const auth=await authHeaders();if(!auth)throw new Error('Autentificarea cloud nu este configurată.');
    const imageDataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Nu pot citi fotografia locală.'));reader.readAsDataURL(blob)});
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),75_000);let response;
    try{response=await fetch(apiUrl('/api/ai/vision'),{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',...auth},body:JSON.stringify({imageDataUrl,locale:root.CollectorI18n?.locale()||'ro-RO',entity:{name:String(entity?.name||'').slice(0,120),type:String(entity?.type||'').slice(0,80)}}),signal:controller.signal})}
    catch(error){if(error?.name==='AbortError')throw new Error('Analiza fotografiei a depășit timpul de așteptare. Fotografia locală rămâne păstrată.');throw error}
    finally{clearTimeout(timer)}
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(body.error||'Analiza fotografiei a eșuat.');
    if(!body.analysis||typeof body.analysis.summary!=='string')throw new Error('Răspuns Vision invalid.');
    return body;
  }
  async function comparePhotos(beforeBlob,afterBlob,entity){
    for(const blob of [beforeBlob,afterBlob])if(!(blob instanceof Blob)||!blob.size||blob.size>8*1024*1024)throw new Error('Fiecare fotografie trebuie să fie disponibilă și sub 8 MB.');
    const auth=await authHeaders();if(!auth)throw new Error('Autentificarea cloud nu este configurată.');
    const toDataUrl=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Nu pot citi fotografia.'));reader.readAsDataURL(blob)});
    const [beforeDataUrl,afterDataUrl]=await Promise.all([toDataUrl(beforeBlob),toDataUrl(afterBlob)]);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90_000);
    let response;try{response=await fetch(apiUrl('/api/ai/vision/compare'),{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',...auth},body:JSON.stringify({beforeDataUrl,afterDataUrl,locale:root.CollectorI18n?.locale()||'ro-RO',entity:{name:String(entity?.name||'').slice(0,120),type:String(entity?.type||'').slice(0,80)}}),signal:controller.signal})}catch(error){if(error?.name==='AbortError')throw Error('Comparația a expirat; fotografiile rămân salvate local.');throw error}finally{clearTimeout(timer)}
    const body=await response.json().catch(()=>({}));if(!response.ok)throw Error(body.error||'Comparația fotografiilor a eșuat.');if(!body.comparison||typeof body.comparison.summary!=='string')throw Error('Răspuns comparație invalid.');return body;
  }
  root.CollectorOpenAIProvider={status,interpret,transcribe,analyzePhoto,comparePhotos};
})(typeof window!=='undefined'?window:globalThis);
