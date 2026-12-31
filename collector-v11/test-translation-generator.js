'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {validateBatch,placeholders}=require('./scripts/translate-catalog');
const {translateBatch}=require('./scripts/translate-catalog');

test('translation generator requires all source keys and preserves placeholders',()=>{
 const source={'Hello {name}':'Hello {name}','Count %d':'Count %d'};
 assert.deepEqual(validateBatch(source,{'Hello {name}':'Hola {name}','Count %d':'Cantidad %d'}),{'Hello {name}':'Hola {name}','Count %d':'Cantidad %d'});
 assert.deepEqual(placeholders('Hi {name}\n%d'),['\n','%d','{name}']);
 assert.throws(()=>validateBatch(source,{'Hello {name}':'Hola {name}'}),/incomplete/);
 assert.throws(()=>validateBatch(source,{'Hello {name}':'Hola','Count %d':'Cantidad %d'}),/Placeholder mismatch/);
});
test('translation generator retries only transient 429s and reports billing errors safely',async()=>{
 let calls=0;
 const fake=async()=>{calls++;if(calls===1)return {ok:false,status:429,headers:{get:()=> '0'},json:async()=>({error:{code:'rate_limit_exceeded',message:'slow down'}})};return {ok:true,status:200,headers:{get:()=>null},json:async()=>({output:[{type:'message',content:[{type:'output_text',text:'{"Hello":"Hola"}'}]}]})}};
 assert.deepEqual(await translateBatch('secret-test-key','es',{Hello:'Hello'},fake),{Hello:'Hola'});
 assert.equal(calls,2);
 const billing=async()=>({ok:false,status:429,headers:{get:()=>null},json:async()=>({error:{code:'credit_balance_exhausted',message:'No credits'}})});
 await assert.rejects(translateBatch('secret-test-key','es',{Hello:'Hello'},billing),/credit_balance_exhausted/);
});
test('translation generator splits incomplete batches and completes every key',async()=>{
 let calls=0;
 const fake=async(_url,options)=>{calls++;const req=JSON.parse(options.body);const raw=req.input[1].content.split('\n').slice(1).join('\n');const source=JSON.parse(raw);const keys=Object.keys(source);const included=calls===1?keys.slice(0,1):keys;const output=Object.fromEntries(included.map(key=>[key,'Übersetzt '+key]));return {ok:true,status:200,headers:{get:()=>null},json:async()=>({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(output)}]}]})}};
 const result=await translateBatch('secret-test-key','de',{one:'one',two:'two'},fake);
 assert.deepEqual(Object.keys(result),['one','two']);
 assert.equal(calls,3);
});
test('generated locale file supplies every English catalog key in all five locales',()=>{
 const child=spawnSync(process.execPath,['-e',"require('./translated-catalogs.js');const i=require('./i18n');console.log(JSON.stringify(i.supportedLanguages.slice(2).map(l=>i.translationCoverage(l))))"],{cwd:__dirname,encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);
 const reports=JSON.parse(child.stdout.trim());
 for(const report of reports){assert.equal(report.translated,report.total,report.language);assert.equal(report.missing.length,0,report.language)}
});
