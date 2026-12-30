'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createCloudServer}=require('./server');

const defaultBilling={configured:true,getEntitlement:async()=>({entitlement:'pro',is_active:true,expires_at:null}),getUsage:async()=>({budget_microusd:1000000,used_microusd:125000,reserved_microusd:25000,period_end:'2026-12-01'}),reserve:async()=>({allowed:true}),settle:async()=>({settled:true,used_microusd:13000})};
async function withServer(options,run){
 const server=createCloudServer({...options,audioDurationProbe:options.audioDurationProbe|| (async()=>60),billingService:options.billingService||defaultBilling});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address(),base='http://127.0.0.1:'+address.port;
 try{return await run(base)}finally{await new Promise(resolve=>server.close(resolve))}
}
function authFetch(userId='user-1'){
 return async(url,options)=>{
  assert.ok(url.endsWith('/auth/v1/user'));
  assert.equal(options.headers.apikey,'anon-test');
  assert.equal(options.headers.Authorization,'Bearer valid-token');
  return {ok:true,json:async()=>({id:userId})};
 };
}
const baseEnv={OPENAI_MODEL_PRICING_JSON:JSON.stringify({'test-model':{inputUsdPerMillion:2,outputUsdPerMillion:10},'vision-test':{inputUsdPerMillion:2,outputUsdPerMillion:10},'compare-test':{inputUsdPerMillion:2,outputUsdPerMillion:10}}),SUPABASE_URL:'https://project.supabase.co',SUPABASE_ANON_KEY:'anon-test',OPENAI_API_KEY:'sk-server-only',OPENAI_MODEL:'test-model',SUPABASE_SERVICE_ROLE_KEY:'service-role-test',COLLECTOR_ALLOWED_ORIGINS:'capacitor://localhost,https://app.example.test'};
test('health este public, dar endpoint-urile AI cer sesiune autentificată',async()=>{
 await withServer({env:baseEnv,fetchImpl:authFetch(),providerFactory:()=>({model:'test-model',interpret:async()=>({kind:'answer'})})},async base=>{
  const root=await fetch(base+'/');assert.equal(root.status,200);assert.deepEqual(await root.json(),{ok:true,service:'collector-api',health:'/health'});
  for(const path of ['/health','/healthz']){const health=await fetch(base+path);assert.equal(health.status,200);assert.equal((await health.json()).ok,true)}
  const status=await fetch(base+'/api/ai/status');assert.equal(status.status,401);
  const authenticated=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token',Origin:'capacitor://localhost'}});
  assert.equal(authenticated.status,200);const statusBody=await authenticated.json();assert.equal(statusBody.configured,true);assert.equal(statusBody.visionConfigured,true);assert.equal(statusBody.visionAvailable,true);assert.equal(statusBody.visionMaxRequestUsd,0.05);assert.equal(statusBody.visionCompareConfigured,true);assert.equal(statusBody.visionCompareAvailable,true);assert.equal(statusBody.visionCompareMaxRequestUsd,0.08);assert.equal(statusBody.accountDeletionEnabled,true);assert.equal(statusBody.aiUsage.usedUsd,0.125);assert.equal(statusBody.aiUsage.remainingUsd,0.85);
  assert.equal(authenticated.headers.get('access-control-allow-origin'),'capacitor://localhost');
 });
});
test('utilizatorul autentificat își poate șterge contul cloud',async()=>{
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/auth/v1/user'))return {ok:true,json:async()=>({id:'user-1'})};
  if(url.endsWith('/auth/v1/admin/users/user-1'))return {ok:true};
  throw new Error('unexpected URL');
 };
 await withServer({env:baseEnv,fetchImpl},async base=>{
  const response=await fetch(base+'/api/account',{method:'DELETE',headers:{Authorization:'Bearer valid-token',Origin:'capacitor://localhost'}});
  assert.equal(response.status,204);
  const deletion=calls.find(call=>call.options.method==='DELETE');
  assert.ok(deletion);assert.equal(deletion.options.headers.apikey,'service-role-test');
  assert.equal(deletion.options.headers.Authorization,'Bearer service-role-test');
 });
});
test('ștergerea contului redacționează adresele și refuză comenzile marketplace active',async()=>{
 const env={...baseEnv,MARKETPLACE_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test',STRIPE_WEBHOOK_SECRET:'whsec_test',MARKETPLACE_COUNTRY_CURRENCIES:'RO:RON',MARKETPLACE_ADDRESS_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64'),MARKETPLACE_APP_BASE_URL:'https://collector.example'};
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/auth/v1/user'))return {ok:true,json:async()=>({id:'user-1'})};
  if(url.endsWith('/rest/v1/rpc/collector_marketplace_prepare_account_deletion'))return {ok:true,json:async()=>({deletable:false,open_orders:1})};
  if(url.endsWith('/auth/v1/admin/users/user-1'))return {ok:true};
  throw new Error('unexpected URL');
 };
 await withServer({env,fetchImpl},async base=>{
  const response=await fetch(base+'/api/account',{method:'DELETE',headers:{Authorization:'Bearer valid-token'}});
  assert.equal(response.status,409);assert.equal((await response.json()).code,'marketplace_orders_require_action');
  assert.equal(calls.some(call=>call.options.method==='DELETE'),false);
  const rpc=calls.find(call=>call.url.endsWith('/collector_marketplace_prepare_account_deletion'));
  assert.ok(rpc);assert.equal(rpc.options.headers.Authorization,'Bearer service-role-test');
  const body=JSON.parse(rpc.options.body);assert.equal(body.p_user_id,'user-1');assert.ok(body.p_redacted_address_ciphertext.startsWith('v1.'));
 });
});
test('ștergerea contului eșuează în siguranță dacă pregătirea datelor marketplace nu e disponibilă',async()=>{
 const env={...baseEnv,MARKETPLACE_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test',STRIPE_WEBHOOK_SECRET:'whsec_test',MARKETPLACE_COUNTRY_CURRENCIES:'RO:RON',MARKETPLACE_ADDRESS_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64'),MARKETPLACE_APP_BASE_URL:'https://collector.example'};
 const calls=[];
 const fetchImpl=async(url,options)=>{calls.push({url,options});if(url.endsWith('/auth/v1/user'))return {ok:true,json:async()=>({id:'user-1'})};if(url.endsWith('/rest/v1/rpc/collector_marketplace_prepare_account_deletion'))return {ok:false,json:async()=>({message:'migration missing'})};throw new Error('unexpected URL')};
 await withServer({env,fetchImpl},async base=>{
  const response=await fetch(base+'/api/account',{method:'DELETE',headers:{Authorization:'Bearer valid-token'}});
  assert.equal(response.status,503);assert.equal(calls.some(call=>call.options.method==='DELETE'),false);
 });
});
test('ștergerea contului este dezactivată dacă lipsește cheia administrativă',async()=>{
 const env={...baseEnv};delete env.SUPABASE_SERVICE_ROLE_KEY;
 await withServer({env,fetchImpl:authFetch()},async base=>{
  const response=await fetch(base+'/api/account',{method:'DELETE',headers:{Authorization:'Bearer valid-token'}});
  assert.equal(response.status,503);
 });
});
test('interpretarea folosește providerul și contextul sanitizat',async()=>{
 let received=null;
 await withServer({env:baseEnv,fetchImpl:authFetch(),providerFactory:()=>({model:'test-model',interpret:async value=>{received=value;return {kind:'answer'}}})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json',Origin:'https://app.example.test'},body:JSON.stringify({text:'Notează pH 6.2',context:{locale:'fr-FR',entities:[{id:'e1',name:'B3',secret:'do-not-send'}],privateField:'remove'}})});
  assert.equal(response.status,200);assert.equal((await response.json()).interpretation.kind,'answer');
  assert.equal(received.text,'Notează pH 6.2');assert.deepEqual(received.context,{locale:'fr-FR',entities:[{id:'e1',name:'B3',type:'generic'}],attributes:[]});
 });
});
test('originea nepermisă este respinsă înainte de autentificare',async()=>{
 let authCalls=0;
 await withServer({env:baseEnv,fetchImpl:async()=>{authCalls++;return {ok:true,json:async()=>({id:'u'})}}},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Origin:'https://evil.example'}});
  assert.equal(response.status,403);assert.equal(authCalls,0);
 });
});
test('cererea AI refuză text invalid și content type incorect',async()=>{
 await withServer({env:baseEnv,fetchImpl:authFetch(),providerFactory:()=>({interpret:async()=>({})})},async base=>{
  const wrongType=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'text/plain'},body:'x'});
  assert.equal(wrongType.status,415);
  const invalid=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:' '})});
  assert.equal(invalid.status,400);
 });
});
test('fără cheia OpenAI endpoint-ul nu apelează providerul',async()=>{
 let called=false;
 await withServer({env:{...baseEnv,OPENAI_API_KEY:''},fetchImpl:authFetch(),providerFactory:()=>{called=true;return {interpret:async()=>({})}}},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'test'})});
  assert.equal(response.status,503);assert.equal(called,false);
 });
});
test('rate limit este aplicat per utilizator autentificat',async()=>{
 await withServer({env:baseEnv,fetchImpl:authFetch(),providerFactory:()=>({model:'test-model',interpret:async()=>({})})},async base=>{
  let last;
  for(let i=0;i<21;i++)last=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  assert.equal(last.status,429);
 });
});

