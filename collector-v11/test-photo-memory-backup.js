'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const PhotoMemory=require('./photo-memory');

const data=(bytes)=>'data:image/png;base64,'+Buffer.from(bytes).toString('base64');
function record(id,photoEntityId,bytes='photo'){
 return {id,entityId:'entity-1',photoEntityId,caption:'test',createdAt:'2026-11-30T12:00:00.000Z',mimeType:'image/png',blobData:data(bytes)};
}
test('photo backup preparation validates and converts image payloads',async()=>{
 const prepared=await PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[record('p1','photo-entity-1')]});
 assert.equal(prepared.length,1);
 assert.equal(prepared[0].blob.size,5);
 assert.equal(prepared[0].blob.type,'image/png');
 assert.equal(prepared[0].blobData,undefined);
});
test('photo backup preparation rejects unsupported format, malformed payload and missing identifiers',async()=>{
 await assert.rejects(PhotoMemory.prepareBackup({format:'wrong',photos:[]}),/invalid/i);
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...record('p1','pe1'),blobData:'not-data-url'}]}),/Format foto invalid/);
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...record('p1','pe1'),entityId:''}]}),/Înregistrare foto invalid/);
});
test('photo backup preflight rejects inconsistent optimization metadata',async()=>{
 const good={...record('p1','pe1','optimized'),originalBytes:100,optimizedBytes:9};
 const prepared=await PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[good]});
 assert.equal(prepared[0].originalBytes,100);assert.equal(prepared[0].optimizedBytes,9);
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...good,optimizedBytes:8}]}),/size metadata mismatch/);
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...good,originalBytes:3}]}),/original size metadata invalid/);
});
test('photo backup preparation rejects duplicate photo IDs and photo entity IDs',async()=>{
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[record('same','pe1'),record('same','pe2')]}),/duplicate/i);
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[record('p1','same'),record('p2','same')]}),/duplicate/i);
});

test('photo backup rejects non-image MIME, oversized encoded data and mismatched byte metadata',async()=>{
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...record('p1','pe1'),blobData:'data:text/plain;base64,SGVsbG8='}]}),/Format foto invalid/);
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...record('p1','pe1'),blobSize:999}]}),/Dimensiunea fotografiei/);
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...record('p1','pe1'),blobData:'data:image/png;base64,@@@@'}]}),/Format foto invalid/);
});

test('photo backup rejects zero-byte images',async()=>{
 await assert.rejects(PhotoMemory.prepareBackup({format:'collector-photos-backup.v1',photos:[{...record('p1','pe1'),blobData:'data:image/png;base64,'}]}),/Fotografie goală/);
});

test('photo records validate identifiers, image MIME, non-empty blob and 15 MB cap before persistence',()=>{
 const valid={id:'p1',entityId:'e1',photoEntityId:'pe1',blob:new Blob(['image'],{type:'image/jpeg'}),mimeType:'image/jpeg'};
 assert.equal(PhotoMemory.validateRecord(valid),valid);
 assert.throws(()=>PhotoMemory.validateRecord({...valid,entityId:' '}),/required fields/);
 assert.throws(()=>PhotoMemory.validateRecord({...valid,blob:new Blob([],{type:'image/png'})}),/empty/);
 assert.throws(()=>PhotoMemory.validateRecord({...valid,blob:new Blob(['x'],{type:'text/plain'})}),/MIME/);
 assert.throws(()=>PhotoMemory.validateRecord({...valid,blob:new Blob([new Uint8Array(15*1024*1024+1)],{type:'image/jpeg'})}),/15 MB/);
});
test('photo optimization metadata must match actual blob size and original cannot be smaller',()=>{
 const valid={id:'p1',entityId:'e1',photoEntityId:'pe1',blob:new Blob(['optimized'],{type:'image/webp'}),mimeType:'image/webp',originalBytes:100,optimizedBytes:9};
 assert.equal(PhotoMemory.validateRecord(valid),valid);
 assert.throws(()=>PhotoMemory.validateRecord({...valid,optimizedBytes:8}),/size metadata mismatch/);
 assert.throws(()=>PhotoMemory.validateRecord({...valid,originalBytes:5}),/original size metadata invalid/);
 assert.throws(()=>PhotoMemory.validateRecord({...valid,originalBytes:16*1024*1024}),/original size metadata invalid/);
});
