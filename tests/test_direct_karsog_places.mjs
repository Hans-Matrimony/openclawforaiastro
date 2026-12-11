import assert from 'node:assert/strict';
import test from 'node:test';
import {indiaPlace} from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';
const dhar={name:'Dhar (80)',latitude:31.34483954,longitude:77.07916219,tzOffset:'+05:30'};
const dpf={name:'D.P.F. Udhmu (177)',latitude:31.33848124,longitude:77.09347949,tzOffset:'+05:30'};
void test('Dhar in Belar Dhar retains explicit Karsog/Bagshad qualifiers',()=>{for(const p of ['Dhar Belar Karsog Mandi Himachal Pradesh','Dhar 80 Bagshad Mandi Himachal Pradesh'])assert.deepEqual(indiaPlace(p),dhar,p);for(const p of ['Dhar Belar','Dhar Belar Mandi','Dhar Belar Karsog Bihar','Belar Dhar Karsog Mandi Himachal Pradesh','Dhar Pliyuni Karsog Mandi Himachal Pradesh'])assert.ok(!indiaPlace(p),p);});
void test('DPF Udhmu resolves as its own census locality, not Dhar or ordinary Udhmu',()=>{for(const p of ['DPF Udhmu','D.P.F. Udhmu (177) Shorshan Karsog Mandi Himachal Pradesh','D P F Udhmu Bagshad Mandi Himachal Pradesh'])assert.deepEqual(indiaPlace(p),dpf,p);for(const p of ['DPF Udhmu Bihar','DPF Udhmu Karsog Shimla','DPF Udhmu Unknown Village'])assert.ok(!indiaPlace(p),p);assert.notDeepEqual(indiaPlace('Udhmu'),dpf);});

void test('both distinct village references reach actual local source calculations',async()=>{
  const {sourceReading}=await import('../extensions/reviewed-reading/direct/source-engine.mjs');
  for(const place of ['Dhar Belar Karsog Mandi Himachal Pradesh','DPF Udhmu Shorshan Karsog Mandi Himachal Pradesh']){
    const result=await sourceReading('get_horoscope_predictions',{birth_date:'1998-10-18',birth_time:'06:35',location_name:place},null,{rawSource:true});
    assert.ok(result.content?.some(x=>{try{return Array.isArray(JSON.parse(x.text).dasha?.upcoming_antardashas)}catch{return false}}),place);
  }
});