test('AI refuză utilizatorii fără entitlement Pro înainte să apeleze providerul',async()=>{
 let providerCalled=false;
 const billingService={configured:true,reserve:async()=>({allowed:false,reason:'subscription_required'}),settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,providerFactory:()=>{providerCalled=true;return {interpret:async()=>({})}}},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'test'})});
  assert.equal(response.status,403);assert.equal((await response.json()).code,'subscription_required');assert.equal(providerCalled,false);
 });
});
test('AI oprește solicitările când bugetul lunar este epuizat',async()=>{
 let providerCalled=false;
 const billingService={configured:true,reserve:async()=>({allowed:false,reason:'monthly_budget_exceeded'}),settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,providerFactory:()=>{providerCalled=true;return {interpret:async()=>({})}}},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'test'})});
  assert.equal(response.status,429);assert.equal((await response.json()).code,'monthly_budget_exceeded');assert.equal(providerCalled,false);
 });
});
test('AI înregistrează usage după răspuns și returnează costul estimat',async()=>{
 let reserved=null,settled=null;
 const billingService={configured:true,reserve:async value=>{reserved=value;return {allowed:true}},settle:async value=>{settled=value;return {settled:true,used_microusd:value.actualMicrousd}}};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,providerFactory:()=>({model:'test-model',interpret:async()=>({kind:'answer',usage:{inputTokens:1200,outputTokens:300}})})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'test'})});
  assert.equal(response.status,200);const result=await response.json();
  assert.equal(result.usage.inputTokens,1200);assert.equal(result.usage.outputTokens,300);
  assert.equal(result.usage.estimatedCostUsd,0.0054);
  assert.ok(reserved.reserveMicrousd>=58_000); // 20k fixed prompt/schema bytes at $2/M + 1,800 output tokens at $10/M
  assert.equal(settled.inputTokens,1200);assert.equal(settled.outputTokens,300);
 });
});
test('AI status indică indisponibilitatea când metering-ul persistent lipsește',async()=>{
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService:{configured:false}},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  const status=await response.json();assert.equal(status.configured,false);assert.equal(status.providerConfigured,true);assert.equal(status.billingConfigured,false);assert.equal(status.aiAvailable,false);
 });
});

