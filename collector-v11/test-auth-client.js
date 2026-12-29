'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('./auth-client');

const root=globalThis;
const previous={config:root.CollectorConfig,bundle:root.CollectorAuthBundle,localStorage:root.localStorage,fetch:root.fetch};
let values=new Map(),created=0,signedOut=0,authUser=null,userUpdates=[];
function setup(){
 values=new Map();created=0;signedOut=0;userUpdates=[];authUser={id:'user-1',is_anonymous:true,email:null,email_confirmed_at:null};
 root.localStorage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 root.CollectorConfig={supabaseUrl:'https://project.supabase.co',supabaseAnonKey:'anon-public',apiBaseUrl:'https://api.example.test'};
 root.CollectorAuthBundle={createClient:()=>{created++;let session=null;return {auth:{
  async getSession(){return {data:{session},error:null}},
  async signInAnonymously(){session={access_token:'access-token',user:{id:'user-1',is_anonymous:true}};return {data:{session},error:null}},
  async getUser(){return {data:{user:{...authUser}},error:null}},
  async updateUser(attributes){userUpdates.push({...attributes});if(attributes.email)authUser={...authUser,email:attributes.email};if(attributes.password)authUser={...authUser,is_anonymous:false};return {data:{user:{...authUser}},error:null}},
  async signInWithPassword({email}){session={access_token:'signed-in-token',user:{id:'stable-user-id',email,is_anonymous:false}};return {data:{session,user:session.user},error:null}},
  async signOut(){signedOut++;session=null;return {error:null}}
 }}}};
}
test.afterEach(()=>{
 for(const [key,value] of Object.entries({CollectorConfig:previous.config,CollectorAuthBundle:previous.bundle,localStorage:previous.localStorage,fetch:previous.fetch})){
  if(value===undefined)delete root[key];else root[key]=value;
 }
});
test('startup configures auth without creating an anonymous account; explicit cloud activation creates it',async()=>{
 setup();
 const result=await root.CollectorAuth.initialize(root.CollectorConfig);
 assert.equal(result.configured,true);assert.equal(result.authenticated,false);assert.equal(result.userId,null);assert.equal(created,1);
 assert.equal(await root.CollectorAuth.getAccessToken(),null);
 const enabled=await root.CollectorAuth.enableCloud();
 assert.equal(enabled.configured,true);assert.equal(enabled.userId,'user-1');assert.equal(enabled.isAnonymous,true);
 assert.equal(await root.CollectorAuth.getAccessToken(),'access-token');
});
test('cloud opt-out prevents a new anonymous account until explicit reactivation',async()=>{
 setup();values.set('collector_cloud_opt_out','1');
 const result=await root.CollectorAuth.initialize(root.CollectorConfig);
 assert.equal(result.optedOut,true);assert.equal(created,0);
 const enabled=await root.CollectorAuth.enableCloud();
 assert.equal(enabled.configured,true);assert.equal(created,1);assert.equal(root.CollectorAuth.isOptedOut(),false);
});
test('account deletion calls authenticated backend and persists opt-out',async()=>{
 setup();await root.CollectorAuth.enableCloud();
 let request=null;root.fetch=async(url,options)=>{request={url,options};return {ok:true,status:204}};
 assert.equal(await root.CollectorAuth.deleteAccount(),true);
 assert.equal(request.url,'https://api.example.test/api/account');
 assert.equal(request.options.method,'DELETE');assert.equal(request.options.headers.Authorization,'Bearer access-token');
 assert.equal(root.CollectorAuth.isOptedOut(),true);assert.equal(signedOut,1);
});

test('anonymous account verifies email before setting password without changing its user id',async()=>{
 setup();await root.CollectorAuth.enableCloud();
 const pending=await root.CollectorAuth.linkEmailPassword('person@example.com','strong-password');
 assert.equal(pending.userId,'user-1');assert.equal(pending.email,'person@example.com');assert.equal(pending.pendingEmailConfirmation,true);
 assert.deepEqual(userUpdates,[{email:'person@example.com'}]);
 authUser={...authUser,is_anonymous:false,email_confirmed_at:'2026-12-19T12:00:00.000Z'};
 const linked=await root.CollectorAuth.linkEmailPassword('person@example.com','strong-password');
 assert.equal(linked.userId,'user-1');assert.equal(linked.email,'person@example.com');assert.equal(linked.isAnonymous,false);assert.equal(linked.pendingEmailConfirmation,false);
 assert.deepEqual(userUpdates,[{email:'person@example.com'},{password:'strong-password'}]);
});
test('existing account can sign in and returns its stable user id',async()=>{
 setup();await root.CollectorAuth.initialize(root.CollectorConfig);
 const result=await root.CollectorAuth.signInWithPassword('person@example.com','strong-password');
 assert.equal(result.userId,'stable-user-id');assert.equal(result.email,'person@example.com');
 assert.equal(await root.CollectorAuth.getAccessToken(),'signed-in-token');
});
