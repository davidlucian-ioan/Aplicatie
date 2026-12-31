'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const I18n=require('../i18n');

const LANGUAGES={es:'Spanish',fr:'French',de:'German',it:'Italian',pt:'Portuguese'};
const MODEL=process.env.COLLECTOR_TRANSLATION_MODEL||'gpt-4.1-mini';
const BATCH_SIZE=45;
function placeholders(value){return [...String(value).matchAll(/\{[\w.-]+\}|%\d*\$?[sdif]|\n/g)].map(match=>match[0]).sort()}
function validateBatch(source,translated){
 const expected=Object.keys(source),actual=Object.keys(translated||{});
 if(expected.length!==actual.length||expected.some(key=>typeof translated[key]!=='string'||!translated[key].trim()))throw new Error('Translation batch is incomplete or contains non-string values.');
 for(const key of expected)if(JSON.stringify(placeholders(source[key]))!==JSON.stringify(placeholders(translated[key])))throw new Error('Placeholder mismatch for source key: '+key);
 return translated;
}
function responseText(body){for(const item of body.output||[])if(item.type==='message')for(const part of item.content||[])if(part.type==='output_text')return part.text;throw new Error('Translation response contained no output text.');}
async function translateBatch(apiKey,language,entries,fetchImpl=fetch){
 const options={method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},signal:AbortSignal.timeout(120000),body:JSON.stringify({model:MODEL,text:{format:{type:'json_object'}},input:[{role:'system',content:`Translate every value in the JSON object into natural ${LANGUAGES[language]} for a mobile collection-management app. Keep keys byte-for-byte unchanged. Preserve placeholders, numbers, product names, HTML, and line breaks. Return only a JSON object with exactly the same keys. Do not translate proper names Collector, Core, Stripe, OpenAI, or AI.`},{role:'user',content:'Translate this JSON object:\n'+JSON.stringify(entries)}]})};
 let response,body;
 for(let attempt=0;attempt<5;attempt++){
  response=await fetchImpl('https://api.openai.com/v1/responses',options);body=await response.json().catch(()=>({}));if(response.ok)break;
  const error=body.error||{},code=String(error.code||'');
  if(response.status!==429||!['rate_limit_exceeded','slow_down'].includes(code)||attempt===4){const detail=String(error.message||'No detail returned.').replaceAll(apiKey,'[redacted]').replace(/\s+/g,' ').slice(0,300);throw new Error(`Translation API HTTP ${response.status}${code?' ('+code+')':''}: ${detail}`)}
  const retryMs=Number(response.headers.get('retry-after-ms'));const retrySeconds=Number(response.headers.get('retry-after'));await new Promise(resolve=>setTimeout(resolve,Number.isFinite(retryMs)&&retryMs>0?Math.min(retryMs,60000):Number.isFinite(retrySeconds)&&retrySeconds>0?Math.min(retrySeconds*1000,60000):Math.min(1000*2**attempt,30000)));
 }
 try{return validateBatch(entries,JSON.parse(responseText(body)))}catch(error){
  const pairs=Object.entries(entries);if(pairs.length<2)throw error;
  const middle=Math.ceil(pairs.length/2);const left=Object.fromEntries(pairs.slice(0,middle));const right=Object.fromEntries(pairs.slice(middle));
  process.stdout.write(`Retrying incomplete ${language} batch as ${Object.keys(left).length}+${Object.keys(right).length}.\n`);
  return {...await translateBatch(apiKey,language,left,fetchImpl),...await translateBatch(apiKey,language,right,fetchImpl)};
 }
}
async function main(){
 const apiKey=process.env.OPENAI_API_KEY;if(!apiKey)throw new Error('Set OPENAI_API_KEY locally before generating translations. The key is never written to disk.');
 const source=I18n.exportCatalog('en'),languages={};const entries=Object.entries(source);const cachePath=path.join(__dirname,'..','.translation-cache.json');let cache={};try{cache=JSON.parse(await fs.readFile(cachePath,'utf8'))}catch{}
 for(const language of Object.keys(LANGUAGES)){
  const catalog=cache[language]&&typeof cache[language]==='object'?cache[language]:{};
  for(let offset=0;offset<entries.length;offset+=BATCH_SIZE){const batch=Object.fromEntries(entries.slice(offset,offset+BATCH_SIZE));const missing=Object.fromEntries(Object.entries(batch).filter(([key])=>typeof catalog[key]!=='string'||!catalog[key].trim()));if(Object.keys(missing).length)Object.assign(catalog,await translateBatch(apiKey,language,missing));cache[language]=catalog;await fs.writeFile(cachePath,JSON.stringify(cache),'utf8');process.stdout.write(`${language}: ${Object.keys(catalog).length}/${entries.length}\n`)}
  languages[language]=catalog;
 }
 const out=path.join(__dirname,'..','translated-catalogs.js');
 await fs.writeFile(out,`(function(root){'use strict';root.CollectorGeneratedLocales=${JSON.stringify(languages)};})(typeof window!=='undefined'?window:globalThis);\n`,'utf8');
 await fs.rm(cachePath,{force:true});
 process.stdout.write('Generated and validated all five locale catalogs.\n');
}
if(require.main===module)main().catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1});
module.exports={placeholders,validateBatch,translateBatch};