test('webhook RevenueCat autentificat mapează achiziția la utilizatorul Collector',async()=>{
 let received=null;
 const billingService={configured:true,reserve:async()=>({allowed:true}),settle:async()=>({}),
  applyRevenueCatEvent:async value=>{received=value;return {processed:true,active:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly,collector_pro_yearly'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-1',type:'RENEWAL',app_user_id:'$RCAnonymousID:temporary',original_app_user_id:'$RCAnonymousID:temporary',aliases:['123e4567-e89b-42d3-a456-426614174000'],
    product_id:'collector_pro_monthly',entitlement_ids:['pro'],store:'PLAY_STORE',expiration_at_ms:1893456000000}})});
  assert.equal(response.status,200);assert.equal((await response.json()).processed,true);
  assert.equal(received.userId,'123e4567-e89b-42d3-a456-426614174000');
  assert.equal(received.isProProduct,true);assert.equal(received.store,'play_store');
  assert.equal(received.eventType,'RENEWAL');assert.ok(received.expiresAt);assert.ok(received.eventTimestamp);
 });
});
test('webhook RevenueCat respinge sem secret corect',async()=>{
 let called=false;
 const billingService={configured:true,applyRevenueCatEvent:async()=>{called=true}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer expected'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer wrong','Content-Type':'application/json'},body:JSON.stringify({event:{id:'x',type:'RENEWAL'}})});
  assert.equal(response.status,401);assert.equal(called,false);
 });
});

test('status-ul AI nu expune Pro pentru un utilizator fără abonament activ',async()=>{
 const billingService={configured:true,getEntitlement:async()=>({entitlement:'free',is_active:false}),reserve:async()=>({allowed:false,reason:'subscription_required'}),settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  const status=await response.json();assert.equal(status.entitlement,'free');assert.equal(status.configured,false);assert.equal(status.aiAvailable,false);
 });
});

test('RevenueCat billing issue păstrează Pro până la sfârșitul grace period',async()=>{
 let received=null;
 const billingService={configured:true,applyRevenueCatEvent:async value=>{received=value;return {processed:true,active:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-grace',type:'BILLING_ISSUE',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'collector_pro_monthly',expiration_at_ms:1600000000000,grace_period_expiration_at_ms:1893456000000,
    event_timestamp_ms:1800000000000}})});
  assert.equal(response.status,200);assert.equal(received.expiresAt,new Date(1893456000000).toISOString());
 });
});

test('rate-limit state has a bounded user cache',async()=>{
 const env={...baseEnv,COLLECTOR_RATE_LIMIT_MAX_USERS:'2'};
 const fetchImpl=async(url,options)=>{
  const token=options.headers.Authorization;
  return {ok:true,json:async()=>({id:token.slice('Bearer '.length)})};
 };
 await withServer({env,fetchImpl},async base=>{
  for(let i=0;i<20;i++){
   const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer user-1'}});
   assert.equal(response.status,200);
  }
  for(const user of ['user-2','user-3']){
   const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer '+user}});
   assert.equal(response.status,200);
  }
  // user-1 was evicted; without bounded-cache eviction this request would be rate-limited.
  const firstAgain=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer user-1'}});
  assert.equal(firstAgain.status,200);
 });
});

test('webhook RevenueCat nu acordă Pro unui produs în afara allowlist chiar dacă entitlement-ul este pro',async()=>{
 let received=null;
 const billingService={configured:true,applyRevenueCatEvent:async value=>{received=value;return {processed:true,ignored:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-unlisted',type:'INITIAL_PURCHASE',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'unlisted_product',entitlement_ids:['pro'],store:'PLAY_STORE',expiration_at_ms:1893456000000}})});
  assert.equal(response.status,200);assert.equal(received.isProProduct,false);
 });
});
test('webhook RevenueCat nu acordă Pro fără entitlement-ul configurat chiar pentru produs allowlisted',async()=>{
 let received=null;
 const billingService={configured:true,applyRevenueCatEvent:async value=>{received=value;return {processed:true,ignored:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly',REVENUECAT_PRO_ENTITLEMENT_ID:'pro'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-no-entitlement',type:'INITIAL_PURCHASE',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'collector_pro_monthly',entitlement_ids:['other'],store:'PLAY_STORE',expiration_at_ms:1893456000000}})});
  assert.equal(response.status,200);assert.equal(received.isProProduct,false);
 });
});

test('RevenueCat revocation events reach billing ledger without entitlement_ids when product is allowlisted',async()=>{
 const received=[];
 const billingService={configured:true,applyRevenueCatEvent:async value=>{received.push(value);return {processed:true,active:false}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  for(const type of ['CANCELLATION','BILLING_ISSUE','EXPIRATION','REFUND','SUBSCRIPTION_PAUSED']){
   const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
    headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
    body:JSON.stringify({event:{id:'evt-'+type,type,app_user_id:'123e4567-e89b-42d3-a456-426614174000',
     product_id:'collector_pro_monthly',store:'PLAY_STORE',expiration_at_ms:1600000000000,
     grace_period_expiration_at_ms:1600000000000,event_timestamp_ms:1800000000000}})});
   assert.equal(response.status,200);
  }
  assert.equal(received.length,5);
  assert.ok(received.every(event=>event.isProProduct===true));
 });
});
test('RevenueCat revocation for non-allowlisted product remains ignored',async()=>{
 let received=null;
 const billingService={configured:true,applyRevenueCatEvent:async value=>{received=value;return {processed:true,ignored:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-refund-unlisted',type:'REFUND',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'other_product',store:'PLAY_STORE',event_timestamp_ms:1800000000000}})});
  assert.equal(response.status,200);assert.equal(received.isProProduct,false);
 });
});

test('RevenueCat CUSTOMER_SUPPORT cancellation reason is passed to billing for immediate refund revocation',async()=>{
 let received=null;
 const billingService={configured:true,applyRevenueCatEvent:async value=>{received=value;return {processed:true,active:false}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-refund-customer-support',type:'CANCELLATION',
    cancel_reason:'CUSTOMER_SUPPORT',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'collector_pro_monthly',entitlement_ids:['pro'],store:'PLAY_STORE',
    expiration_at_ms:1893456000000,event_timestamp_ms:1800000000000}})});
  assert.equal(response.status,200);
  assert.equal(received.cancelReason,'CUSTOMER_SUPPORT');
  assert.equal(received.isProProduct,true);
 });
});


