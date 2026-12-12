'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {SupabaseBillingService}=require('./billing-service');

test('Supabase billing RPC folosește service role numai server-side',async()=>{
 let call=null;
 const service=new SupabaseBillingService({supabaseUrl:'https://project.supabase.co/',serviceRoleKey:'server-secret',fetchImpl:async(url,options)=>{
  call={url,options};return {ok:true,json:async()=>({allowed:true})};
 }});
 const result=await service.reserve({userId:'user-uuid',requestId:'request-uuid',periodStart:'2026-11-01',periodEnd:'2026-12-01',budgetMicrousd:1000000,reserveMicrousd:20000,globalBudgetMicrousd:50000000,tierBudgetsMicrousd:{small:750000,medium:2500000,large:10000000},operation:'interpret'});
 assert.equal(result.allowed,true);
 assert.equal(call.url,'https://project.supabase.co/rest/v1/rpc/collector_reserve_ai_usage_v3');
 assert.equal(call.options.headers.apikey,'server-secret');
 assert.equal(call.options.headers.Authorization,'Bearer server-secret');
 assert.equal(JSON.parse(call.options.body).p_reserve_microusd,20000);
 assert.equal(JSON.parse(call.options.body).p_legacy_budget_microusd,1000000);
 assert.equal(JSON.parse(call.options.body).p_small_budget_microusd,750000);
 assert.equal(JSON.parse(call.options.body).p_medium_budget_microusd,2500000);
 assert.equal(JSON.parse(call.options.body).p_large_budget_microusd,10000000);
 assert.equal(JSON.parse(call.options.body).p_global_budget_microusd,50000000);
 assert.equal(JSON.parse(call.options.body).p_operation,'interpret');
});
test('entitlement lookup is scoped to the authenticated user',async()=>{
 let url='';
 const service=new SupabaseBillingService({supabaseUrl:'https://project.supabase.co',serviceRoleKey:'secret',fetchImpl:async(value,options)=>{
  url=value;assert.equal(options.headers.Authorization,'Bearer secret');
  return {ok:true,json:async()=>[{entitlement:'pro',is_active:true}]};
 }});
 const result=await service.getEntitlement('user-uuid');
 assert.equal(result.entitlement,'pro');
 assert.match(url,/select=entitlement,plan_tier,is_active,expires_at,product_id/);
 assert.match(url,/user_id=eq\.user-uuid/);
});
test('billing service fails closed without server-side service role key',async()=>{
 const service=new SupabaseBillingService({supabaseUrl:'https://project.supabase.co',serviceRoleKey:''});
 assert.equal(service.configured,false);
 await assert.rejects(()=>service.reserve({userId:'u',periodStart:'2026-11-01',periodEnd:'2026-12-01',budgetMicrousd:1,reserveMicrousd:1}),{status:503});
});

test('stale reservations are charged conservatively instead of being released unmetered',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','001_billing_and_ai_usage.sql'),'utf8');
 assert.match(sql,/actual_microusd\s*=\s*reserved_microusd/);
 assert.match(sql,/used_microusd\s*=\s*used_microusd\s*\+\s*v_stale_reserved/);
 assert.match(sql,/created_at\s*<\s*now\(\)\s*-\s*interval\s+'10 minutes'/);
});

test('RevenueCat SUBSCRIPTION_PAUSED preserves Pro until expiration',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','001_billing_and_ai_usage.sql'),'utf8');
 assert.match(sql,/p_event_type in \('CANCELLATION','BILLING_ISSUE','SUBSCRIPTION_PAUSED'\)[\s\S]{0,220}v_active := p_expires_at is not null and p_expires_at > now\(\)/);
 assert.match(sql,/p_event_type in \('EXPIRATION','REFUND'\)[\s\S]{0,60}v_active := false/);
});

test('RevenueCat CUSTOMER_SUPPORT refund revokes entitlement immediately',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','001_billing_and_ai_usage.sql'),'utf8');
 assert.match(sql,/p_event_type = 'CANCELLATION' and p_cancel_reason = 'CUSTOMER_SUPPORT'[\s\S]{0,140}v_active := false/);
 assert.match(sql,/p_cancel_reason text/);
 assert.match(sql,/collector_apply_revenuecat_event\(text,uuid,text,text,text,timestamptz,timestamptz,boolean,text\)/);
});

