'use strict';
(function(root){
 function timestamp(value){
  if(typeof value==='number'&&Number.isFinite(value))return value<100000000000?value*1000:value;
  const raw=String(value??'').trim();
  if(/^\\d+$/.test(raw)){
   const n=Number(raw);
   if(!Number.isFinite(n))return null;
   return n<100000000000?n*1000:n;
  }
  const parsed=Date.parse(raw);
  return Number.isFinite(parsed)?parsed:null;
 }
 function compare(a,b){
  const left=timestamp(a?.createdAt),right=timestamp(b?.createdAt);
  if(left===null||right===null||left===right)return 0;
  return left<right?-1:1;
 }
 function normalize(before,after){
  const order=compare(before,after);
  return order<=0?{before,after}:{before:after,after:before};
 }
 const api={timestamp,compare,normalize};
 root.CollectorPhotoChronology=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