test('RevenueCat webhook safely ignores out-of-range timestamps instead of retrying forever',async()=>{
 let received=null;
 const billingService={configured:true,applyRevenueCatEvent:async value=>{received=value;return {processed:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_PRO_PRODUCT_IDS:'collector_pro_monthly'};
 await withServer({env,fetchImpl:authFetch(),billingService,now:()=>1800000000000},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-invalid-dates',type:'RENEWAL',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'collector_pro_monthly',entitlement_ids:['pro'],expiration_at_ms:9e99,event_timestamp_ms:9e99}})});
  assert.equal(response.status,200);
  assert.equal(received.expiresAt,null);
  assert.equal(received.eventTimestamp,new Date(1800000000000).toISOString());
 });
});


test('expired Pro entitlement is downgraded to Basic in AI status and usage is not exposed',async()=>{
 let usageCalled=false;
 const billingService={configured:true,getEntitlement:async()=>({entitlement:'pro',is_active:true,expires_at:'2020-01-01T00:00:00.000Z'}),getUsage:async()=>{usageCalled=true;return {budget_microusd:1000000,used_microusd:0,reserved_microusd:0}},reserve:async()=>({allowed:false,reason:'subscription_required'}),settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  assert.equal(response.status,200);const status=await response.json();
  assert.equal(status.entitlement,'free');assert.equal(status.configured,false);assert.equal(status.aiAvailable,false);
  assert.equal(status.subscriptionExpiresAt,null);assert.equal(status.aiUsage,null);assert.equal(usageCalled,false);
 });
});

test('expired Pro entitlement cannot reach the AI provider even if is_active remains true',async()=>{
 let providerCalled=false;
 const billingService={configured:true,getEntitlement:async()=>({entitlement:'pro',is_active:true,expires_at:'2020-01-01T00:00:00.000Z'}),reserve:async()=>({allowed:false,reason:'subscription_required'}),settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,providerFactory:()=>{providerCalled=true;return {interpret:async()=>({})}}},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'test'})});
  assert.equal(response.status,403);assert.equal((await response.json()).code,'subscription_required');assert.equal(providerCalled,false);
 });
});


test('transcription cloud endpoint authenticates, reserves measured duration cost and settles after success',async()=>{
 const calls={reserve:[],settle:[],provider:0};
 const billingService={configured:true,
  reserve:async value=>{calls.reserve.push(value);return {allowed:true}},
  settle:async value=>{calls.settle.push(value);return {used_microusd:4_500}}
 };
 const env={...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.04'};
 await withServer({env,fetchImpl:authFetch(),billingService,
  transcriptionProviderFactory:()=>({model:'gpt-transcribe',transcribe:async({audio,contentType})=>{
   calls.provider++;assert.equal(audio.toString(),'audio-bytes');assert.equal(contentType,'audio/webm');return {text:'Am notat două plante.'};
  }})},async base=>{
  const unauthorized=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{'Content-Type':'audio/webm'},body:Buffer.from('audio-bytes')});
  assert.equal(unauthorized.status,401);
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm',Origin:'capacitor://localhost'},body:Buffer.from('audio-bytes')});
  assert.equal(response.status,200);const body=await response.json();
  assert.equal(body.text,'Am notat două plante.');assert.equal(body.model,'gpt-transcribe');
  assert.equal(body.usage.transcriptionCostCapUsd,0.04);assert.equal(body.usage.estimatedCostUsd,0.0045);assert.equal(body.usage.durationSeconds,60);
  assert.equal(calls.provider,1);assert.equal(calls.reserve.length,1);assert.equal(calls.settle.length,1);
  assert.equal(calls.reserve[0].reserveMicrousd,4_500);
  assert.equal(calls.settle[0].actualMicrousd,4_500);assert.notEqual(calls.settle[0].failed,true);
  assert.equal(calls.settle[0].model,'gpt-transcribe');
 });
});

test('transcription cost is calculated from verified audio duration and blocks above the request cap',async()=>{
 let reserved=0,providerCalls=0;
 const billingService={configured:true,reserve:async()=>{reserved++;return {allowed:true}},settle:async()=>({})};
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.04'},fetchImpl:authFetch(),billingService,
  audioDurationProbe:async()=>600,
  transcriptionProviderFactory:()=>({model:'gpt-transcribe',transcribe:async()=>{providerCalls++;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:Buffer.from('audio')});
  assert.equal(response.status,413);assert.equal((await response.json()).code,'transcription_cost_cap_exceeded');
  assert.equal(reserved,0);assert.equal(providerCalls,0);
 });
});
test('transcription duration probe failure fails closed before reservation or provider call',async()=>{
 let reserved=0,providerCalls=0;
 const billingService={configured:true,reserve:async()=>{reserved++;return {allowed:true}},settle:async()=>({})};
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05'},fetchImpl:authFetch(),billingService,
  audioDurationProbe:async()=>{throw Object.assign(new Error('probe failed'),{status:422})},
  transcriptionProviderFactory:()=>({transcribe:async()=>{providerCalls++;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:Buffer.from('audio')});
  assert.equal(response.status,422);assert.equal(reserved,0);assert.equal(providerCalls,0);
 });
});
test('cloud transcription stays disabled without a configured per-recording cost ceiling',async()=>{
 let providerCalls=0,reserveCalls=0;
 const billingService={configured:true,reserve:async()=>{reserveCalls++;return {allowed:true}},settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,
  transcriptionProviderFactory:()=>({transcribe:async()=>{providerCalls++;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:Buffer.from('audio')});
  assert.equal(response.status,503);assert.match((await response.json()).error,/Plafonul de cost/);
  assert.equal(providerCalls,0);assert.equal(reserveCalls,0);
 });
});

test('cloud status exposes transcription availability only for Pro with configured cost ceiling',async()=>{
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.03'},fetchImpl:authFetch()},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  const body=await response.json();assert.equal(body.transcriptionConfigured,true);assert.equal(body.transcriptionAvailable,true);assert.equal(body.transcriptionMaxRequestUsd,0.03);
 });
 await withServer({env:baseEnv,fetchImpl:authFetch()},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  const body=await response.json();assert.equal(body.transcriptionConfigured,false);assert.equal(body.transcriptionAvailable,false);assert.equal(body.transcriptionMaxRequestUsd,null);
 });
});

