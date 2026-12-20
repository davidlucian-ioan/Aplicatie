'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {TIERS,resolveRevenueCatProduct,budgetMicrousd,configuredTierBudgets,planBudgetConfigured}=require('./plan-catalog');

test('RevenueCat products map only through exact tier allowlists',()=>{
 const env={REVENUECAT_SMALL_PRODUCT_IDS:'collector_small_monthly,collector_small_yearly',
  REVENUECAT_MEDIUM_PRODUCT_IDS:'collector_medium_monthly',REVENUECAT_LARGE_PRODUCT_IDS:'collector_large_monthly'};
 assert.deepEqual(TIERS,['small','medium','large']);
 assert.deepEqual(resolveRevenueCatProduct('collector_small_yearly',env),{allowed:true,planTier:'small',legacy:false});
 assert.deepEqual(resolveRevenueCatProduct('collector_medium_monthly',env),{allowed:true,planTier:'medium',legacy:false});
 assert.deepEqual(resolveRevenueCatProduct('collector_large_monthly',env),{allowed:true,planTier:'large',legacy:false});
 assert.equal(resolveRevenueCatProduct('unknown',env).allowed,false);
});
test('legacy Pro allowlist remains explicit and does not infer a paid tier',()=>{
 assert.deepEqual(resolveRevenueCatProduct('collector_pro_monthly',{REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly'}),
  {allowed:true,planTier:null,legacy:true});
 assert.equal(resolveRevenueCatProduct('collector_pro_monthly',{}).allowed,false);
});
test('duplicate product-to-tier mapping fails closed',()=>{
 assert.throws(()=>resolveRevenueCatProduct('same',{REVENUECAT_SMALL_PRODUCT_IDS:'same',REVENUECAT_LARGE_PRODUCT_IDS:'same'}),/multiple Collector tiers/);
});
test('tier quota budgets are cost allowances and unset/invalid values remain disabled',()=>{
 assert.deepEqual(configuredTierBudgets({AI_MONTHLY_BUDGET_USD_SMALL:'0.75',AI_MONTHLY_BUDGET_USD_MEDIUM:'2.5',AI_MONTHLY_BUDGET_USD_LARGE:'10'}),{
  small:750000,medium:2500000,large:10000000
 });
 assert.deepEqual(configuredTierBudgets({AI_MONTHLY_BUDGET_USD_SMALL:'-1',AI_MONTHLY_BUDGET_USD_MEDIUM:'not-a-number'}),{
  small:0,medium:0,large:0
 });
 assert.equal(planBudgetConfigured('small',{AI_MONTHLY_BUDGET_USD_SMALL:'0.75'}),true);
 assert.equal(planBudgetConfigured('large',{}),false);
 assert.equal(planBudgetConfigured(null,{}),true); // legacy Pro fallback retained only for explicitly allowlisted legacy products
 assert.equal(budgetMicrousd('9007199255'),0);
});
