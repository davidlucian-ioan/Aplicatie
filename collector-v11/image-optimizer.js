'use strict';
(function(root){
 const MAX_EDGE=2048, MAX_LOSSLESS_PIXELS=16_000_000, MIN_SAVING_RATIO=0.05, PHOTO_QUALITIES=[0.9,0.86,0.82,0.78];
 function blobFromCanvas(canvas,type,quality){return new Promise(resolve=>{try{canvas.toBlob(blob=>resolve(blob||null),type,quality)}catch{resolve(null)}})}
 async function optimizeImage(file,options={}){
  if(!file||typeof file.size!=='number'||typeof file.type!=='string'||!file.type.startsWith('image/'))throw new TypeError('Fișierul nu este o imagine validă.');
  const maxEdge=Math.max(256,Math.min(4096,Number(options.maxEdge)||MAX_EDGE));
  if(file.type==='image/svg+xml'||file.type==='image/gif')return {blob:file,optimized:false,reason:'format-not-optimized',originalBytes:file.size,optimizedBytes:file.size,width:null,height:null};
  if(typeof root.createImageBitmap!=='function'||typeof document==='undefined')return {blob:file,optimized:false,reason:'unsupported',originalBytes:file.size,optimizedBytes:file.size,width:null,height:null};
  let bitmap=null;
  try{
   bitmap=await root.createImageBitmap(file);
   const width=bitmap.width,height=bitmap.height;
   if(!width||!height)return {blob:file,optimized:false,reason:'invalid-dimensions',originalBytes:file.size,optimizedBytes:file.size,width,height};
   if(file.type==='image/png'&&width*height>MAX_LOSSLESS_PIXELS)return {blob:file,optimized:false,reason:'png-too-large-lossless',originalBytes:file.size,optimizedBytes:file.size,width,height};
   const losslessSource=file.type==='image/png',scale=losslessSource?1:Math.min(1,maxEdge/Math.max(width,height)),outWidth=Math.max(1,Math.round(width*scale)),outHeight=Math.max(1,Math.round(height*scale));
   if(scale===1&&file.size<256*1024)return {blob:file,optimized:false,reason:'already-small',originalBytes:file.size,optimizedBytes:file.size,width,height};
   const canvas=document.createElement('canvas');canvas.width=outWidth;canvas.height=outHeight;
   const context=canvas.getContext('2d',{alpha:true});if(!context)return {blob:file,optimized:false,reason:'canvas-unavailable',originalBytes:file.size,optimizedBytes:file.size,width,height};
   context.drawImage(bitmap,0,0,outWidth,outHeight);
   const outputType=losslessSource?'image/png':'image/webp',candidates=losslessSource?[null]:PHOTO_QUALITIES;
   let best=null,bestQuality=null;
   for(const quality of candidates){
    const candidate=await blobFromCanvas(canvas,outputType,quality);
    if(!candidate||candidate.type!==outputType||candidate.size<=0)continue;
    if(!best||candidate.size<best.size){best=candidate;bestQuality=quality}
    if(!losslessSource&&candidate.size<=file.size*(1-MIN_SAVING_RATIO))break;
   }
   if(!best||best.size>file.size*(1-MIN_SAVING_RATIO))return {blob:file,optimized:false,reason:'insufficient-savings',originalBytes:file.size,optimizedBytes:file.size,width,height};
   return {blob:best,optimized:true,reason:scale<1?'resize-and-compress':'compress',originalBytes:file.size,optimizedBytes:best.size,width:outWidth,height:outHeight,mimeType:outputType,quality:bestQuality};
  }catch(error){return {blob:file,optimized:false,reason:'optimization-failed',error,originalBytes:file.size,optimizedBytes:file.size,width:null,height:null}}
  finally{try{bitmap?.close?.()}catch{}}
 }
 root.CollectorImageOptimizer=Object.freeze({optimizeImage,MAX_EDGE,MAX_LOSSLESS_PIXELS,MIN_SAVING_RATIO,PHOTO_QUALITIES});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.CollectorImageOptimizer;
})(typeof window!=='undefined'?window:globalThis);
