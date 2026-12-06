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
test('pricing indică explicit fallback-ul legacy când nu există tarif per model',()=>{
 const rates=ratesForModel('unmapped',{OPENAI_INPUT_USD_PER_MILLION:'2',OPENAI_OUTPUT_USD_PER_MILLION:'10'});
 assert.equal(rates.source,'legacy_fallback');
 assert.equal(rates.inputUsdPerMillion,2);
});
test('pricing respinge JSON invalid și tarife negative',()=>{
 assert.throws(()=>ratesForModel('m',{OPENAI_MODEL_PRICING_JSON:'{' }));
 assert.throws(()=>ratesForModel('m',{OPENAI_MODEL_PRICING_JSON:JSON.stringify({m:{inputUsdPerMillion:-1,outputUsdPerMillion:1}})}));
});
test('plafonul global este convertit din RON în micro-USD',()=>{
 assert.equal(globalBudgetMicrousd({AI_GLOBAL_MONTHLY_BUDGET_RON:'200',AI_BUDGET_USD_TO_RON:'4'}),50_000_000);
 assert.throws(()=>globalBudgetMicrousd({AI_GLOBAL_MONTHLY_BUDGET_RON:'0'}));
});

test('modelul implicit gpt-6.2-sol folosește tariful standard publicat, nu fallback generic',()=>{
 const rates=ratesForModel('gpt-6.2-sol',{});
 assert.equal(rates.inputUsdPerMillion,2);
 assert.equal(rates.outputUsdPerMillion,10);
 assert.equal(rates.source,'official_builtin');
});