test('cloud transcription rejects unsupported audio formats before upload or provider invocation',async()=>{
 let called=false;
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05'},fetchImpl:authFetch(),
  transcriptionProviderFactory:()=>({transcribe:async()=>{called=true;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'text/plain'},body:'not audio'});
  assert.equal(response.status,415);assert.equal(called,false);
 });
});

test('cloud transcription releases its reservation after a provider failure',async()=>{
 let settled=null;
 const billingService={configured:true,reserve:async()=>({allowed:true}),settle:async value=>{settled=value;return {}}};
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05'},fetchImpl:authFetch(),billingService,
  transcriptionProviderFactory:()=>({model:'gpt-transcribe',transcribe:async()=>{throw Error('provider offline')}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/mp4'},body:Buffer.from('audio')});
  assert.equal(response.status,502);assert.equal(settled.failed,true);assert.equal(settled.actualMicrousd,0);assert.equal(settled.model,'gpt-transcribe');
 });
});

test('cloud transcription does not call the provider when the monthly AI budget is exhausted',async()=>{
 let called=false;
 const billingService={configured:true,reserve:async()=>({allowed:false,reason:'monthly_budget_exceeded'}),settle:async()=>({})};
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05'},fetchImpl:authFetch(),billingService,
  transcriptionProviderFactory:()=>({transcribe:async()=>{called=true;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:Buffer.from('audio')});
  assert.equal(response.status,429);assert.equal((await response.json()).code,'monthly_budget_exceeded');assert.equal(called,false);
 });
});

test('cloud transcription enforces the 25 MB upload cap before calling OpenAI',async()=>{
 let called=false;
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05'},fetchImpl:authFetch(),
  transcriptionProviderFactory:()=>({transcribe:async()=>{called=true;return {text:'x'}}})},async base=>{
  const payload=Buffer.alloc(25*1024*1024+1,1);
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:payload});
  assert.equal(response.status,413);assert.equal(called,false);
 });
});


test('cloud transcription rejects a non-Pro user before invoking the provider',async()=>{
 let called=false;
 const billingService={configured:true,reserve:async()=>({allowed:false,reason:'subscription_required'}),settle:async()=>({})};
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05'},fetchImpl:authFetch(),billingService,
  transcriptionProviderFactory:()=>({transcribe:async()=>{called=true;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:Buffer.from('audio')});
  assert.equal(response.status,403);assert.equal((await response.json()).code,'subscription_required');assert.equal(called,false);
 });
});

test('cloud transcription limits concurrent uploads before buffering additional audio',async()=>{
 let enteredResolve,releaseResolve;
 const entered=new Promise(resolve=>{enteredResolve=resolve}),release=new Promise(resolve=>{releaseResolve=resolve});
 const billingService={configured:true,reserve:async()=>({allowed:true}),settle:async()=>({used_microusd:50_000})};
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05',COLLECTOR_TRANSCRIPTION_MAX_CONCURRENCY:'1'},fetchImpl:authFetch(),billingService,
  transcriptionProviderFactory:()=>({model:'test-model',transcribe:async()=>{enteredResolve();await release;return {text:'done'}}})},async base=>{
  const headers={Authorization:'Bearer valid-token','Content-Type':'audio/webm'};
  const first=fetch(base+'/api/ai/transcribe',{method:'POST',headers,body:Buffer.from('audio')});
  await entered;
  const second=await fetch(base+'/api/ai/transcribe',{method:'POST',headers,body:Buffer.from('audio')});
  assert.equal(second.status,429);releaseResolve();
  const response=await first;assert.equal(response.status,200);
 });
});

test('Cloud Recall route passes canonical task evidence through bounded sanitizer to provider',async()=>{
 let received=null;
 const sourceId='task:task:reminder:cloud-test';
 const task={kind:'task',sourceId,reminderId:'cloud-test',title:'Verifică pompa',status:'snoozed',
  dueAt:'2026-11-27T08:00:00+02:00',sourceRef:'audio:capture-1',scheduleState:'settled',
  successorReminderId:'cloud-next',successorTaskId:'task:reminder:cloud-next',successorDueAt:'2026-11-27T09:15:00+02:00',
  transcript:'do-not-forward',rawAudio:'do-not-forward',injected:'strip'};
 const billingService={configured:true,reserve:async()=>({allowed:true}),settle:async()=>({settled:true,used_microusd:1000})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,providerFactory:()=>({model:'test-model',interpret:async value=>{
  received=value;
  return {intent:'answer',answer:'Verificarea este la 09:15.',answerSources:[sourceId],usage:{inputTokens:100,outputTokens:30}};
 }})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},
   body:JSON.stringify({text:'La ce oră a fost amânată verificarea?',context:{recallEvidence:[task],privateField:'strip'}})});
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.interpretation.intent,'answer');
  assert.deepEqual(payload.interpretation.answerSources,[sourceId]);
  assert.deepEqual(received.context.recallEvidence,[{
   kind:'task',sourceId,taskKind:'reminder',taskId:'',reminderId:'cloud-test',title:'Verifică pompa',status:'snoozed',
   dueAt:'2026-11-27T08:00:00+02:00',dueDate:'',dueTime:'',timezone:'',priority:'normal',sourceRef:'audio:capture-1',scheduleState:'settled',
   successorReminderId:'cloud-next',successorTaskId:'task:reminder:cloud-next',successorDueAt:'2026-11-27T09:15:00+02:00',dependencyIds:[],blockedBy:[]
  }]);
  assert.equal(Object.hasOwn(received.context.recallEvidence[0],'transcript'),false);
  assert.equal(Object.hasOwn(received.context.recallEvidence[0],'rawAudio'),false);
  assert.equal(Object.hasOwn(received.context,'privateField'),false);
 });
});


