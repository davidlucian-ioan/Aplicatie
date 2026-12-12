'use strict';

const TIERS=Object.freeze(['small','medium','large']);
function csvSet(value){
 return new Set(String(value||'').split(',').map(item=>item.trim()).filter(Boolean));
}
function resolveRevenueCatProduct(productId,env={}){
 const id=typeof productId==='string'?productId.trim():'';
 if(!id)return {allowed:false,planTier:null,reason:'missing_product_id'};
 const matches=TIERS.filter(tier=>csvSet(env['REVENUECAT_'+tier.toUpperCase()+'_PRODUCT_IDS']).has(id));
 if(matches.length>1)throw new Error('RevenueCat product is assigned to multiple Collector tiers.');
 if(matches.length===1)return {allowed:true,planTier:matches[0],legacy:false};
 const legacy=csvSet(env.REVENUECAT_PRO_PRODUCT_IDS);
 return legacy.has(id)?{allowed:true,planTier:null,legacy:true}:{allowed:false,planTier:null,reason:'product_not_allowlisted'};
}
function budgetMicrousd(value){
 const amount=Number(value);
 if(!Number.isFinite(amount)||amount<=0||amount*1_000_000>Number.MAX_SAFE_INTEGER)return 0;
 return Math.floor(amount*1_000_000);
}
function configuredTierBudgets(env={}){
 return Object.freeze({
  small:budgetMicrousd(env.AI_MONTHLY_BUDGET_USD_SMALL),
  medium:budgetMicrousd(env.AI_MONTHLY_BUDGET_USD_MEDIUM),
  large:budgetMicrousd(env.AI_MONTHLY_BUDGET_USD_LARGE)
 });
}
function planBudgetConfigured(planTier,env={}){
 if(TIERS.includes(planTier))return configuredTierBudgets(env)[planTier]>0;
 return budgetMicrousd(env.AI_MONTHLY_BUDGET_USD===undefined?1:env.AI_MONTHLY_BUDGET_USD)>0;
}
module.exports={TIERS,resolveRevenueCatProduct,budgetMicrousd,configuredTierBudgets,planBudgetConfigured};
