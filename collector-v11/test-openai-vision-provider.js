'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {OpenAIVisionProvider,VISION_SCHEMA}=require('./ai/provider-openai-vision');
const responsePayload={status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({summary:'Plantă cu frunze verzi.',observations:[{category:'condition',label:'frunze',value:'verzi',detail:'Nu se observă pete evidente.',confidence:.91}],keywords:['plantă'],uncertainty:[]})}]}],usage:{input_tokens:321,output_tokens:54}};
test('Vision provider trimite imaginele la Responses API fără stocare și parsează observații structurate',async()=>{
 let request=null;
 const provider=new OpenAIVisionProvider({apiKey:'test-key',model:'vision-test',fetchImpl:async(url,options)=>{request={url,options};return {ok:true,json:async()=>responsePayload}}});
 const result=await provider.analyze({imageDataUrl:'data:image/jpeg;base64,aGVsbG8=',entity:{name:'Monstera',type:'plant'}});
 assert.equal(request.url,'https://api.openai.com/v1/responses');assert.equal(request.options.headers.Authorization,'Bearer test-key');
 const payload=JSON.parse(request.options.body);assert.equal(payload.model,'vision-test');assert.equal(payload.store,false);
 assert.equal(payload.input[0].content[1].type,'input_image');assert.equal(payload.input[0].content[1].detail,'high');
 assert.match(payload.input[0].content[0].text,/Monstera/);assert.deepEqual(payload.text.format.schema,VISION_SCHEMA);
 assert.equal(result.summary,'Plantă cu frunze verzi.');assert.equal(result.observations[0].confidence,.91);
 assert.deepEqual(result.keywords,['plantă']);assert.deepEqual(result.usage,{inputTokens:321,outputTokens:54});
});
test('Vision provider validează data URL înainte de apelul providerului',async()=>{
 let called=false;const provider=new OpenAIVisionProvider({apiKey:'x',fetchImpl:async()=>{called=true}});
 await assert.rejects(provider.analyze({imageDataUrl:'https://example.com/image.jpg'}),/data URL valid/);
 assert.equal(called,false);
});
test('Vision provider limitează numărul și lungimea observațiilor din răspuns',async()=>{
 const payload={status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({summary:'x'.repeat(2000),observations:Array.from({length:40},()=>({category:'other',label:'l'.repeat(200),value:'v'.repeat(400),detail:'d'.repeat(600),confidence:4})),keywords:Array.from({length:30},()=> 'k'.repeat(100)),uncertainty:Array.from({length:20},()=> 'u'.repeat(400))})}]}]};
 const provider=new OpenAIVisionProvider({apiKey:'x',fetchImpl:async()=>({ok:true,json:async()=>payload})});
 const result=await provider.analyze({imageDataUrl:'data:image/png;base64,YQ=='});
 assert.equal(result.summary.length,1500);assert.equal(result.observations.length,30);assert.equal(result.observations[0].label.length,120);
 assert.equal(result.observations[0].confidence,1);assert.equal(result.keywords.length,20);assert.equal(result.uncertainty.length,10);
});
test('Vision provider propagă erorile OpenAI și timeoutul',async()=>{
 const provider=new OpenAIVisionProvider({apiKey:'x',fetchImpl:async()=>({ok:false,status:429,json:async()=>({error:{message:'rate limit'}})})});
 await assert.rejects(provider.analyze({imageDataUrl:'data:image/webp;base64,YQ=='}),/rate limit/);
});
