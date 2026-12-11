import assert from 'node:assert/strict';
import test from 'node:test';
import {indiaPlace} from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';
const expected={name:'Dhanour Loharan',latitude:33.404,longitude:74.341,tzOffset:'+05:30'};
void test('documented Dhanour Loharan aliases require Rajouri/Rathal and reject conflicting qualifiers',()=>{
  for(const p of ['Dhanore Lohran Rajouri J&K','Dhanore Lohrana Rajouri J&K','Dhanour Loharan Rathal 185133','Dhan Loharian Rajauri Jammu and Kashmir']) assert.deepEqual(indiaPlace(p),expected,p);
  for(const p of ['Dhanore Lohran','Dhanore Lohrana Rajouri 185131','Dhanore Lohran Rajouri Bihar','Dhanore Lohran Unknown Village']) assert.ok(!indiaPlace(p),p);
});
void test('documented locality can reach chart calculation without another confirmation',async()=>{
  const {sourceReading}=await import('../extensions/reviewed-reading/direct/source-engine.mjs');
  const result=await sourceReading('get_horoscope_predictions',{birth_date:'1998-10-18',birth_time:'06:35',location_name:'Dhanore Lohran Rajouri J&K'},null,{rawSource:true});
  assert.ok(result.content?.some(x=>{try{return Array.isArray(JSON.parse(x.text).dasha?.upcoming_antardashas)}catch{return false}}));
});
