'use strict';
(function(root){
 function timestamp(value){
  if(typeof value==='number'&&Number.isFinite(value))return value;
  const raw=String(value??'').trim();
  if(/^\\d+$/.test(raw)){
   const n=Number(raw);
   return raw.length===10?n*1000:n;
  }
  const parsed=Date.parse(raw);
  return Number.isFinite(parsed)?parsed:0;
 }
 function normalize(before,after){
  return timestamp(before?.createdAt)<=timestamp(after?.createdAt)?{before,after}:{before:after,after:before};
 }
 const api={timestamp,normalize};
 root.CollectorPhotoChronology=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
