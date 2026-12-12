'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const I18n=require('./i18n');
const {safeContext}=require('./ai/context-sanitizer');

test('localization exposes Romanian and English with Romanian fallback',()=>{
 assert.deepEqual(I18n.supportedLanguages,['ro','en']);
 I18n.setLanguage('ro');
 assert.equal(I18n.t('Entități'),'Entități');
 I18n.setLanguage('en');
 assert.equal(I18n.t('Entități'),'Entities');
 assert.equal(I18n.t('unknown.key'),'unknown.key');
 I18n.setLanguage('ro');
});
test('language preference uses valid BCP-47 locale and deterministic formatting APIs',()=>{
 I18n.setLanguage('en');
 assert.equal(I18n.locale(),'en-GB');
 assert.equal(I18n.speechLanguage(),'en-GB');
 assert.equal(I18n.formatNumber(1234.5),'1,234.5');
 I18n.setLanguage('ro');
 assert.equal(I18n.locale(),'ro-RO');
 assert.equal(I18n.speechLanguage(),'ro-RO');
 assert.throws(()=>I18n.setLanguage('xx'),/Unsupported Collector language/);
});
test('server context preserves only a validated locale and defaults safely',()=>{
 assert.equal(safeContext({locale:'de-DE'}).locale,'ro-RO');
 assert.equal(safeContext({locale:'en-GB'}).locale,'en-GB');
 assert.equal(safeContext({locale:'<script>'}).locale,'ro-RO');
 assert.equal(safeContext({}).locale,'ro-RO');
});
test('all Collector HTML entry points load localization before application logic',()=>{
 const fs=require('node:fs');
 for(const path of ['index.html','index-server.html','Deschide-prin-dublu-click.html']){
  const html=fs.readFileSync(path,'utf8');
  assert.ok(html.indexOf('i18n.js')>=0,path);
  assert.ok(html.indexOf('i18n.js')<html.indexOf('app.js'),path);
 }
});
