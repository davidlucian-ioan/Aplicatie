'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {optimizeImage,MAX_EDGE}=require('./image-optimizer');

function mockBrowser({width=4000,height=3000,webpSizes=[500000,450000,420000,400000],unsupported=false}={}){
 let bitmapClosed=false,drawn=null,canvasCreated=null;
 global.createImageBitmap=async()=>({width,height,close(){bitmapClosed=true}});
 global.document={createElement(type){assert.equal(type,'canvas');const canvas={width:0,height:0,getContext(){return {drawImage(_bitmap,_x,_y,w,h){drawn={w,h}}}},toBlob(callback,mime,quality){canvasCreated={mime,quality,width:this.width,height:this.height};callback(unsupported?new Blob(['png'],{type:'image/png'}):new Blob([new Uint8Array(webpSizes.shift()||1)],{type:'image/webp'}))}};return canvas}};
 return ()=>({bitmapClosed:()=>bitmapClosed,drawn:()=>drawn,canvasCreated:()=>canvasCreated});
}
test('optimizes large photo to WebP and downsizes longest edge while closing bitmap',async()=>{
 const inspect=mockBrowser(),file=new Blob([new Uint8Array(2_000_000)],{type:'image/jpeg'});
 const result=await optimizeImage(file);
 assert.equal(result.optimized,true);assert.equal(result.blob.type,'image/webp');
 assert.equal(result.width,MAX_EDGE);assert.equal(result.height,Math.round(3000*MAX_EDGE/4000));
 assert.ok(result.optimizedBytes<result.originalBytes);assert.equal(inspect().bitmapClosed(),true);
});
test('keeps original when compression does not save at least five percent',async()=>{
 mockBrowser({width:1000,height:700,webpSizes:[990000,980000,970000,960000]});
 const file=new Blob([new Uint8Array(1_000_000)],{type:'image/jpeg'});
 const result=await optimizeImage(file);
 assert.equal(result.optimized,false);assert.equal(result.reason,'insufficient-savings');assert.equal(result.blob,file);
});
test('PNG uses highest WebP quality candidate and retains original if result is larger',async()=>{
 mockBrowser({width:1000,height:700,webpSizes:[1_200_000]});
 const file=new Blob([new Uint8Array(500_000)],{type:'image/png'});
 const result=await optimizeImage(file);
 assert.equal(result.optimized,false);assert.equal(result.blob,file);
});
test('unsupported WebP encoder falls back safely to original',async()=>{
 mockBrowser({unsupported:true});
 const file=new Blob([new Uint8Array(1_000_000)],{type:'image/jpeg'});
 const result=await optimizeImage(file);
 assert.equal(result.optimized,false);assert.equal(result.blob,file);
});
test('small image bypasses canvas processing',async()=>{
 const file=new Blob([new Uint8Array(100_000)],{type:'image/jpeg'});
 const result=await optimizeImage(file);
 assert.equal(result.reason,'already-small');assert.equal(result.blob,file);
});
test('animated GIF is not rasterized or silently flattened',async()=>{
 const file=new Blob([new Uint8Array(400_000)],{type:'image/gif'});
 const result=await optimizeImage(file);
 assert.equal(result.reason,'format-not-optimized');assert.equal(result.blob,file);
});
