'use strict';
const http=require('node:http');
const {randomUUID,timingSafeEqual,createHmac}=require('node:crypto');
const {OpenAIProvider}=require('../collector-v11/ai/provider-openai');
const {OpenAITranscriptionProvider,AUDIO_FORMATS}=require('../collector-v11/ai/provider-openai-transcription');
const {safeContext}=require('../collector-v11/ai/context-sanitizer');
const {SupabaseBillingService}=require('./billing-service');
const {resolveRevenueCatProduct,budgetMicrousd:toBudgetMicrousd,configuredTierBudgets,planBudgetConfigured}=require('./plan-catalog');
const {estimateTextCostMicrousd,estimateTranscriptionCostMicrousd,transcriptionRateForModel,globalBudgetMicrousd,ratesForModel}=require('./pricing');
const {probeAudioDurationSeconds}=require('./audio-duration');
const {OpenAIVisionProvider}=require('../collector-v11/ai/provider-openai-vision');
const {MarketplaceService}=require('./marketplace-service');

const MAX_BODY=128*1024;
const MAX_AUDIO_BODY=25*1024*1024;
function configuredAudioBodyLimit(env){const value=Number(env.COLLECTOR_AUDIO_MAX_BYTES);return Number.isFinite(value)&&value>=1024?Math.min(MAX_AUDIO_BODY,Math.floor(value)):MAX_AUDIO_BODY;}
const MAX_VISION_BODY=12*1024*1024;
const MAX_VISION_COMPARE_BODY=24*1024*1024;
const MAX_VISION_IMAGE_BYTES=8*1024*1024;
const MAX_STRIPE_WEBHOOK_BODY=1024*1024;
const MAX_OUTPUT_TOKENS=1800;
const DEFAULT_MAX_CONCURRENT_TRANSCRIPTIONS=4;
// Covers fixed provider instructions and the strict JSON schema, which are billed input too.
const PROVIDER_PROMPT_RESERVE_BYTES=20_000;
function send(res,status,value,extra={}){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});
 res.end(JSON.stringify(value));
}
function monthWindow(now){
 const date=new Date(now),start=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1));
 const end=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1));
 return {periodStart:start.toISOString().slice(0,10),periodEnd:end.toISOString().slice(0,10)};
}
function positiveNumber(value,fallback){const n=Number(value);return Number.isFinite(n)&&n>0?n:fallback}
function marketplaceListingAction(pathname){return pathname.match(/^\/api\/marketplace\/listings\/([0-9a-f-]+)\/(reserve|publish|unpublish)$/i)}
function timestampToIso(value){
 const timestamp=Number(value);
 if(!Number.isFinite(timestamp)||timestamp<=0||timestamp>8.64e15)return null;
 const date=new Date(timestamp);
 return Number.isFinite(date.getTime())?date.toISOString():null;
}
function createCloudServer({env=process.env,fetchImpl=global.fetch,providerFactory=()=>new OpenAIProvider(),transcriptionProviderFactory=null,visionProviderFactory=null,audioDurationProbe=probeAudioDurationSeconds,billingService=null,now=()=>Date.now()}={}){
 const hits=new Map();
 let activeTranscriptions=0;
 const billing=billingService||new SupabaseBillingService({supabaseUrl:env.SUPABASE_URL,serviceRoleKey:env.SUPABASE_SERVICE_ROLE_KEY,fetchImpl});
 const marketplace=new MarketplaceService({env,fetchImpl});
 const makeTranscriptionProvider=transcriptionProviderFactory||(()=>new OpenAITranscriptionProvider({apiKey:env.OPENAI_API_KEY,model:env.OPENAI_TRANSCRIPTION_MODEL||'gpt-transcribe',fetchImpl}));
 const allowedOrigins=new Set(String(env.COLLECTOR_ALLOWED_ORIGINS||'capacitor://localhost,https://localhost,http://localhost').split(',').map(x=>x.trim()).filter(Boolean));
 function cors(req,res){
  const origin=req.headers.origin;
  if(origin&&!allowedOrigins.has(origin))return false;
  if(origin){
   res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
   res.setHeader('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS');
   res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, Accept');
   res.setHeader('Access-Control-Max-Age','600');
  }
  return true;
 }
 async function authenticate(req){
  const token=String(req.headers.authorization||'').match(/^Bearer\s+(.+)$/i)?.[1];
  if(!token)throw Object.assign(new Error('Autentificarea este necesară.'),{status:401});
  if(!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY)throw Object.assign(new Error('Autentificarea cloud nu este configurată.'),{status:503});
  let response;
  try{response=await fetchImpl(env.SUPABASE_URL.replace(/\/+$/,'')+'/auth/v1/user',{headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:'Bearer '+token,Accept:'application/json'}})}
  catch{throw Object.assign(new Error('Serviciul de autentificare nu este disponibil.'),{status:503})}
  if(!response.ok)throw Object.assign(new Error('Sesiunea nu este validă sau a expirat.'),{status:401});
  const user=await response.json();
  if(!user?.id)throw Object.assign(new Error('Sesiunea nu conține un utilizator valid.'),{status:401});
  return String(user.id);
 }
 function rateLimit(userId){
  const timestamp=now(),windowMs=60_000,state=hits.get(userId);
  if(!state||timestamp-state.start>=windowMs){
   const maxUsers=Math.max(1,Math.floor(positiveNumber(env.COLLECTOR_RATE_LIMIT_MAX_USERS,10_000)));
   if(hits.size>=maxUsers){
    for(const [key,value] of hits){if(timestamp-value.start>=windowMs)hits.delete(key)}
    if(hits.size>=maxUsers){const oldest=hits.keys().next();if(!oldest.done)hits.delete(oldest.value)}
   }
   hits.set(userId,{start:timestamp,count:1});return true;
  }
  state.count+=1;return state.count<=20;
 }
 function readAudio(req){
 return new Promise((resolve,reject)=>{
  const declared=Number(req.headers['content-length']||0);
  const limit=configuredAudioBodyLimit(env);
  let size=0,tooLarge=Number.isFinite(declared)&&declared>limit;
  const chunks=[];
  req.on('data',chunk=>{
   size+=chunk.length;
   if(size>limit){tooLarge=true;chunks.length=0;return}
   if(!tooLarge)chunks.push(chunk);
  });
  req.on('end',()=>{
   if(tooLarge){reject(Object.assign(new Error('Audio depășește limita configurată de upload.'),{status:413}));return}
   if(!size){reject(Object.assign(new Error('Fișier audio gol.'),{status:400}));return}
   resolve(Buffer.concat(chunks,size));
  });
  req.on('error',reject);
 });
}
function readJson(req,limit=MAX_BODY){
  return new Promise((resolve,reject)=>{
   let size=0,tooLarge=false;const chunks=[];
   req.on('data',chunk=>{size+=chunk.length;if(size>limit){tooLarge=true;return}chunks.push(chunk)});
   req.on('end',()=>{if(tooLarge){reject(Object.assign(new Error('Cererea este prea mare.'),{status:413}));return}
    try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{reject(Object.assign(new Error('JSON invalid.'),{status:400}))}});
   req.on('error',reject);
  });
 }
 function costMicrousd(inputTokens,outputTokens,model){
  return estimateTextCostMicrousd({inputTokens,outputTokens,model,env}).costMicrousd;
 }
 function budgetReservationOptions(operation){
  return {globalBudgetMicrousd:globalBudgetMicrousd(env),tierBudgetsMicrousd:configuredTierBudgets(env),operation};
 }
 function readRaw(req,limit=MAX_STRIPE_WEBHOOK_BODY){
  return new Promise((resolve,reject)=>{let size=0,tooLarge=false;const chunks=[];
   req.on('data',chunk=>{size+=chunk.length;if(size>limit){tooLarge=true;return}chunks.push(chunk)});
   req.on('end',()=>{if(tooLarge){reject(Object.assign(new Error('Webhook prea mare.'),{status:413}));return}resolve(Buffer.concat(chunks,size))});
   req.on('error',reject);
  });
 }
 function validStripeSignature(rawBody,header,secret){
  if(!secret||!header)return false;
  const fields=new Map(String(header).split(',').map(part=>part.trim().split('=',2)));
  const timestamp=fields.get('t'),signatures=String(header).split(',').map(part=>part.trim()).filter(part=>part.startsWith('v1=')).map(part=>part.slice(3));
  if(!timestamp||!/^\d+$/.test(timestamp)||!signatures.length||Math.abs(Math.floor(now()/1000)-Number(timestamp))>300)return false;
  const expected=createHmac('sha256',secret).update(timestamp+'.').update(rawBody).digest();
  return signatures.some(value=>{if(!/^[a-f0-9]{64}$/i.test(value))return false;const supplied=Buffer.from(value,'hex');return supplied.length===expected.length&&timingSafeEqual(supplied,expected)});
 }
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://collector-api.local');
  if(!cors(req,res)){send(res,403,{error:'Origine nepermisă.'});return}
  if(req.method==='OPTIONS'){res.writeHead(204,{'Cache-Control':'no-store'}).end();return}
  if(req.method==='GET'&&url.pathname==='/'){send(res,200,{ok:true,service:'collector-api',health:'/health'});return}
  if(req.method==='GET'&&(url.pathname==='/health'||url.pathname==='/healthz')){send(res,200,{ok:true,service:'collector-api'});return}
  if(req.method==='POST'&&url.pathname==='/api/billing/revenuecat-webhook'){
   const expected=String(env.REVENUECAT_WEBHOOK_AUTHORIZATION||'');
   const supplied=String(req.headers.authorization||'');
   const validSecret=expected&&supplied&&Buffer.byteLength(expected)===Buffer.byteLength(supplied)&&timingSafeEqual(Buffer.from(expected),Buffer.from(supplied));
   if(!validSecret){send(res,expected?401:503,{error:'Webhook-ul de billing nu este autorizat sau configurat.'});return}
   if(!billing.configured||typeof billing.applyRevenueCatEvent!=='function'){send(res,503,{error:'Persistența evenimentelor de billing nu este configurată.'});return}
   try{
    const payload=await readJson(req),event=payload?.event||{};
    if(typeof event.id!=='string'||typeof event.type!=='string'){send(res,400,{error:'Eveniment RevenueCat invalid.'});return}
    const identityCandidates=[event.app_user_id,event.original_app_user_id,...(Array.isArray(event.aliases)?event.aliases:[])].filter(value=>typeof value==='string');
    const userId=identityCandidates.find(value=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))||null;
    const productId=typeof event.product_id==='string'?event.product_id:null;
    const cancelReason=typeof event.cancel_reason==='string'?event.cancel_reason:null;
    const productAccess=resolveRevenueCatProduct(productId,env);
    const proEntitlement=String(env.REVENUECAT_PRO_ENTITLEMENT_ID||'pro');
    const hasProEntitlement=Array.isArray(event.entitlement_ids)&&event.entitlement_ids.includes(proEntitlement);
    // Revocations and lifecycle events must still reach the ledger when RevenueCat omits entitlement_ids.
    // Product allowlisting remains mandatory for every event.
    const entitlementIndependentEvents=new Set(['CANCELLATION','BILLING_ISSUE','EXPIRATION','REFUND','SUBSCRIPTION_PAUSED','REFUND_REVERSED']);
    const storeMap={APP_STORE:'app_store',MAC_APP_STORE:'app_store',PLAY_STORE:'play_store',PROMOTIONAL:'promotional'};
    const effectiveExpirationMs=event.type==='BILLING_ISSUE'&&Number(event.grace_period_expiration_at_ms)>0
      ?event.grace_period_expiration_at_ms:event.expiration_at_ms;
    // RevenueCat payloads are external input; reject out-of-range dates without retrying forever.
    const expiresAt=timestampToIso(effectiveExpirationMs);
    const eventTimestamp=timestampToIso(event.event_timestamp_ms)||new Date(now()).toISOString();
    const result=await billing.applyRevenueCatEvent({eventId:event.id,userId,eventType:event.type,
      productId,cancelReason,store:storeMap[event.store]||null,expiresAt,eventTimestamp,isProProduct:Boolean(productAccess.allowed&&(hasProEntitlement||entitlementIndependentEvents.has(event.type))),planTier:productAccess.planTier});
    send(res,200,{ok:true,processed:Boolean(result?.processed),duplicate:Boolean(result?.duplicate),ignored:Boolean(result?.ignored),stale:Boolean(result?.stale)});return;
   }catch(error){send(res,503,{error:'Evenimentul de billing nu a putut fi procesat.'});return}
  }
  if(req.method==='POST'&&url.pathname==='/api/marketplace/stripe-webhook'){
   try{
    const raw=await readRaw(req);
    if(!validStripeSignature(raw,req.headers['stripe-signature'],env.STRIPE_WEBHOOK_SECRET)){send(res,401,{error:'Webhook Stripe neautorizat.'});return}
    const event=JSON.parse(raw.toString('utf8'));
    const result=await marketplace.handleStripeEvent(event);
    send(res,200,{received:true,processed:Boolean(result?.processed),ignored:Boolean(result?.ignored),manualReview:Boolean(result?.manualReview)});return;
   }catch(error){send(res,Number(error?.status)||400,{error:'Webhook Stripe invalid sau neprocesabil.'});return}
  }
  const marketplacePath=/^\/api\/marketplace\/(?:status|listings|listings\/[0-9a-f-]+\/(?:reserve|publish|unpublish)|seller\/onboarding|orders|orders\/[0-9a-f-]+\/(?:shipped|confirm-delivery))$/i.test(url.pathname);
  if(req.method==='GET'&&url.pathname==='/api/marketplace/status'){
   const state=marketplace.readiness;
   send(res,200,{enabled:marketplace.configured,countryCurrencies:marketplace.configured?[...state.countryCurrencies.entries()].map(([country,currency])=>({country,currency})):[],reason:marketplace.configured?null:state.reason||'marketplace_not_configured'});return;
  }
  if(!['GET','POST','DELETE'].includes(req.method)||(!['/api/ai/status','/api/ai/interpret','/api/ai/transcribe','/api/ai/vision','/api/ai/vision/compare','/api/account'].includes(url.pathname)&&!marketplacePath)){send(res,404,{error:'Endpoint inexistent.'});return}
  try{
   const userId=await authenticate(req);
   if(!rateLimit(userId)){send(res,429,{error:'Ai atins limita temporară de cereri. Încearcă din nou peste un minut.'});return}
   if(req.method==='DELETE'&&url.pathname==='/api/account'){
    if(!env.SUPABASE_SERVICE_ROLE_KEY){send(res,503,{error:'Ștergerea contului cloud nu este configurată pe server.'});return}
    if(marketplace.configured){
     let prepared;
     try{
      const {encryptAddress}=require('./marketplace-address');
      prepared=await marketplace.rpc('collector_marketplace_prepare_account_deletion',{p_user_id:userId,p_redacted_address_ciphertext:encryptAddress({},env.MARKETPLACE_ADDRESS_ENCRYPTION_KEY)});
     }catch{send(res,503,{error:'Ștergerea contului nu este disponibilă momentan. Datele marketplace nu au fost modificate.'});return}
     if(!prepared?.deletable){send(res,409,{error:'Contul are comenzi marketplace încă active. Finalizează sau soluționează comenzile înainte de ștergerea contului.',code:'marketplace_orders_require_action'});return}
    }
    let deleted;
    try{deleted=await fetchImpl(env.SUPABASE_URL.replace(/\/+$/,'')+'/auth/v1/admin/users/'+encodeURIComponent(userId),{method:'DELETE',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,Accept:'application/json'}})}
    catch{send(res,502,{error:'Nu am putut contacta serviciul de ștergere a contului.'});return}
    if(!deleted.ok){send(res,502,{error:'Serviciul cloud nu a putut șterge contul.'});return}
    res.writeHead(204,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end();return;
   }
   if(marketplacePath){
    try{
     if(req.method==='GET'&&url.pathname==='/api/marketplace/listings'){
      const listings=url.searchParams.get('role')==='seller'?await marketplace.getMyListings({userId}):await marketplace.browseListings({country:url.searchParams.get('country'),currency:url.searchParams.get('currency'),limit:url.searchParams.get('limit'),offset:url.searchParams.get('offset')});
      send(res,200,{listings});return;
     }
     if(req.method==='GET'&&url.pathname==='/api/marketplace/orders'){
      const role=url.searchParams.get('role')||'buyer';
      const orders=await marketplace.getOrders({userId,role});send(res,200,{orders});return;
     }
     if(req.method==='POST'&&url.pathname==='/api/marketplace/seller/onboarding'){
      const body=await readJson(req);const link=await marketplace.createSellerOnboarding({userId,country:body.country});send(res,200,link);return;
     }
     if(req.method==='POST'&&url.pathname==='/api/marketplace/listings'){
      const body=await readJson(req);const listing=await marketplace.createListing({userId,listing:body.listing});send(res,201,{listing});return;
     }
     const listingAction=marketplaceListingAction(url.pathname);
     if(req.method==='POST'&&listingAction){
      if(listingAction[2]==='reserve'){const body=await readJson(req);const result=await marketplace.confirmLocalReservation({userId,listingId:listingAction[1],quantity:body.quantity,intentKey:body.intentKey});send(res,200,result);return}
      const result=listingAction[2]==='publish'?await marketplace.publishListing({userId,listingId:listingAction[1]}):await marketplace.unpublishListing({userId,listingId:listingAction[1]});send(res,200,result);return
     }
     if(req.method==='POST'&&url.pathname==='/api/marketplace/orders'){
      const body=await readJson(req);const order=await marketplace.createOrder({userId,requestId:body.requestId,listingId:body.listingId,quantity:body.quantity,shippingCountry:body.shippingCountry,address:body.address});send(res,201,order);return;
     }
     const shipped=url.pathname.match(/^\/api\/marketplace\/orders\/([0-9a-f-]+)\/shipped$/i);
     if(req.method==='POST'&&shipped){const body=await readJson(req);const result=await marketplace.markShipped({userId,orderId:shipped[1],carrier:body.carrier,trackingReference:body.trackingReference});send(res,200,result);return}
     const confirmDelivery=url.pathname.match(/^\/api\/marketplace\/orders\/([0-9a-f-]+)\/confirm-delivery$/i);
     if(req.method==='POST'&&confirmDelivery){const result=await marketplace.releaseAfterBuyerConfirmation({userId,orderId:confirmDelivery[1]});send(res,200,result);return}
     send(res,405,{error:'Metodă nepermisă.'});return;
    }catch(error){
     const status=Number(error?.status)||500;
     send(res,status,status<500?{error:error.message,code:error.code||'marketplace_request_invalid'}:{error:'Marketplace-ul nu a putut procesa cererea.',code:error.code||'marketplace_unavailable'});return;
    }
   }
   if(req.method==='POST'&&url.pathname==='/api/ai/transcribe'){
    const contentType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
    if(!AUDIO_FORMATS[contentType]){send(res,415,{error:'Format audio neacceptat.'});return}
    if(!env.OPENAI_API_KEY){send(res,503,{error:'Providerul OpenAI pentru transcriere nu este configurat.'});return}
    if(!billing.configured||typeof billing.reserve!=='function'||typeof billing.settle!=='function'){send(res,503,{error:'Verificarea abonamentului și bugetului pentru transcriere nu este configurată.'});return}
    const maxRequestUsd=Number(env.OPENAI_TRANSCRIPTION_MAX_REQUEST_USD);
    if(!Number.isFinite(maxRequestUsd)||maxRequestUsd<=0||maxRequestUsd*1_000_000>Number.MAX_SAFE_INTEGER){send(res,503,{error:'Plafonul de cost pentru o transcriere nu este configurat corect.'});return}
    try{transcriptionRateForModel(env.OPENAI_TRANSCRIPTION_MODEL||'gpt-transcribe',env)}
    catch{send(res,503,{error:'Nu există un tarif verificat pentru modelul de transcriere configurat.'});return}
    const maxConcurrent=Math.max(1,Math.min(8,Math.floor(positiveNumber(env.COLLECTOR_TRANSCRIPTION_MAX_CONCURRENCY,DEFAULT_MAX_CONCURRENT_TRANSCRIPTIONS))));
    if(activeTranscriptions>=maxConcurrent){send(res,429,{error:'Sunt prea multe transcrieri simultane. Încearcă din nou în câteva momente.'});return}
    activeTranscriptions++;
    try{
     const audio=await readAudio(req);
     const transcriptionModel=env.OPENAI_TRANSCRIPTION_MODEL||'gpt-transcribe';
     const durationSeconds=await audioDurationProbe(audio,contentType);
     const estimate=estimateTranscriptionCostMicrousd({durationSeconds,model:transcriptionModel,env});
     const reserveMicrousd=estimate.costMicrousd;
     if(reserveMicrousd>Math.ceil(maxRequestUsd*1_000_000)){
      send(res,413,{error:'Înregistrarea depășește durata maximă permisă de plafonul de cost configurat.',code:'transcription_cost_cap_exceeded',durationSeconds,maxRequestUsd});return;
     }
     const budgetMicrousd=toBudgetMicrousd(env.AI_MONTHLY_BUDGET_USD===undefined?1:env.AI_MONTHLY_BUDGET_USD);
     const {periodStart,periodEnd}=monthWindow(now()),requestId=randomUUID();
     const reservation=await billing.reserve({userId,requestId,periodStart,periodEnd,budgetMicrousd,reserveMicrousd,...budgetReservationOptions('transcribe')});
     if(!reservation?.allowed){
      const reason=reservation?.reason;
      if(reason==='plan_budget_not_configured'){send(res,503,{error:'Limita AI pentru acest plan nu este configurată încă.',code:reason});return}
      if(reason==='subscription_required'){send(res,403,{error:'Collector Pro este necesar pentru transcrierea AI.',code:'subscription_required'});return}
      if(reason==='monthly_budget_exceeded'){send(res,429,{error:'Ai atins bugetul AI inclus în abonament pentru această lună.',code:'monthly_budget_exceeded'});return}
      if(reason==='global_monthly_budget_exceeded'){send(res,429,{error:'Bugetul AI global al aplicației pentru această lună a fost atins. Funcțiile locale rămân disponibile.',code:'global_monthly_budget_exceeded'});return}
      send(res,409,{error:'Transcrierea nu a putut fi rezervată în siguranță.',code:reason||'reservation_rejected'});return;
     }
     let transcriptionProvider=null,result=null;
     try{
      transcriptionProvider=await makeTranscriptionProvider();
      result=await transcriptionProvider.transcribe({audio,contentType});
     }catch(error){
      try{await billing.settle({userId,requestId,actualMicrousd:0,inputTokens:0,outputTokens:0,model:transcriptionProvider?.model||env.OPENAI_TRANSCRIPTION_MODEL||'gpt-transcribe',failed:true})}catch{}
      throw error;
     }
     // The transcription API does not expose usage tokens; charge by the server-verified audio duration.
     const settled=await billing.settle({userId,requestId,actualMicrousd:reserveMicrousd,inputTokens:0,outputTokens:0,model:transcriptionProvider?.model||env.OPENAI_TRANSCRIPTION_MODEL||'gpt-transcribe'});
     send(res,200,{provider:'openai',model:transcriptionProvider?.model||env.OPENAI_TRANSCRIPTION_MODEL||'gpt-transcribe',text:result.text,
      usage:{durationSeconds,estimatedCostUsd:reserveMicrousd/1_000_000,transcriptionCostCapUsd:maxRequestUsd,pricingSource:estimate.rates.source,monthlyBudgetUsd:budgetMicrousd/1_000_000,usedUsd:Number(settled?.used_microusd||0)/1_000_000}});
    }finally{activeTranscriptions=Math.max(0,activeTranscriptions-1)}
    return;
   }
   if(req.method==='POST'&&url.pathname==='/api/ai/vision'){
    if(!env.OPENAI_API_KEY){send(res,503,{error:'Providerul OpenAI Vision nu este configurat.'});return}
    if(!billing.configured||typeof billing.reserve!=='function'||typeof billing.settle!=='function'){send(res,503,{error:'Verificarea abonamentului și bugetului AI nu este configurată.'});return}
    const ceiling=Number(env.OPENAI_VISION_MAX_REQUEST_USD||0.05);if(!Number.isFinite(ceiling)||ceiling<=0||ceiling>1){send(res,503,{error:'Plafonul de cost pentru Vision nu este configurat corect.'});return}
    if(!String(req.headers['content-type']||'').toLowerCase().includes('application/json')){send(res,415,{error:'Content-Type trebuie să fie application/json.'});return}
    const body=await readJson(req,MAX_VISION_BODY),imageDataUrl=body.imageDataUrl;
    const match=typeof imageDataUrl==='string'?imageDataUrl.match(/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/i):null;
    if(!match){send(res,400,{error:'Fotografia trebuie să fie JPEG, PNG, WebP sau GIF validă.'});return}
    const imageBytes=Buffer.from(match[2],'base64');if(!imageBytes.length||imageBytes.length>MAX_VISION_IMAGE_BYTES||imageBytes.toString('base64')!==match[2]){send(res,413,{error:'Fotografia depășește limita de 8 MB sau este invalidă.'});return}
    const entity={name:typeof body.entity?.name==='string'?body.entity.name.slice(0,120):'',type:typeof body.entity?.type==='string'?body.entity.type.slice(0,80):''};
    const inputEstimate=12_000,outputEstimate=1_200,budgetMicrousd=toBudgetMicrousd(env.AI_MONTHLY_BUDGET_USD===undefined?1:env.AI_MONTHLY_BUDGET_USD),reserveMicrousd=Math.ceil(ceiling*1_000_000);
    const {periodStart,periodEnd}=monthWindow(now()),requestId=randomUUID();
    const reservation=await billing.reserve({userId,requestId,periodStart,periodEnd,budgetMicrousd,reserveMicrousd,...budgetReservationOptions('vision')});
    if(!reservation?.allowed){const reason=reservation?.reason;if(reason==='plan_budget_not_configured'){send(res,503,{error:'Limita AI pentru acest plan nu este configurată încă.',code:reason});return}if(reason==='subscription_required'){send(res,403,{error:'Collector Pro este necesar pentru analiza fotografiilor.',code:'subscription_required'});return}if(reason==='monthly_budget_exceeded'){send(res,429,{error:'Ai atins bugetul AI inclus în abonament pentru această lună.',code:'monthly_budget_exceeded'});return}if(reason==='global_monthly_budget_exceeded'){send(res,429,{error:'Bugetul AI global al aplicației pentru această lună a fost atins. Funcțiile locale rămân disponibile.',code:'global_monthly_budget_exceeded'});return}send(res,409,{error:'Analiza nu a putut fi rezervată în siguranță.',code:reason||'reservation_rejected'});return}
    let visionProvider=null,result=null;try{visionProvider=visionProviderFactory?visionProviderFactory():new OpenAIVisionProvider({apiKey:env.OPENAI_API_KEY,model:env.OPENAI_VISION_MODEL||env.OPENAI_MODEL||'gpt-6.2-sol',fetchImpl});result=await visionProvider.analyze({imageDataUrl,entity,locale:['ro-RO','en-GB'].includes(body.locale)?body.locale:'ro-RO'})}
    catch(error){try{await billing.settle({userId,requestId,actualMicrousd:0,inputTokens:0,outputTokens:0,model:visionProvider?.model||env.OPENAI_VISION_MODEL||'gpt-6.2-sol',failed:true})}catch{}throw error}
    const usage=result.usage||{},inputTokens=Number.isInteger(usage.inputTokens)&&usage.inputTokens>0?usage.inputTokens:inputEstimate,outputTokens=Number.isInteger(usage.outputTokens)&&usage.outputTokens>0?usage.outputTokens:outputEstimate,actualMicrousd=costMicrousd(inputTokens,outputTokens,visionProvider.model);
    const settled=await billing.settle({userId,requestId,actualMicrousd,inputTokens,outputTokens,model:visionProvider.model});
    const analysis={...result};delete analysis.usage;send(res,200,{provider:'openai',model:visionProvider.model,analysis,usage:{inputTokens,outputTokens,estimatedCostUsd:actualMicrousd/1_000_000,usageSource:(usage.inputTokens>0&&usage.outputTokens>0)?'provider_reported':'conservative_fallback',maxRequestUsd:ceiling,monthlyBudgetUsd:budgetMicrousd/1_000_000,usedUsd:Number(settled?.used_microusd||0)/1_000_000}});return;
   }
   if(req.method==='POST'&&url.pathname==='/api/ai/vision/compare'){
    if(!env.OPENAI_API_KEY){send(res,503,{error:'Providerul OpenAI Vision nu este configurat.'});return}
    if(!String(req.headers['content-type']||'').toLowerCase().includes('application/json')){send(res,415,{error:'Content-Type trebuie să fie application/json.'});return}
    if(!billing.configured||typeof billing.reserve!=='function'||typeof billing.settle!=='function'){send(res,503,{error:'Verificarea abonamentului și bugetului AI nu este configurată.'});return}
    const ceiling=Number(env.OPENAI_VISION_COMPARE_MAX_REQUEST_USD||0.08);if(!Number.isFinite(ceiling)||ceiling<=0||ceiling>1){send(res,503,{error:'Plafonul de cost Vision Compare nu este configurat corect.'});return}
    const body=await readJson(req,MAX_VISION_COMPARE_BODY);
    const urls=[body.beforeDataUrl,body.afterDataUrl],matches=urls.map(v=>typeof v==='string'?v.match(/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/i):null);
    if(matches.some(x=>!x)){send(res,400,{error:'Ambele fotografii trebuie să fie imagini valide.'});return}
    const buffers=matches.map(m=>Buffer.from(m[2],'base64'));if(buffers.some((b,i)=>!b.length||b.length>MAX_VISION_IMAGE_BYTES||b.toString('base64')!==matches[i][2])){send(res,413,{error:'Fiecare fotografie trebuie să fie validă și sub 8 MB.'});return}
    const entity={name:typeof body.entity?.name==='string'?body.entity.name.slice(0,120):'',type:typeof body.entity?.type==='string'?body.entity.type.slice(0,80):''};
    const budgetMicrousd=toBudgetMicrousd(env.AI_MONTHLY_BUDGET_USD===undefined?1:env.AI_MONTHLY_BUDGET_USD),reserveMicrousd=Math.ceil(ceiling*1_000_000),{periodStart,periodEnd}=monthWindow(now()),requestId=randomUUID();
    const reservation=await billing.reserve({userId,requestId,periodStart,periodEnd,budgetMicrousd,reserveMicrousd,...budgetReservationOptions('vision_compare')});
    if(!reservation?.allowed){const reason=reservation?.reason;if(reason==='plan_budget_not_configured'){send(res,503,{error:'Limita AI pentru acest plan nu este configurată încă.',code:reason});return}if(reason==='subscription_required'){send(res,403,{error:'Collector Pro este necesar pentru comparația fotografiilor.',code:'subscription_required'});return}if(reason==='monthly_budget_exceeded'){send(res,429,{error:'Bugetul AI lunar inclus în abonament a fost atins.',code:'monthly_budget_exceeded'});return}if(reason==='global_monthly_budget_exceeded'){send(res,429,{error:'Bugetul AI global al aplicației pentru această lună a fost atins. Funcțiile locale rămân disponibile.',code:'global_monthly_budget_exceeded'});return}send(res,409,{error:'Comparația nu a putut fi rezervată în siguranță.',code:reason||'reservation_rejected'});return}
    let visionProvider=null,result=null;try{visionProvider=visionProviderFactory?visionProviderFactory():new OpenAIVisionProvider({apiKey:env.OPENAI_API_KEY,model:env.OPENAI_VISION_MODEL||env.OPENAI_MODEL||'gpt-6.2-sol',fetchImpl});result=await visionProvider.compare({beforeDataUrl:urls[0],afterDataUrl:urls[1],entity,locale:/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/.test(String(body.locale||''))?String(body.locale).slice(0,35):'ro-RO'})}
    catch(error){try{await billing.settle({userId,requestId,actualMicrousd:0,inputTokens:0,outputTokens:0,model:visionProvider?.model||env.OPENAI_VISION_MODEL||'gpt-6.2-sol',failed:true})}catch{}throw error}
    const usage=result.usage||{},inputTokens=Number.isInteger(usage.inputTokens)&&usage.inputTokens>0?usage.inputTokens:24_000,outputTokens=Number.isInteger(usage.outputTokens)&&usage.outputTokens>0?usage.outputTokens:1_400,actualMicrousd=costMicrousd(inputTokens,outputTokens,visionProvider.model),settled=await billing.settle({userId,requestId,actualMicrousd,inputTokens,outputTokens,model:visionProvider.model});
    const comparison={...result};delete comparison.usage;send(res,200,{provider:'openai',model:visionProvider.model,comparison,usage:{inputTokens,outputTokens,estimatedCostUsd:actualMicrousd/1_000_000,maxRequestUsd:ceiling,monthlyBudgetUsd:budgetMicrousd/1_000_000,usedUsd:Number(settled?.used_microusd||0)/1_000_000}});return;
   }
   if(req.method==='GET'&&url.pathname==='/api/ai/status'){
    const providerConfigured=Boolean(env.OPENAI_API_KEY),billingConfigured=Boolean(billing.configured);
    const entitlement=billingConfigured&&typeof billing.getEntitlement==='function'?await billing.getEntitlement(userId):null;
    const hasPro=Boolean(entitlement?.entitlement==='pro'&&entitlement.is_active&&
      (!entitlement.expires_at||new Date(entitlement.expires_at).getTime()>now()));
    const {periodStart}=monthWindow(now());
    const usage=hasPro&&typeof billing.getUsage==='function'?await billing.getUsage(userId,periodStart):null;
    const usageSummary=usage?{
      budgetUsd:Number(usage.budget_microusd||0)/1_000_000,
      usedUsd:Number(usage.used_microusd||0)/1_000_000,
      reservedUsd:Number(usage.reserved_microusd||0)/1_000_000,
      remainingUsd:Math.max(0,Number(usage.budget_microusd||0)-Number(usage.used_microusd||0)-Number(usage.reserved_microusd||0))/1_000_000,
      periodEnd:usage.period_end
    }:null;
    let modelPricing=null,modelPricingConfigured=true;
    try{modelPricing=ratesForModel(env.OPENAI_MODEL||'gpt-6.2-sol',env)}catch{modelPricingConfigured=false}
    const planTier=hasPro?(entitlement?.plan_tier||null):null;
    const planConfigured=hasPro&&planBudgetConfigured(planTier,env);
    const configured=providerConfigured&&billingConfigured&&hasPro&&planConfigured&&modelPricingConfigured;
    const transcriptionMaxRequestUsd=Number(env.OPENAI_TRANSCRIPTION_MAX_REQUEST_USD);
    const transcriptionModel=env.OPENAI_TRANSCRIPTION_MODEL||'gpt-transcribe';
    let transcriptionPricingConfigured=true;
    try{transcriptionRateForModel(transcriptionModel,env)}catch{transcriptionPricingConfigured=false}
    const transcriptionConfigured=providerConfigured&&billingConfigured&&transcriptionPricingConfigured&&Number.isFinite(transcriptionMaxRequestUsd)&&transcriptionMaxRequestUsd>0;
    const visionMaxRequestUsd=Number(env.OPENAI_VISION_MAX_REQUEST_USD||0.05),visionConfigured=providerConfigured&&billingConfigured&&Number.isFinite(visionMaxRequestUsd)&&visionMaxRequestUsd>0&&visionMaxRequestUsd<=1;
    const visionCompareMaxRequestUsd=Number(env.OPENAI_VISION_COMPARE_MAX_REQUEST_USD||0.08),visionCompareConfigured=providerConfigured&&billingConfigured&&Number.isFinite(visionCompareMaxRequestUsd)&&visionCompareMaxRequestUsd>0&&visionCompareMaxRequestUsd<=1;
    send(res,200,{provider:'openai',configured,aiAvailable:configured,transcriptionAvailable:transcriptionConfigured&&hasPro&&planConfigured,transcriptionConfigured,transcriptionMaxRequestUsd:transcriptionConfigured?transcriptionMaxRequestUsd:null,visionAvailable:visionConfigured&&hasPro&&planConfigured,visionConfigured,visionMaxRequestUsd:visionConfigured?visionMaxRequestUsd:null,visionCompareAvailable:visionCompareConfigured&&hasPro&&planConfigured,visionCompareConfigured,visionCompareMaxRequestUsd:visionCompareConfigured?visionCompareMaxRequestUsd:null,providerConfigured,billingConfigured,
      entitlement:hasPro?'pro':'free',planTier,planBudgetConfigured:planConfigured,subscriptionExpiresAt:hasPro?entitlement.expires_at||null:null,
      aiUsage:usageSummary,accountDeletionEnabled:Boolean(env.SUPABASE_SERVICE_ROLE_KEY),
      model:env.OPENAI_MODEL||'gpt-6.2-sol',pricing:modelPricing,pricingConfigured:modelPricingConfigured,globalAiBudgetRon:positiveNumber(env.AI_GLOBAL_MONTHLY_BUDGET_RON,200)});return;
   }
   if(req.method!=='POST'){send(res,405,{error:'Metodă nepermisă.'});return}
   if(!String(req.headers['content-type']||'').toLowerCase().includes('application/json')){send(res,415,{error:'Content-Type trebuie să fie application/json.'});return}
   const body=await readJson(req);
   if(typeof body.text!=='string'||!body.text.trim()||body.text.length>8000){send(res,400,{error:'Textul trebuie să aibă între 1 și 8000 de caractere.'});return}
   if(!env.OPENAI_API_KEY){send(res,503,{error:'Providerul OpenAI nu este configurat pe server.'});return}
   if(!billing.configured){send(res,503,{error:'Verificarea abonamentului și bugetului AI nu este configurată.'});return}

   const context=safeContext(body.context||{});
   const inputBytes=Buffer.byteLength(body.text+JSON.stringify(context),'utf8');
   if(inputBytes>96*1024){send(res,413,{error:'Contextul pentru AI depășește limita sigură.'});return}
   // Reserve using a conservative one-token-per-byte upper estimate; settle with OpenAI's reported token usage.
   const inputEstimate=Math.max(1,inputBytes+PROVIDER_PROMPT_RESERVE_BYTES);
   const pricingModel=env.OPENAI_MODEL||'gpt-6.2-sol';
    const reserveMicrousd=costMicrousd(inputEstimate,MAX_OUTPUT_TOKENS,pricingModel);
   const budgetMicrousd=toBudgetMicrousd(env.AI_MONTHLY_BUDGET_USD===undefined?1:env.AI_MONTHLY_BUDGET_USD);
   const {periodStart,periodEnd}=monthWindow(now());
   const requestId=randomUUID();
   const reservation=await billing.reserve({userId,requestId,periodStart,periodEnd,budgetMicrousd,reserveMicrousd,...budgetReservationOptions('interpret')});
   if(!reservation?.allowed){
    const reason=reservation?.reason;
    if(reason==='plan_budget_not_configured'){send(res,503,{error:'Limita AI pentru acest plan nu este configurată încă.',code:reason});return}
    if(reason==='subscription_required'){send(res,403,{error:'Collector Pro este necesar pentru interpretarea AI.',code:'subscription_required'});return}
    if(reason==='monthly_budget_exceeded'){send(res,429,{error:'Ai atins bugetul AI inclus în abonament pentru această lună.',code:'monthly_budget_exceeded'});return}
    if(reason==='global_monthly_budget_exceeded'){send(res,429,{error:'Bugetul AI global al aplicației pentru această lună a fost atins. Funcțiile locale rămân disponibile.',code:'global_monthly_budget_exceeded'});return}
    send(res,409,{error:'Cererea AI nu a putut fi rezervată în siguranță.',code:reason||'reservation_rejected'});return;
   }
   let provider=null,interpretation=null;
   try{
    provider=await providerFactory();
    interpretation=await provider.interpret({text:body.text,context});
   }catch(error){
    try{await billing.settle({userId,requestId,actualMicrousd:0,inputTokens:0,outputTokens:0,
      model:provider?.model||env.OPENAI_MODEL||'gpt-6.2-sol',failed:true})}catch{}
    throw error;
   }
   const usage=interpretation?.usage||{};
   const inputTokens=Number.isInteger(usage.inputTokens)&&usage.inputTokens>0?usage.inputTokens:inputEstimate;
   const outputTokens=Number.isInteger(usage.outputTokens)&&usage.outputTokens>0?usage.outputTokens:MAX_OUTPUT_TOKENS;
   const actualMicrousd=costMicrousd(inputTokens,outputTokens,provider?.model||env.OPENAI_MODEL||'gpt-6.2-sol');
   // If settlement fails, keep the reservation locked; never release budget after a billable OpenAI response.
   const settled=await billing.settle({userId,requestId,actualMicrousd,inputTokens,outputTokens,
     model:provider?.model||env.OPENAI_MODEL||'gpt-6.2-sol'});
   send(res,200,{provider:'openai',model:provider?.model||env.OPENAI_MODEL||'gpt-6.2-sol',
     interpretation,usage:{inputTokens,outputTokens,estimatedCostUsd:actualMicrousd/1_000_000,usageSource:(usage.inputTokens>0||usage.outputTokens>0)?'provider_reported':'conservative_fallback',
     monthlyBudgetUsd:budgetMicrousd/1_000_000,usedUsd:Number(settled?.used_microusd||0)/1_000_000}});

  }catch(error){
   const status=Number(error?.status)||502;
   send(res,status,{error:status>=500?'Serviciul Collector AI nu a putut procesa cererea. Încearcă din nou mai târziu.':error.message});
  }
 });
 return server;
}
if(require.main===module){
 const server=createCloudServer();
 const port=Number(process.env.PORT||8080);
 server.listen(port,'0.0.0.0',()=>process.stdout.write('Collector cloud API listening on '+port+'\n'));
}
module.exports={createCloudServer,marketplaceListingAction,MAX_BODY,MAX_AUDIO_BODY,MAX_VISION_BODY,MAX_VISION_COMPARE_BODY,MAX_VISION_IMAGE_BYTES,monthWindow};
