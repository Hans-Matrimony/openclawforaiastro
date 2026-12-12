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

void test('Titoe with a Surat-area qualifier resolves the village and preserves the Modasa namesake',()=>{
  const village=indiaPlace('Titoi Surat');
  assert.equal(village.latitude,21.3343056);
  for(const place of ['Gam -titoe, Mandvi','Gaam Titoe Mandavi','Titoe Areth Gujarat','Titoi Mandvi Surat Gujarat']){
    assert.deepEqual(indiaPlace(place),village,place);
  }
  assert.equal(indiaPlace('Titoi Modasa').latitude,23.61245);
  for(const place of ['Titoe','Gam Titoe','Titoi','Titoe Mandvi Kutch']) assert.ok(!indiaPlace(place),place);
});

void test('Bhinder uses the existing Bhindar town point and rejects conflicting qualifiers',()=>{
  const town=indiaPlace('Bhindar Udaipur Rajasthan');
  assert.equal(town.latitude,24.50235);
  assert.deepEqual(indiaPlace('Bhinder Udaipur Rajasthan'),town);
  assert.ok(!indiaPlace('Bhinder Udaipur Tripura'));
  assert.ok(!indiaPlace('Bhinder Ajmer Rajasthan'));
});

void test('optional address annotations do not block an explicitly supplied town',()=>{
  const town=indiaPlace('Bhinder Udaipur Rajasthan');
  assert.deepEqual(indiaPlace('Bhinder Udaipur Rajasthan, Ward 7, House No. 12A, Landmark: Water Tank'),town);
  assert.ok(!indiaPlace('Bhinder, Ward 7, Udaipur Tripura'));
  assert.ok(!indiaPlace('Unknown Village, Ward 7, Rajasthan'));
});

void test('Ludas resolves to the village in Hisar with consistent geography',()=>{
  // Census village 060892 and the OpenStreetMap village centre (node 2370746186).
  const point={name:'Ludas',latitude:29.15523,longitude:75.64544,tzOffset:'+05:30'};
  for(const place of ['Ludas, Hissar Haryana','Village Ludas, Tehsil Hisar, District Hissar state Haryana','Ludas (167), Hisar, Haryana']){
    assert.deepEqual(indiaPlace(place),point,place);
  }
  for(const place of ['Ludas','Ludas, Hissar Punjab','Ludas, Karnal Haryana']){
    assert.equal(indiaPlace(place),null,place);
  }
});

void test('corrected birthplaces reach the actual chart engine',async()=>{
  for(const place of ['Muzaffar Nagar, UP','Byavar Amrit Kaur Hospital','Gam -titoe, Mandvi','Bhinder Udaipur Rajasthan']){
    const result=await sourceReading('get_horoscope_predictions',{birth_date:'1998-10-18',birth_time:'06:35',location_name:place},null,{rawSource:true});
    assert.ok(JSON.parse(result.content[0].text).birth_chart,place);
  }
  const result=await sourceReading('get_horoscope_predictions',{
    birth_date:'1998-10-18',birth_time:'06:35',location_name:'Ludas, Hissar Haryana'
  },null,{rawSource:true});
  const location=JSON.parse(result.content[0].text).birth_chart.location_used;
  assert.equal(location.latitude,29.15523);
  assert.equal(location.longitude,75.64544);
});
