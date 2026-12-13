import assert from 'node:assert/strict';
import test from 'node:test';
import {indiaPlace} from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';
import {geocode} from '../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs';
import {sourceReading} from '../extensions/reviewed-reading/direct/source-engine.mjs';
import {confirmedSavedPlace} from '../extensions/reviewed-reading/direct/self-place-source.mjs';

void test('Nisare resolves with the supplied Satara district', async () => {
  const original = 'Nisare Satara Maharashtra';
  const point = {name: 'Nisare', latitude: 17.34669, longitude: 74.03157, tzOffset: '+05:30'};
  assert.deepEqual(geocode(original), point);
  assert.deepEqual(geocode('Nisare, Patan, 415205'), point);
  assert.deepEqual(geocode('Nisare, Patan, Malharpeth post office'), point);
  assert.deepEqual(geocode('Nisare, Patan, Malharpeth'), point);
  assert.equal(geocode('Nisare, Malharpeth post office'), null);
  assert.equal(geocode('Nisare, Patan, Malharpeth post office, Pune'), null);
  assert.deepEqual(geocode('Nisare, Patan, Satara, Koyana Dam, Koyana River'), point);
  assert.equal(geocode('Nisare, Koyana River'), null);
  assert.equal(geocode('Nisare Pune Maharashtra'), null);
  assert.notDeepEqual(geocode('Nisara, Katihar'), point);
  const result = await sourceReading('get_horoscope_predictions', {
    birth_date: '1990-02-15', birth_time: '09:35', location_name: 'Nisare, Patan, Malharpeth post office',
  }, null, {rawSource: true});
  assert.equal(JSON.parse(result.content[0].text).birth_chart.location_used.latitude, point.latitude);
});

void test('Berhampur needs a qualifier when both Odisha namesakes match', () => {
  for (const ambiguous of ['Berhampur', 'Berhampur Odisha', 'Odisha, Berhampur', 'Orissa Berhampur']) {
    assert.ok(!indiaPlace(ambiguous), ambiguous);
    assert.equal(geocode(ambiguous), null, ambiguous);
  }
  assert.equal(geocode('Berhampur, Balasore, Odisha').latitude, 21.55109);
  assert.equal(geocode('Berhampur, Ganjam, Odisha').latitude, 19.31151);
  assert.equal(geocode('Brahmapur, Odisha').latitude, 19.31151);
});

void test('Tharla keeps its village point when Kullu district or Nirmand tehsil is supplied', async () => {
  const locality = {name: 'Tharla', latitude: 31.5569, longitude: 77.56028, tzOffset: '+05:30'};
  for (const place of ['Tharla Kullu', 'Tharla, Tehsil Nirmand, District Kullu', 'ठारला, Jaon, Himachal Pradesh']) {
    assert.deepEqual(indiaPlace(place), locality, place);
  }
  for (const place of ['Tharla', 'Tharla, Nirmand, Shimla', 'Tharla, Haryana']) {
    assert.ok(!indiaPlace(place), place);
  }
  assert.deepEqual(indiaPlace('Nirmand Kullu'), indiaPlace('Nermand Kullu'));
  assert.notEqual(indiaPlace('Nirmand Kullu').latitude, locality.latitude);
  assert.notEqual(indiaPlace('Dhar Tharla Kullu').latitude, locality.latitude);
  const result = await sourceReading('get_horoscope_predictions', {
    birth_date: '1990-01-15', birth_time: '09:35', location_name: 'Tharla, Nirmand, Kullu',
  }, null, {rawSource: true});
  assert.equal(JSON.parse(result.content[0].text).birth_chart.location_used.latitude, locality.latitude);
});

void test('Bhandup accepts its Mumbai and Kurla qualifiers at the existing locality point', async () => {
  const locality = indiaPlace('Bhandup');
  assert.equal(locality.name, 'Bhāndup');
  for (const place of ['Bhandup Mumbai', 'Bhandup, Kurla, Mumbai Suburban, Maharashtra']) {
    assert.deepEqual(indiaPlace(place), locality, place);
  }
  for (const place of ['Bhandup, Mumbai, Bihar', 'Bhandup, Mumbai, Andheri']) {
    assert.equal(indiaPlace(place), null, place);
  }
  const result = await sourceReading('get_horoscope_predictions', {
    birth_date: '1990-01-15', birth_time: '09:35', location_name: 'Bhandup Mumbai',
  }, null, {rawSource: true});
  const location = JSON.parse(result.content[0].text).birth_chart.location_used;
  assert.equal(location.latitude, locality.latitude);
  assert.equal(location.longitude, locality.longitude);
});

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

void test('Bisald accepts the supplied Pauri Garhwal district and calculates from the village',async()=>{
  // Census 046286 and OSM hamlet node 8025154151 identify the same village.
  const place='बिसल्ड, जिल्ला पौड़ी गड़वाल';
  const point={name:'Bisald',latitude:30.11245,longitude:78.87797,tzOffset:'+05:30'};
  assert.deepEqual(indiaPlace(place),point);
  assert.deepEqual(indiaPlace('Bishald, Pauri Garhwal, Uttarakhand'),point);
  assert.equal(indiaPlace('Bisald, Pauri Garhwal, 246999'),null);
  assert.equal(indiaPlace('बिसल्ड, पौड़ी गड़वाल, राजस्थान'),null);
  const result=await sourceReading('get_horoscope_predictions',
    {birth_date:'1998-10-18',birth_time:'06:35',location_name:place},null,{rawSource:true});
  assert.equal(JSON.parse(result.content[0].text).birth_chart.location_used.latitude,point.latitude);
});

void test('Guma Habra resolves in both supplied scripts and accepts an already confirmed place',async()=>{
  // OSM town 7156071803 and the Habra II village listing identify Guma.
  const point={name:'Guma',latitude:22.80866,longitude:88.60251,tzOffset:'+05:30'};
  for(const place of ['Guma Habra','গুমা হাবড়া','Guma, Habra II, North 24 Parganas']){
    assert.deepEqual(indiaPlace(place),point);
  }
  assert.equal(indiaPlace('Guma Habra, Bihar'),null);
  assert.equal(indiaPlace('Guma Habra, 743999'),null);
  assert.equal(confirmedSavedPlace({
    query:'Yes',history:[{role:'assistant',text:'Kya aapka janam-sthaan Guma, Habra, West Bengal tha?'}],
  },'গুমা হাবড়া',indiaPlace),true);
  const answer=await sourceReading('get_horoscope_predictions',{
    birth_date:'6th day of Mar 1991',birth_time:'06:35',location_name:'গুমা হাবড়া',
  },null,{rawSource:true});
  assert.equal(JSON.parse(answer.content[0].text).birth_chart.location_used.latitude,point.latitude);
});
