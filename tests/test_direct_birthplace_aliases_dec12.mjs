import assert from 'node:assert/strict';
import test from 'node:test';
import {indiaPlace} from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';
import {sourceReading} from '../extensions/reviewed-reading/direct/source-engine.mjs';

void test('spaced Muzaffar Nagar uses the existing city point and checks qualifiers',()=>{
  const city=indiaPlace('Muzaffarnagar, Uttar Pradesh');
  assert.equal(city.name,'Muzaffarnagar');
  for(const place of ['Muzaffar Nagar, UP','Muzaffar Nagar city']) assert.deepEqual(indiaPlace(place),city);
  for(const place of ['Muzaffar Nagar Bihar','Muzaffar Nagar Unknown Village']) assert.ok(!indiaPlace(place));
});

void test('Beawar hospital aliases resolve the named facility without selecting an unrelated hospital',()=>{
  const hospital=indiaPlace('Byavar Amrit Kaur Hospital');
  assert.equal(hospital.name,'Government Amrit Kaur Hospital, Beawar');
  assert.deepEqual(indiaPlace('Beawar Amrit Kaur Hospital Ajmer Rajasthan'),hospital);
  for(const place of ['Amrit Kaur Hospital','Byavar Amrit Kaur Hospital Bihar','Beawar Unknown Hospital']) assert.ok(!indiaPlace(place));
});

void test('both corrected birthplaces reach the actual chart engine',async()=>{
  for(const place of ['Muzaffar Nagar, UP','Byavar Amrit Kaur Hospital']){
    const result=await sourceReading('get_horoscope_predictions',{birth_date:'1998-10-18',birth_time:'06:35',location_name:place},null,{rawSource:true});
    assert.ok(JSON.parse(result.content[0].text).birth_chart,place);
  }
});