test('RevenueCat RPC forwards cancellation reason for refund handling',async()=>{
 let call=null;
 const service=new SupabaseBillingService({supabaseUrl:'https://project.supabase.co',serviceRoleKey:'secret',fetchImpl:async(url,options)=>{
  call={url,body:JSON.parse(options.body)};return {ok:true,json:async()=>({processed:true,active:false})};
 }});
 await service.applyRevenueCatEvent({eventId:'evt-refund',userId:'user-uuid',eventType:'CANCELLATION',
  productId:'collector_pro_monthly',cancelReason:'CUSTOMER_SUPPORT',store:'play_store',planTier:'medium',
  expiresAt:'2030-01-01T00:00:00.000Z',eventTimestamp:'2026-11-25T00:00:00.000Z',isProProduct:true});
 assert.equal(call.url,'https://project.supabase.co/rest/v1/rpc/collector_apply_revenuecat_event');
 assert.equal(call.body.p_cancel_reason,'CUSTOMER_SUPPORT');
 assert.equal(call.body.p_plan_tier,'medium');
});

test('billing migration uses valid PL/pgSQL dollar-quote delimiters',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','001_billing_and_ai_usage.sql'),'utf8');
 assert.doesNotMatch(sql,/as \$(?!\$)/i);
 assert.equal((sql.match(/as \$\$/g)||[]).length,(sql.match(/^\$\$;$/gm)||[]).length);
});

test('RevenueCat webhook ledger is idempotent and ignores stale events',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','001_billing_and_ai_usage.sql'),'utf8');
 assert.match(sql,/insert into public\.collector_billing_events[\s\S]{0,350}on conflict\(event_id\) do nothing/i);
 assert.match(sql,/if not found then return jsonb_build_object\('processed',true,'duplicate',true\)/i);
 assert.match(sql,/pg_advisory_xact_lock\(hashtextextended\(v_user_id::text,0\)\)/i);
 assert.match(sql,/select id into v_user_id from auth\.users where id=p_user_id/i);
 assert.match(sql,/if v_user_id is null or not coalesce\(p_is_pro_product,false\) then/i);
 assert.match(sql,/updated_at > coalesce\(p_event_timestamp,now\(\)\)/i);
});
test('RevenueCat billing RPC is executable only by service_role',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','001_billing_and_ai_usage.sql'),'utf8');
 assert.match(sql,/revoke all on function public\.collector_apply_revenuecat_event\([\s\S]{0,240}from public, anon, authenticated/i);
 assert.match(sql,/grant execute on function public\.collector_apply_revenuecat_event\([\s\S]{0,240}to service_role/i);
});

test('monthly AI budget reductions apply immediately while increases wait for next period',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','001_billing_and_ai_usage.sql'),'utf8');
 assert.match(sql,/budget_microusd=least\(budget_microusd,p_budget_microusd\)/);
 const select=sql.indexOf('select \* into v_budget from public.collector_ai_budgets');
 const clamp=sql.indexOf('budget_microusd=least(budget_microusd,p_budget_microusd)');
 const reselect=sql.indexOf('select \* into v_budget from public.collector_ai_budgets',clamp);
 const usageCheck=sql.indexOf('v_budget.used_microusd + v_budget.reserved_microusd + p_reserve_microusd > v_budget.budget_microusd');
 assert.ok(select<clamp&&clamp<reselect&&reselect<usageCheck,'budget must be clamped and re-read before the atomic allowance check');
});

test('global AI budget migration atomically accounts reservations and settlements',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','002_global_ai_budget_and_pricing.sql'),'utf8');
 assert.match(sql,/collector_ai_global_budgets/);
 assert.match(sql,/lock table public\.collector_ai_usage in share row exclusive mode/i);
 assert.match(sql,/sum\(case when status='reserved' then reserved_microusd else 0 end\)/i);
 assert.match(sql,/set global_budget_microusd=9223372036854775807/i);
 assert.match(sql,/on conflict\(period_start\) do nothing/i);
 assert.match(sql,/collector_sync_global_ai_usage/);
 assert.match(sql,/used_microusd=used_microusd\+new\.actual_microusd/);
 assert.match(sql,/global_ai_budget_exceeded/);
 assert.match(sql,/collector_reserve_ai_usage_v2/);
});

test('tier migration adds allowlisted tier values and fail-closed atomic budget selection',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const sql=fs.readFileSync(path.join(__dirname,'migrations','003_subscription_tiers.sql'),'utf8');
 assert.match(sql,/add column if not exists plan_tier text/i);
 assert.match(sql,/plan_tier in \('small','medium','large'\)/i);
 assert.match(sql,/collector_reserve_ai_usage_v3/);
 assert.match(sql,/elsif v_tier='small' then\s+v_budget := p_small_budget_microusd/i);
 assert.match(sql,/elsif v_tier='medium' then\s+v_budget := p_medium_budget_microusd/i);
 assert.match(sql,/elsif v_tier='large' then\s+v_budget := p_large_budget_microusd/i);
 assert.match(sql,/plan_budget_not_configured/);
 assert.match(sql,/collector_reserve_ai_usage_v2\(/);\n assert.match(sql,/where user_id=p_user_id for share/i);
 assert.match(sql,/grant execute on function public\.collector_reserve_ai_usage_v3[\s\S]{0,300}to service_role/i);
});
