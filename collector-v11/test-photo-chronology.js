'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('./ai/photo-chronology');
test('timestamp converts epoch seconds, milliseconds and ISO dates',()=>{
 assert.equal(C.timestamp(1760000000),1760000000000);
 assert.equal(C.timestamp('1760000000'),1760000000000);
 assert.equal(C.timestamp(1760000000000),1760000000000);
 assert.equal(C.timestamp('2026-11-29T12:00:00.000Z'),Date.parse('2026-11-29T12:00:00.000Z'));
});
test('invalid timestamps are not treated as the Unix epoch',()=>{
 assert.equal(C.timestamp('not-a-date'),null);
 assert.equal(C.compare({createdAt:'invalid'},{createdAt:'2026-11-30T00:00:00Z'}),0);
});
test('comparison and normalization order photos oldest to newest without changing unknown chronology',()=>{
 const old={createdAt:'2026-11-29T10:00:00Z'},newer={createdAt:'2026-11-29T11:00:00Z'},invalid={createdAt:'invalid'};
 assert.equal(C.compare(old,newer),-1);
 assert.deepEqual(C.normalize(newer,old),{before:old,after:newer});
 assert.deepEqual(C.normalize(invalid,newer),{before:invalid,after:newer});
 assert.deepEqual(C.normalize(old,old),{before:old,after:old});
});
