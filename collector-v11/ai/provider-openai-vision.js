'use strict';

const VISION_SCHEMA={
 type:'object',additionalProperties:false,
 properties:{
  summary:{type:'string'},
  observations:{type:'array',items:{type:'object',additionalProperties:false,properties:{
   category:{type:'string',enum:['identification','condition','growth','change','text','scene','object','other']},
   label:{type:'string'},value:{type:'string'},detail:{type:'string'},
   confidence:{type:'number'}
  },required:['category','label','value','detail','confidence']}},
  keywords:{type:'array',items:{type:'string'}},
  uncertainty:{type:'array',items:{type:'string'}}
 },required:['summary','observations','keywords','uncertainty']
};
function extractOutputText(body){
 if(typeof body?.output_text==='string'&&body.output_text.trim())return body.output_text;
 for(const item of body?.output||[])for(const content of item?.content||[])if(content?.type==='output_text'&&content.text)return content.text;
 throw new Error('Răspunsul OpenAI Vision nu conține text structurat.');
}
class OpenAIVisionProvider{
 constructor({apiKey=process.env.OPENAI_API_KEY,model=process.env.OPENAI_VISION_MODEL||process.env.OPENAI_MODEL||'gpt-6.2-sol',fetchImpl=globalThis.fetch,timeoutMs=45000}={}){
  if(!apiKey)throw new Error('OPENAI_API_KEY nu este configurată pe server.');
  if(typeof fetchImpl!=='function')throw new TypeError('Fetch API indisponibil.');
  this.apiKey=apiKey;this.model=model;this.fetch=fetchImpl;this.timeoutMs=timeoutMs;
 }
 async analyze({imageDataUrl,entity={}}){
  if(typeof imageDataUrl!=='string'||!/^data:image\/(jpeg|png|webp|gif);base64,/i.test(imageDataUrl))throw new TypeError('Imaginea trebuie să fie un data URL valid JPEG, PNG, WebP sau GIF.');
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),this.timeoutMs);
  try{
   const response=await this.fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+this.apiKey,'Content-Type':'application/json'},signal:controller.signal,
    body:JSON.stringify({model:this.model,store:false,max_output_tokens:1200,
     instructions:'Analizează imaginea pentru Collector, o memorie personală structurată. Descrie numai elementele vizibile; nu inventa identități, cauze, diagnostic, date sau contexte. Distinge observația de interpretare și exprimă incertitudinea. Dacă imaginea conține text, transcrie numai textul vizibil relevant. Nu deduce atribute sensibile ale persoanelor. Pentru plante/obiecte/proiecte, notează semne vizibile, schimbări, stare și detalii utile pentru urmărire în timp. Răspunde în română.',
     input:[{role:'user',content:[{type:'input_text',text:'Analizează fotografia. Entitate asociată: '+String(entity.name||'nespecificată')+'; tip: '+String(entity.type||'nespecificat')+'. Returnează observații vizuale concise și structurate.'},{type:'input_image',image_url:imageDataUrl,detail:'high'}]}],
     text:{format:{type:'json_schema',name:'collector_vision_observation',strict:true,schema:VISION_SCHEMA}}})});
   const body=await response.json().catch(()=>({}));
   if(!response.ok){const err=new Error(body?.error?.message||'OpenAI Vision a răspuns cu HTTP '+response.status);err.status=response.status;err.code=body?.error?.code||'openai_vision_error';throw err}
   if(body.status&&body.status!=='completed')throw new Error('Răspuns Vision incomplet: '+body.status);
   const parsed=JSON.parse(extractOutputText(body));
   if(typeof parsed.summary!=='string'||!Array.isArray(parsed.observations))throw new Error('Structura Vision invalidă.');
   parsed.observations=parsed.observations.slice(0,30).map(o=>({category:o.category,label:String(o.label||'').slice(0,120),value:String(o.value||'').slice(0,300),detail:String(o.detail||'').slice(0,500),confidence:Math.max(0,Math.min(1,Number(o.confidence)||0))}));
   parsed.summary=parsed.summary.slice(0,1500);parsed.keywords=(parsed.keywords||[]).slice(0,20).map(x=>String(x).slice(0,80));parsed.uncertainty=(parsed.uncertainty||[]).slice(0,10).map(x=>String(x).slice(0,300));
   Object.defineProperty(parsed,'usage',{value:{inputTokens:Number(body.usage?.input_tokens)||0,outputTokens:Number(body.usage?.output_tokens)||0},enumerable:false});
   return parsed;
  }catch(error){if(error.name==='AbortError')throw new Error('Analiza fotografiei a depășit timpul de așteptare.');throw error}
  finally{clearTimeout(timeout)}
 }
}
module.exports={OpenAIVisionProvider,VISION_SCHEMA};
