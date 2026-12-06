'use strict';

function positiveRate(value,label){
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||n>100000)throw new TypeError('Tarif OpenAI invalid pentru '+label+'.');
  return n;
}
function loadPricing(env=process.env){
  let configured={};
  if(env.OPENAI_MODEL_PRICING_JSON){
    try{configured=JSON.parse(env.OPENAI_MODEL_PRICING_JSON)}catch{throw new TypeError('OPENAI_MODEL_PRICING_JSON trebuie să fie JSON valid.')}
    if(!configured||typeof configured!=='object'||Array.isArray(configured))throw new TypeError('OPENAI_MODEL_PRICING_JSON trebuie să fie un obiect indexat după model.');
  }
  return configured;
}
// Standard global API rates, USD per 1M tokens, checked against OpenAI published pricing on 2026-12-06.
const BUILTIN_STANDARD_PRICING=Object.freeze({
  'gpt-6.2-sol':Object.freeze({inputUsdPerMillion:2,outputUsdPerMillion:10}),
  'gpt-6.2-astra':Object.freeze({inputUsdPerMillion:8,outputUsdPerMillion:40}),
  'gpt-6.1-sol':Object.freeze({inputUsdPerMillion:2,outputUsdPerMillion:10}),
  'gpt-6-astra':Object.freeze({inputUsdPerMillion:10,outputUsdPerMillion:50}),
  'gpt-6.1-terra':Object.freeze({inputUsdPerMillion:0.5,outputUsdPerMillion:2.5}),
  'gpt-6-luna':Object.freeze({inputUsdPerMillion:0.05,outputUsdPerMillion:0.25})
});
function ratesForModel(model,env=process.env){
  if(typeof model!=='string'||!model.trim())throw new TypeError('Modelul OpenAI trebuie specificat explicit.');
  const configured=loadPricing(env),entry=configured[model];
  if(entry){
    return {model,inputUsdPerMillion:positiveRate(entry.inputUsdPerMillion,'input '+model),outputUsdPerMillion:positiveRate(entry.outputUsdPerMillion,'output '+model),source:'model_catalog'};
  }
  if(BUILTIN_STANDARD_PRICING[model])return {model,...BUILTIN_STANDARD_PRICING[model],source:'official_builtin'};
  throw new TypeError('Nu există tarif verificat pentru modelul OpenAI '+model+'. Configurează OPENAI_MODEL_PRICING_JSON înainte de a activa cererile billable.');
}
function estimateTextCostMicrousd({inputTokens,outputTokens,model,env=process.env}){
  if(!Number.isSafeInteger(inputTokens)||inputTokens<0||!Number.isSafeInteger(outputTokens)||outputTokens<0)throw new TypeError('Numărul de tokeni pentru estimarea costului este invalid.');
  const rate=ratesForModel(model,env);
  const cost=Math.ceil(inputTokens*rate.inputUsdPerMillion+outputTokens*rate.outputUsdPerMillion);
  if(!Number.isSafeInteger(cost))throw new RangeError('Costul estimat depășește limita numerică sigură.');
  return {costMicrousd:cost,rates:rate};
}
function globalBudgetMicrousd(env=process.env){
  const ron=Number(env.AI_GLOBAL_MONTHLY_BUDGET_RON??200);
  const fx=Number(env.AI_BUDGET_USD_TO_RON??4.5);
  if(!Number.isFinite(ron)||ron<=0||ron>10000000||!Number.isFinite(fx)||fx<=0||fx>1000)throw new TypeError('Configurația plafonului global AI este invalidă.');
  return Math.floor((ron/fx)*1_000_000);
}
module.exports={ratesForModel,estimateTextCostMicrousd,globalBudgetMicrousd};