test('recall sanitizer forwards linked entities and historical attribute evidence while dropping raw capture data',async()=>{
 let received;
 const sourceEntity='entity:pump',sourceHistory='attribute-history:pump:condition:evt-1';
 await withServer({env:baseEnv,fetchImpl:authFetch(),providerFactory:()=>({model:'test-model',interpret:async value=>{received=value;return {intent:'answer',answer:'Pompa a fost reparată.',answerSources:[sourceHistory]}}})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'Cum a evoluat pompa?',context:{recallEvidence:[
   {kind:'linked_entity',sourceId:sourceEntity,label:'Pompa',type:'object',linkedBy:['relation:r1'],rawAudio:'strip'},
   {kind:'historical_attribute',sourceId:sourceHistory,entityId:'pump',entityName:'Pompa',name:'condition',value:'repaired',at:'2026-11-26T10:00:00Z',validAt:'2026-11-26',certainty:'certain',eventId:'evt-1',correctedByEventId:null,transcript:'strip'},
   {kind:'unknown',sourceId:'bad',secret:'strip'}]}})});
  assert.equal(response.status,200);assert.equal(received.context.recallEvidence.length,2);
  assert.deepEqual(received.context.recallEvidence[0],{kind:'linked_entity',sourceId:sourceEntity,label:'Pompa',type:'object',relevance:0,linkedBy:['relation:r1']});
  assert.deepEqual(received.context.recallEvidence[1],{kind:'historical_attribute',sourceId:sourceHistory,entityId:'pump',entityName:'Pompa',name:'condition',value:'repaired',at:'2026-11-26T10:00:00Z',validAt:'2026-11-26',certainty:'certain',eventId:'evt-1',correctedByEventId:''});
 });
});


test('recall sanitizer forwards relation certainty, temporal lifecycle, and attribute provenance',async()=>{
 let received;const relationSource='relation:r-1',attributeSource='attribute:pump:condition';
 await withServer({env:baseEnv,fetchImpl:authFetch(),providerFactory:()=>({model:'test-model',interpret:async value=>{received=value;return {intent:'answer',answer:'Pompa.',answerSources:[relationSource,attributeSource]}}})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'Când și cât de sigur?',context:{recallEvidence:[
   {kind:'relation',sourceId:relationSource,source:'Mihai',type:'brings',target:'Pompa',startedAt:'2026-11-25',endedAt:null,certainty:'uncertain',temporalStatus:'active',attributes:{certainty:'uncertain',method:'verbal'},history:{method:[{at:'2026-11-26',value:'verbal',previous:'written',certainty:'certain',eventId:'evt-r'}]},transcript:'strip'},
   {kind:'attribute',sourceId:attributeSource,entityId:'pump',entityName:'Pompa',name:'condition',value:'repaired',certainty:'certain',validAt:'2026-11-26',eventId:'evt-2',rawAudio:'strip'}]}})});
  assert.equal(response.status,200);assert.equal(received.context.recallEvidence.length,2);
  assert.equal(received.context.recallEvidence[0].certainty,'uncertain');assert.equal(received.context.recallEvidence[0].startedAt,'2026-11-25');assert.equal(received.context.recallEvidence[0].history.method[0].eventId,'evt-r');
  assert.equal(received.context.recallEvidence[1].validAt,'2026-11-26');assert.equal(received.context.recallEvidence[1].eventId,'evt-2');
  assert.equal(Object.hasOwn(received.context.recallEvidence[0],'transcript'),false);assert.equal(Object.hasOwn(received.context.recallEvidence[1],'rawAudio'),false);
 });
});


test('recall sanitizer forwards relation certainty, temporal lifecycle, and attribute provenance',async()=>{
 let received;const relationSource='relation:r-1',attributeSource='attribute:pump:condition';
 await withServer({env:baseEnv,fetchImpl:authFetch(),providerFactory:()=>({model:'test-model',interpret:async value=>{received=value;return {intent:'answer',answer:'Pompa.',answerSources:[relationSource,attributeSource]}}})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'Când și cât de sigur?',context:{recallEvidence:[
   {kind:'relation',sourceId:relationSource,source:'Mihai',type:'brings',target:'Pompa',startedAt:'2026-11-25',endedAt:null,certainty:'uncertain',temporalStatus:'active',attributes:{certainty:'uncertain',method:'verbal'},history:{method:[{at:'2026-11-26',value:'verbal',previous:'written',certainty:'certain',eventId:'evt-r'}]},transcript:'strip'},
   {kind:'attribute',sourceId:attributeSource,entityId:'pump',entityName:'Pompa',name:'condition',value:'repaired',certainty:'certain',validAt:'2026-11-26',eventId:'evt-2',rawAudio:'strip'}]}})});
  assert.equal(response.status,200);assert.equal(received.context.recallEvidence.length,2);
  assert.equal(received.context.recallEvidence[0].certainty,'uncertain');assert.equal(received.context.recallEvidence[0].startedAt,'2026-11-25');assert.equal(received.context.recallEvidence[0].history.method[0].eventId,'evt-r');
  assert.equal(received.context.recallEvidence[1].validAt,'2026-11-26');assert.equal(received.context.recallEvidence[1].eventId,'evt-2');
  assert.equal(Object.hasOwn(received.context.recallEvidence[0],'transcript'),false);assert.equal(Object.hasOwn(received.context.recallEvidence[1],'rawAudio'),false);
 });
});

