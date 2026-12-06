'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ratesForModel,estimateTextCostMicrousd,globalBudgetMicrousd}=require('./pricing');

test('pricing folosește tarifele configurate pentru modelul exact',()=>{
 const env={OPENAI_MODEL_PRICING_JSON:JSON.stringify({'gpt-test':{inputUsdPerMillion:0.4,outputUsdPerMillion:1.6}})};
 const result=estimateTextCostMicrousd({inputTokens:1000,outputTokens:500,model:'gpt-test',env});
 assert.equal(result.costMicrousd,1200);
 assert.equal(result.rates.source,'model_catalog');
});
test('pricing respinge modelele necunoscute în loc să folosească un tarif generic',()=>{
 assert.throws(()=>ratesForModel('unmapped',{}),/Nu există tarif verificat/);
 assert.throws(()=>ratesForModel('unmapped',{OPENAI_INPUT_USD_PER_MILLION:'2',OPENAI_OUTPUT_USD_PER_MILLION:'10'}),/Nu există tarif verificat/);
});
test('pricing respinge JSON invalid, tarife negative și intrări incomplete',()=>{
 assert.throws(()=>ratesForModel('m',{OPENAI_MODEL_PRICING_JSON:'{' }));
 assert.throws(()=>ratesForModel('m',{OPENAI_MODEL_PRICING_JSON:JSON.stringify({m:{inputUsdPerMillion:-1,outputUsdPerMillion:1}})}));
 assert.throws(()=>ratesForModel('m',{OPENAI_MODEL_PRICING_JSON:JSON.stringify({m:{inputUsdPerMillion:1}})}));
});
test('tarifele built-in corespund catalogului Standard publicat',()=>{
 const expected={
  'gpt-6.2-sol':[2,10],
  'gpt-6.2-astra':[8,40],
  'gpt-6.1-sol':[2,10],
  'gpt-6-astra':[10,50],
  'gpt-6.1-terra':[0.5,2.5],
  'gpt-6-luna':[0.05,0.25]
 };
 for(const [model,[input,output]] of Object.entries(expected)){
  const rates=ratesForModel(model,{});
  assert.equal(rates.inputUsdPerMillion,input,model+' input');
  assert.equal(rates.outputUsdPerMillion,output,model+' output');
  assert.equal(rates.source,'official_builtin');
 }
});
test('cost calculation rounds up to the nearest micro-USD',()=>{
 assert.equal(estimateTextCostMicrousd({inputTokens:1,outputTokens:1,model:'gpt-6.2-sol',env:{}}).costMicrousd,12);
});
test('plafonul global este convertit din RON în micro-USD',()=>{
 assert.equal(globalBudgetMicrousd({AI_GLOBAL_MONTHLY_BUDGET_RON:'200',AI_BUDGET_USD_TO_RON:'4'}),50_000_000);
 assert.throws(()=>globalBudgetMicrousd({AI_GLOBAL_MONTHLY_BUDGET_RON:'0'}));
});
