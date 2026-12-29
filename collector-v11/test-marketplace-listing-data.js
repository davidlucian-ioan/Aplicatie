'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Data=require('./marketplace-listing-data');

test('shipping groups expose local, EU, US and China destinations only when configured',()=>{
 const markets=['RO','DE','FR','US','CN','GB'].map(country=>({country}));
 assert.deepEqual(Data.shippingZones(markets,'RO').map(zone=>[zone.id,zone.countries]),[
  ['local',['RO']],['eu',['DE','FR']],['us',['US']],['china',['CN']],['other',['GB']]
 ]);
 assert.deepEqual(Data.shippingZones([{country:'DE'},{country:'FR'},{country:'US'}],'DE').map(zone=>[zone.id,zone.countries]),[
  ['local',['DE']],['eu',['FR']],['us',['US']]
 ]);
});

test('aquatic sale details prefill only allowlisted species and water attributes',()=>{
 const entity={attributes:{collection_domain:'aquatic_life',species:'Neocaridina Red Cherry',pH:7.2,temperature_c:24,private_note:'keep private'}};
 assert.deepEqual(Data.readEntityCharacteristics(entity,'aquatic_life'),{
  species:'Neocaridina Red Cherry',water_ph:'7.2',water_temperature_c:'24'
 });
 assert.deepEqual(Data.normalizeCharacteristics('aquatic_life',{species:' Neocaridina Red Cherry ',water_ph:'7.2',water_temperature_c:'24',water_type:'freshwater'}),{
  species:'Neocaridina Red Cherry',water_ph:7.2,water_temperature_c:24,water_type:'freshwater'
 });
});

test('plant sale details normalize fertilized state and keep unselected attributes private',()=>{
 const entity={attributes:{collection_domain:'plants_botanical',substrate:'active soil',fertilized:false,scientific_name:'Anubias barteri',private_purchase_price:25}};
 assert.deepEqual(Data.readEntityCharacteristics(entity,'plants_botanical'),{
  scientific_name:'Anubias barteri',substrate:'active soil',fertilization:'false'
 });
 assert.deepEqual(Data.normalizeCharacteristics('plants_botanical',{substrate:'Active soil',fertilization:'false'}),{
  substrate:'Active soil',fertilization:'no'
 });
});

test('sale characteristics reject unknown fields, invalid values and unsafe object shapes',()=>{
 assert.throws(()=>Data.normalizeCharacteristics('aquatic_life',{private_note:'leak'}),/necunoscută/);
 assert.throws(()=>Data.normalizeCharacteristics('aquatic_life',{water_ph:18}),/numerică invalidă/);
 assert.throws(()=>Data.normalizeCharacteristics('plants_botanical',{fertilization:'sometimes'}),/Valoare invalidă/);
 assert.throws(()=>Data.normalizeCharacteristics('plants_botanical',[]),/trebuie să fie un obiect/);
 assert.throws(()=>Data.normalizeCharacteristics('other',{species:'not allowed'}),/necunoscută/);
});