test('Vision endpoint authenticates, reserves Pro budget, analyzes and settles actual usage',async()=>{
 let reserved=null,settled=null,received=null,providerCalls=0;
 const billingService={configured:true,reserve:async v=>{reserved=v;return {allowed:true}},settle:async v=>{settled=v;return {used_microusd:v.actualMicrousd}}};
 const analysis={summary:'Frunză nouă vizibilă',observations:[{category:'growth',label:'frunză',value:'frunză nouă',detail:'Vizibilă în centru',confidence:.9}],keywords:['plantă'],uncertainty:[]};
 await withServer({env:{...baseEnv,OPENAI_VISION_MAX_REQUEST_USD:'0.05'},fetchImpl:authFetch(),billingService,
  visionProviderFactory:()=>({model:'vision-test',analyze:async value=>{providerCalls++;received=value;return Object.assign({},analysis,{usage:{inputTokens:100,outputTokens:40}})}})},async base=>{
  const imageDataUrl='data:image/jpeg;base64,YWJj';
  const response=await fetch(base+'/api/ai/vision',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({imageDataUrl,entity:{name:'Monstera',type:'plant'},extra:'discard'})});
  assert.equal(response.status,200);const body=await response.json();assert.deepEqual(body.analysis,analysis);
  assert.equal(body.model,'vision-test');assert.equal(body.usage.maxRequestUsd,.05);
  assert.equal(providerCalls,1);assert.equal(received.imageDataUrl,imageDataUrl);assert.deepEqual(received.entity,{name:'Monstera',type:'plant'});
  assert.equal(reserved.reserveMicrousd,50_000);assert.equal(settled.actualMicrousd,Math.ceil(100*2+40*10));assert.equal(settled.model,'vision-test');
 });
});
test('Vision rejects non-Pro users before provider invocation',async()=>{
 let called=false;const billingService={configured:true,reserve:async()=>({allowed:false,reason:'subscription_required'}),settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,visionProviderFactory:()=>{called=true;return {analyze:async()=>({})}}},async base=>{
  const response=await fetch(base+'/api/ai/vision',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({imageDataUrl:'data:image/jpeg;base64,YQ=='})});
  assert.equal(response.status,403);assert.equal((await response.json()).code,'subscription_required');assert.equal(called,false);
 });
});
test('Vision rejects malformed image and oversized payload before reserving budget',async()=>{
 let reserveCalls=0,providerCalls=0;const billingService={configured:true,reserve:async()=>{reserveCalls++;return {allowed:true}},settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,visionProviderFactory:()=>{providerCalls++;return {analyze:async()=>({})}}},async base=>{
  const invalid=await fetch(base+'/api/ai/vision',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({imageDataUrl:'data:text/plain;base64,YQ=='})});
  assert.equal(invalid.status,400);
  const oversized='data:image/jpeg;base64,'+'A'.repeat(11*1024*1024);
  const large=await fetch(base+'/api/ai/vision',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({imageDataUrl:oversized})});
  assert.equal(large.status,413);assert.equal(reserveCalls,0);assert.equal(providerCalls,0);
 });
});
test('Vision releases reservation after provider failure',async()=>{
 let settled=null;const billingService={configured:true,reserve:async()=>({allowed:true}),settle:async v=>{settled=v;return {}}};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,visionProviderFactory:()=>({model:'vision-test',analyze:async()=>{throw Error('provider failed')}})},async base=>{
  const response=await fetch(base+'/api/ai/vision',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({imageDataUrl:'data:image/jpeg;base64,YQ=='})});
  assert.equal(response.status,502);assert.equal(settled.failed,true);assert.equal(settled.actualMicrousd,0);
 });
});

test('Vision compare endpoint Pro-gates, reserves budget and settles token usage',async()=>{
 let reserved=null,settled=null,seen=null;const billingService={configured:true,reserve:async v=>(reserved=v,{allowed:true}),settle:async v=>(settled=v,{used_microusd:v.actualMicrousd})};
 const comparison={summary:'Schimbare',changes:[],stableObservations:[],uncertainty:[]};
 await withServer({env:{...baseEnv,OPENAI_VISION_COMPARE_MAX_REQUEST_USD:'0.08'},fetchImpl:authFetch(),billingService,visionProviderFactory:()=>({model:'compare-test',compare:async v=>(seen=v,Object.assign({},comparison,{usage:{inputTokens:150,outputTokens:60}}))})},async base=>{
  const response=await fetch(base+'/api/ai/vision/compare',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({beforeDataUrl:'data:image/jpeg;base64,YQ==',afterDataUrl:'data:image/jpeg;base64,Yg==',entity:{name:'Plant',type:'plant'}})});
  assert.equal(response.status,200);const body=await response.json();assert.deepEqual(body.comparison,comparison);assert.equal(body.usage.maxRequestUsd,.08);assert.equal(reserved.reserveMicrousd,80000);assert.equal(settled.actualMicrousd,900);assert.equal(seen.entity.name,'Plant');
 });
});
test('Vision compare rejects non-Pro and invalid image inputs before provider call',async()=>{
 let calls=0;const billingService={configured:true,reserve:async()=>({allowed:false,reason:'subscription_required'}),settle:async()=>({})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,visionProviderFactory:()=>{calls++;return {compare:async()=>({})}}},async base=>{
  const response=await fetch(base+'/api/ai/vision/compare',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({beforeDataUrl:'data:image/jpeg;base64,YQ==',afterDataUrl:'data:image/jpeg;base64,Yg=='})});
  assert.equal(response.status,403);assert.equal(calls,0);
 });
});

test('cloud transcription supports a lower operator-configured upload cap without provider invocation',async()=>{
 let called=false;
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05',COLLECTOR_AUDIO_MAX_BYTES:'4096'},fetchImpl:authFetch(),
  transcriptionProviderFactory:()=>({transcribe:async()=>{called=true;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:Buffer.alloc(4097,1)});
  assert.equal(response.status,413);assert.equal(called,false);
 });
});

