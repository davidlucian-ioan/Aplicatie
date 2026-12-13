(function(root){
 'use strict';
 const VERSION=1,DEFAULT_CHUNK_BYTES=256*1024,KEY_PREFIX='collector-sqlite-backup:';
 const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
 function assertBackupId(id){if(typeof id!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(id))throw new TypeError('Invalid SQLite backup identifier.');return id}
 function toBase64(bytes){let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+8192,bytes.length)));return btoa(binary)}
 function fromBase64(value){if(typeof value!=='string'||!value.length)throw new Error('Protected SQLite backup file is empty or invalid.');const binary=atob(value),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes}
 function joinBytes(a,b){const out=new Uint8Array(a.length+b.length);out.set(a);out.set(b,a.length);return out}
 function equalBytes(a,b){if(a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];return mismatch===0}
 function validateRow(row){if(!row||typeof row.key!=='string'||!row.key.trim()||typeof row.value!=='string')throw new Error('SQLite backup contains an invalid key/value row.');return {key:row.key,value:row.value}}
 function createProtectedSQLiteBackupStore({filesystem,secureStorage,cryptoImpl=root.crypto,chunkBytes=DEFAULT_CHUNK_BYTES}={}){
  if(!filesystem||!['mkdir','writeFile','readFile','readdir','deleteFile','rmdir'].every(name=>typeof filesystem[name]==='function'))throw new TypeError('Private app Filesystem APIs are incomplete.');
  if(!secureStorage||!['getItem','setItem','removeItem'].every(name=>typeof secureStorage[name]==='function'))throw new TypeError('Native secure storage APIs are incomplete.');
  if(!cryptoImpl?.subtle||typeof cryptoImpl.getRandomValues!=='function')throw new Error('WebCrypto AES-GCM and secure random are required.');
  if(!Number.isSafeInteger(chunkBytes)||chunkBytes<1024)throw new RangeError('SQLite backup chunk size must be at least 1 KiB.');
  async function getKey(id,create){
   const storageKey=KEY_PREFIX+id;let encoded=await secureStorage.getItem(storageKey);
   if(encoded!==null&&encoded!==undefined){const raw=fromBase64(encoded);if(raw.length!==32)throw new Error('Protected SQLite backup key has an invalid length.');return cryptoImpl.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt'])}
   if(!create)throw new Error('Protected SQLite backup key is missing; recovery is required and source data must be preserved.');
   const raw=new Uint8Array(32);cryptoImpl.getRandomValues(raw);encoded=toBase64(raw);
   await secureStorage.setItem(storageKey,encoded);
   const reread=await secureStorage.getItem(storageKey);
   if(reread!==encoded)throw new Error('Secure storage read-back verification failed; SQLite backup was not committed.');
   return cryptoImpl.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);
  }
  async function encrypt(key,plain,aad){
   const iv=new Uint8Array(12);cryptoImpl.getRandomValues(iv);
   const cipher=new Uint8Array(await cryptoImpl.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(aad),tagLength:128},key,plain));
   return toBase64(joinBytes(iv,cipher));
  }
  async function decrypt(key,encoded,aad){
   const bytes=fromBase64(encoded);if(bytes.length<28)throw new Error('Protected SQLite backup ciphertext is truncated.');
   try{return new Uint8Array(await cryptoImpl.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:encoder.encode(aad),tagLength:128},key,bytes.subarray(12)))}
   catch(error){throw new Error('Protected SQLite backup authentication failed; wrong key or corrupted data.')}
  }
  function dir(id){return 'collector-migration-backups/'+id}
  function validateManifest(manifest,id){
   if(!manifest||typeof manifest!=='object'||Array.isArray(manifest)||manifest.version!==VERSION||manifest.database!=='collector'||manifest.backupId!==id||typeof manifest.createdAt!=='string'||!Number.isFinite(Date.parse(manifest.createdAt))||!Array.isArray(manifest.chunks)||manifest.chunkCount!==manifest.chunks.length||!Number.isSafeInteger(manifest.totalRows)||manifest.totalRows<0)throw new Error('Protected SQLite backup manifest validation failed.');
   let total=0;
   for(let i=0;i<manifest.chunks.length;i++){
    const item=manifest.chunks[i],expected='chunk-'+String(i).padStart(8,'0')+'.bin';
    if(!item||item.name!==expected||!Number.isSafeInteger(item.rows)||item.rows<1)throw new Error('Protected SQLite backup chunk index is invalid.');
    total+=item.rows;
    if(!Number.isSafeInteger(total))throw new Error('Protected SQLite backup row count overflow.');
   }
   if(total!==manifest.totalRows||(manifest.totalRows===0&&manifest.chunks.length!==0)||(manifest.totalRows>0&&manifest.chunks.length===0))throw new Error('Protected SQLite backup manifest row totals are inconsistent.');
   return manifest;
  }
  async function writeSnapshot({backupId,rows}={}){
   const id=assertBackupId(backupId);if(!rows||!(Symbol.asyncIterator in Object(rows)||Symbol.iterator in Object(rows)))throw new TypeError('SQLite backup rows must be iterable.');
   if(await secureStorage.getItem(KEY_PREFIX+id)!==null)throw new Error('A protected SQLite backup already exists for this identifier.');
   const key=await getKey(id,true),folder=dir(id);await filesystem.mkdir({path:folder,directory:'DATA',recursive:true});
   const chunks=[],seenKeys=new Set();let batch=[],batchSize=2,totalRows=0,index=0;
   async function flush(){
    if(!batch.length)return;
    const plaintext=encoder.encode(JSON.stringify(batch)),name='chunk-'+String(index).padStart(8,'0')+'.bin';
    const sealed=await encrypt(key,plaintext,'collector-sqlite-backup-chunk:v1:'+id+':'+index);
    await filesystem.writeFile({path:folder+'/'+name,data:sealed,directory:'DATA',encoding:'utf8',recursive:true});
    chunks.push({name,rows:batch.length});index++;batch=[];batchSize=2;
   }
   try{
    for await(const raw of rows){
     const row=validateRow(raw);if(seenKeys.has(row.key))throw new Error('Protected SQLite backup contains duplicate KV keys.');seenKeys.add(row.key);
     const size=encoder.encode(JSON.stringify(row)).length+1;
     if(size>chunkBytes)throw new Error('A SQLite KV row exceeds the configured protected-backup chunk size.');
     if(batch.length&&batchSize+size>chunkBytes)await flush();
     batch.push(row);batchSize+=size;totalRows++;
    }
    await flush();
    const manifest={version:VERSION,database:'collector',backupId:id,createdAt:new Date().toISOString(),totalRows,chunkCount:chunks.length,chunks};
    const sealedManifest=await encrypt(key,encoder.encode(JSON.stringify(manifest)),'collector-sqlite-backup-manifest:v1:'+id);
    await filesystem.writeFile({path:folder+'/manifest.bin',data:sealedManifest,directory:'DATA',encoding:'utf8',recursive:true});
    const verify=await readSnapshot({backupId:id});
    let verifiedRows=0;for await(const row of verify.rows)verifiedRows++;
    if(verifiedRows!==totalRows)throw new Error('Protected SQLite backup read-back row count mismatch.');
    return Object.freeze({backupId:id,totalRows,chunkCount:chunks.length,encrypted:true,verified:true});
   }catch(error){throw error}
  }
  async function readSnapshot({backupId}={}){
   const id=assertBackupId(backupId),key=await getKey(id,false),folder=dir(id);
   const file=await filesystem.readFile({path:folder+'/manifest.bin',directory:'DATA',encoding:'utf8'});
   const raw=await decrypt(key,file.data,'collector-sqlite-backup-manifest:v1:'+id);
   let manifest;try{manifest=JSON.parse(decoder.decode(raw))}catch(error){throw new Error('Protected SQLite backup manifest is invalid.')}
   validateManifest(manifest,id);
   async function* iterate(){
    let count=0;const seenKeys=new Set();
    for(let i=0;i<manifest.chunks.length;i++){
     const item=manifest.chunks[i],expected='chunk-'+String(i).padStart(8,'0')+'.bin';
     if(item?.name!==expected||!Number.isSafeInteger(item.rows)||item.rows<1)throw new Error('Protected SQLite backup chunk index is invalid.');
     const part=await filesystem.readFile({path:folder+'/'+expected,directory:'DATA',encoding:'utf8'});
     const clear=await decrypt(key,part.data,'collector-sqlite-backup-chunk:v1:'+id+':'+i);
     let rows;try{rows=JSON.parse(decoder.decode(clear))}catch(error){throw new Error('Protected SQLite backup chunk payload is invalid.')}
     if(!Array.isArray(rows)||rows.length!==item.rows)throw new Error('Protected SQLite backup chunk row count mismatch.');
     for(const rawRow of rows){const row=validateRow(rawRow);if(seenKeys.has(row.key))throw new Error('Protected SQLite backup contains duplicate KV keys.');seenKeys.add(row.key);yield row;count++}
    }
    if(count!==manifest.totalRows)throw new Error('Protected SQLite backup total row count mismatch.');
   }
   return Object.freeze({manifest,rows:iterate()});
  }
  function isMissingFile(error){return /not found|does not exist|no such file|enoent/i.test(String(error?.message||error||''))}
  async function removeBackup({backupId}={}){
   const id=assertBackupId(backupId),folder=dir(id);
   let listing={files:[]};
   try{listing=await filesystem.readdir({path:folder,directory:'DATA'})}
   catch(error){if(!isMissingFile(error))throw error}
   for(const entry of listing.files||[]){
    const name=typeof entry==='string'?entry:entry?.name;
    if(name&&name!=='..'&&!name.includes('/')){
     try{await filesystem.deleteFile({path:folder+'/'+name,directory:'DATA'})}
     catch(error){if(!isMissingFile(error))throw error}
    }
   }
   try{await filesystem.rmdir({path:folder,directory:'DATA',recursive:true})}
   catch(error){if(!isMissingFile(error))throw error}
   await secureStorage.removeItem(KEY_PREFIX+id);
   if(await secureStorage.getItem(KEY_PREFIX+id)!==null)throw new Error('Protected SQLite backup key removal could not be verified.');
   return true;
  }
  return Object.freeze({writeSnapshot,readSnapshot,removeBackup});
 }
 const api=Object.freeze({createProtectedSQLiteBackupStore,DEFAULT_CHUNK_BYTES});
 root.CollectorProtectedSQLiteBackup=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
