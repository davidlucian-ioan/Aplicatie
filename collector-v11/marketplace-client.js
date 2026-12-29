(function(root){
 'use strict';
 function base(){return String(root.CollectorConfig?.apiBaseUrl||'').trim().replace(/\/+$/,'')}
 async function request(path,{method='GET',body,auth=true}={}){
  if(root.Capacitor?.isNativePlatform?.()&&!base())throw new Error('Backend-ul Collector nu este configurat pentru marketplace.');
  const headers={Accept:'application/json'};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(auth){const token=await root.CollectorAuth?.getAccessToken?.();if(!token)throw new Error('Activează serviciile cloud din Audit & date pentru a folosi marketplace-ul.');headers.Authorization='Bearer '+token;}
  const response=await fetch((base()||'')+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'Cererea marketplace nu a reușit.');
  return result;
 }
 function requestId(){return root.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)})}
 root.CollectorMarketplace=Object.freeze({
  status:()=>request('/api/marketplace/status',{auth:false}),
  browse:({country,currency,limit=50,offset=0})=>request('/api/marketplace/listings?'+new URLSearchParams({country,currency,limit:String(limit),offset:String(offset)})),
  myListings:()=>request('/api/marketplace/listings?role=seller'),
  onboarding:country=>request('/api/marketplace/seller/onboarding',{method:'POST',body:{country}}),
  createListing:listing=>request('/api/marketplace/listings',{method:'POST',body:{listing}}),
  newOrderRequestId:requestId,
  publishListing:listingId=>request('/api/marketplace/listings/'+encodeURIComponent(listingId)+'/publish',{method:'POST',body:{}}),
  confirmLocalReservation:(listingId,quantity,intentKey)=>request('/api/marketplace/listings/'+encodeURIComponent(listingId)+'/reserve',{method:'POST',body:{quantity,intentKey}}),
  unpublishListing:listingId=>request('/api/marketplace/listings/'+encodeURIComponent(listingId)+'/unpublish',{method:'POST',body:{}}),
  createOrder:input=>request('/api/marketplace/orders',{method:'POST',body:{...input,requestId:input.requestId||requestId()}}),
  orders:role=>request('/api/marketplace/orders?role='+encodeURIComponent(role)),
  markShipped:(orderId,carrier,trackingReference)=>request('/api/marketplace/orders/'+encodeURIComponent(orderId)+'/shipped',{method:'POST',body:{carrier,trackingReference}}),
  confirmDelivery:orderId=>request('/api/marketplace/orders/'+encodeURIComponent(orderId)+'/confirm-delivery',{method:'POST',body:{}})
 });
})(typeof window!=='undefined'?window:globalThis);