test('cloud transcription forwards only a sanitized locale to the provider',async()=>{
 let received=null;
 const billingService={configured:true,reserve:async()=>({allowed:true}),settle:async()=>({used_microusd:0})};
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'1'},fetchImpl:authFetch(),billingService,audioDurationProbe:async()=>1,
  transcriptionProviderFactory:()=>({model:'gpt-transcribe',transcribe:async value=>(received=value,{text:'Bonjour'})})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm','X-Collector-Locale':'fr-FR'},body:Buffer.from('audio')});
  assert.equal(response.status,200);assert.equal(received.locale,'fr-FR');
 });
});
test('cloud transcription upload cap cannot be configured above the hard 25 MB ceiling',async()=>{
 let called=false;
 await withServer({env:{...baseEnv,OPENAI_TRANSCRIPTION_MAX_REQUEST_USD:'0.05',COLLECTOR_AUDIO_MAX_BYTES:String(30*1024*1024)},fetchImpl:authFetch(),
  transcriptionProviderFactory:()=>({transcribe:async()=>{called=true;return {text:'x'}}})},async base=>{
  const response=await fetch(base+'/api/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'audio/webm'},body:Buffer.alloc(25*1024*1024+1)});
  assert.equal(response.status,413);assert.equal(called,false);
 });
});

test('interpretarea regularizează costul din usage provider și tariful modelului',async()=>{
 let reservation=null,settlement=null;
 const billingService={...defaultBilling,
  reserve:async value=>{reservation=value;return {allowed:true}},
  settle:async value=>{settlement=value;return {settled:true,used_microusd:value.actualMicrousd}}
 };
 const env={...baseEnv,OPENAI_MODEL:'test-model',OPENAI_MODEL_PRICING_JSON:JSON.stringify({'test-model':{inputUsdPerMillion:0.4,outputUsdPerMillion:1.6}}),AI_GLOBAL_MONTHLY_BUDGET_RON:'200',AI_BUDGET_USD_TO_RON:'4.5'};
 await withServer({env,fetchImpl:authFetch(),billingService,providerFactory:()=>({model:'test-model',interpret:async()=>({kind:'answer',usage:{inputTokens:1000,outputTokens:500}})})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'Test cost' })});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.usage.estimatedCostUsd,0.0012);
  assert.equal(body.usage.usageSource,'provider_reported');
  assert.equal(reservation.operation,'interpret');
  assert.equal(reservation.globalBudgetMicrousd,Math.floor(200/4.5*1_000_000));
  assert.equal(settlement.actualMicrousd,1200);
  assert.equal(settlement.model,'test-model');
 });
});
test('plafonul global oprește AI înainte de provider fără să atingă Core',async()=>{
 let providerCalled=false;
 const billingService={...defaultBilling,reserve:async()=>({allowed:false,reason:'global_monthly_budget_exceeded'})};
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService,providerFactory:()=>({model:'test-model',interpret:async()=>{providerCalled=true;return {kind:'answer'}}})},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'Nu apela AI' })});
  assert.equal(response.status,429);
  assert.equal((await response.json()).code,'global_monthly_budget_exceeded');
  assert.equal(providerCalled,false);
 });
});

test('AI status exposes the authoritative tier and requires its configured quota',async()=>{
 const tierBilling={...defaultBilling,getEntitlement:async()=>({entitlement:'pro',plan_tier:'small',is_active:true,expires_at:null})};
 await withServer({env:{...baseEnv,AI_MONTHLY_BUDGET_USD_SMALL:'0.75'},fetchImpl:authFetch(),billingService:tierBilling},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  const body=await response.json();
  assert.equal(body.planTier,'small');assert.equal(body.planBudgetConfigured,true);assert.equal(body.aiAvailable,true);
 });
 await withServer({env:baseEnv,fetchImpl:authFetch(),billingService:tierBilling},async base=>{
  const response=await fetch(base+'/api/ai/status',{headers:{Authorization:'Bearer valid-token'}});
  const body=await response.json();
  assert.equal(body.planTier,'small');assert.equal(body.planBudgetConfigured,false);assert.equal(body.aiAvailable,false);
 });
});
test('RevenueCat tier product webhook maps to a server-side plan tier',async()=>{
 let received=null;
 const billingService={configured:true,reserve:async()=>({allowed:true}),settle:async()=>({}),
  applyRevenueCatEvent:async value=>{received=value;return {processed:true,active:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_SMALL_PRODUCT_IDS:'collector_small_monthly,collector_small_yearly'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-small',type:'INITIAL_PURCHASE',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'collector_small_monthly',entitlement_ids:['pro'],store:'APP_STORE',expiration_at_ms:1893456000000}})});
  assert.equal(response.status,200);assert.equal(received.isProProduct,true);assert.equal(received.planTier,'small');
 });
});
test('RevenueCat rejects ambiguous product tier mapping instead of guessing',async()=>{
 let called=false;
 const billingService={configured:true,applyRevenueCatEvent:async()=>{called=true;return {processed:true}}};
 const env={...baseEnv,REVENUECAT_WEBHOOK_AUTHORIZATION:'Bearer webhook-secret',REVENUECAT_SMALL_PRODUCT_IDS:'same_product',REVENUECAT_LARGE_PRODUCT_IDS:'same_product'};
 await withServer({env,fetchImpl:authFetch(),billingService},async base=>{
  const response=await fetch(base+'/api/billing/revenuecat-webhook',{method:'POST',
   headers:{Authorization:'Bearer webhook-secret','Content-Type':'application/json'},
   body:JSON.stringify({event:{id:'evt-ambiguous',type:'INITIAL_PURCHASE',app_user_id:'123e4567-e89b-42d3-a456-426614174000',
    product_id:'same_product',entitlement_ids:['pro'],store:'APP_STORE',expiration_at_ms:1893456000000}})});
  assert.equal(response.status,503);assert.equal(called,false);
 });
});

test('AI interpretation sends all three tier allowances to the atomic reservation and fails closed if missing',async()=>{
 let reservation=null,providerCalls=0;
 const billingService={...defaultBilling,reserve:async value=>{reservation=value;return {allowed:false,reason:'plan_budget_not_configured'}}};
 await withServer({env:{...baseEnv,AI_MONTHLY_BUDGET_USD_SMALL:'0.75',AI_MONTHLY_BUDGET_USD_MEDIUM:'2.5',AI_MONTHLY_BUDGET_USD_LARGE:'10'},
  fetchImpl:authFetch(),billingService,providerFactory:()=>{providerCalls++;return {model:'test-model',interpret:async()=>({kind:'answer'})}}},async base=>{
  const response=await fetch(base+'/api/ai/interpret',{method:'POST',headers:{Authorization:'Bearer valid-token','Content-Type':'application/json'},body:JSON.stringify({text:'test'})});
  assert.equal(response.status,503);assert.equal((await response.json()).code,'plan_budget_not_configured');
  assert.equal(reservation.tierBudgetsMicrousd.small,750000);
  assert.equal(reservation.tierBudgetsMicrousd.medium,2500000);
  assert.equal(reservation.tierBudgetsMicrousd.large,10000000);
  assert.equal(providerCalls,0);
 });
});
