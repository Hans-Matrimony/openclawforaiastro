import assert from "node:assert/strict";
import test from "node:test";
import {
  geocode,
  get_horoscope_predictions,
} from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test('Davanagare spelling resolves the existing Davangere city only with consistent qualifiers', () => {
  const expected = indiaPlace('Davanagere Karnataka');
  assert.ok(expected);
  for (const query of ['Davanagare', 'Davanagare Karnataka', 'Karnataka Davanagare', 'Davanagare city Karnataka']) {
    assert.deepEqual(indiaPlace(query), expected, query);
    assert.deepEqual(geocode(query), expected, query);
  }
  for (const query of ['Davanagare Bihar', 'Davanagare Unknown Village Karnataka']) {
    assert.equal(indiaPlace(query), null, query);
    assert.equal(geocode(query), null, query);
  }
  const chart = get_horoscope_predictions({birth_date:'12/04/1991',birth_time:'07:00 PM',location_name:'Davanagare'});
  assert.equal(JSON.parse(chart.content[0].text).birth_chart.location_used.latitude, expected.latitude);
});

void test('official native Baloda Bazar aliases reuse its existing point and retain state checks', () => {
  const expected=indiaPlace('Baloda Bazar Chhattisgarh');
  assert.ok(expected);
  for(const place of ['बलौदाबाजार छत्तीसगढ़','बलौदा बाजार छत्तीसगढ़','बलौदा बाज़ार छत्तीसगढ़']) {
    assert.deepEqual(indiaPlace(place),expected);
    const chart=get_horoscope_predictions({birth_date:'18/10/1998',birth_time:'03:30 AM',location_name:place});
    assert.equal(JSON.parse(chart.content[0].text).birth_chart.location_used.latitude,expected.latitude);
  }
  assert.equal(indiaPlace('बलौदा बाजार Bihar'),null);
  assert.equal(indiaPlace('Unknown Village बलौदा बाजार छत्तीसगढ़'),undefined);
});

void test('a village label and official Mohammadabad spelling retain exact locality lookup', () => {
  assert.deepEqual(geocode('Village Mangial Pathankot Punjab'),geocode('Mangial Pathankot Punjab'));
  assert.ok(geocode('Village Mangial Pathankot Punjab'));
  assert.deepEqual(geocode('Mohammadabad Ghazipur Uttar Pradesh'),geocode('Muhammadabad Ghazipur Uttar Pradesh'));
  assert.ok(geocode('Mohammadabad Ghazipur Uttar Pradesh'));
  assert.equal(geocode('Village Unknown Fictional Settlement Pathankot Punjab'),null);
  assert.equal(geocode('Village Mangial Bihar'),null);
  assert.equal(indiaPlace('Mohammadabad Ghazipur Bihar'),null);
});

void test("Sayal D with Patratu resolves the mapped village and preserves Keredari namesake safety", () => {
  const point = { name: "Sayal", latitude: 23.6867445, longitude: 85.3230753, tzOffset: "+05:30" };
  for (const query of [
    "Sayal D Colliery Patratu Jharkhand",
    "Syal D Colliery Ramgarh Jharkhand",
    "Sayal 829125 Jharkhand",
    "स्याल डी कोलवारी, पतरातू क्षेत्र, झारखंड",
    "सयाल पतरातू रामगढ़ झारखंड",
  ]) {
    assert.deepEqual(geocode(query), point, query);
  }
  for (const query of [
    "Sayal",
    "Sayal Jharkhand",
    "Sayal D Colliery Patratu Bihar",
    "Sayal D Colliery Patratu Ranchi Jharkhand",
    "स्याल डी कोलवारी पतरातू अज्ञात गांव",
  ]) {
    assert.equal(indiaPlace(query), null, query);
  }
  assert.equal(indiaPlace("Sayal Keredari Hazaribag Jharkhand").latitude, 23.84125);
  const chart = get_horoscope_predictions({
    birth_date: "18/04/1996",
    birth_time: "11:15 AM",
    location_name: "स्याल डी कोलवारी, पतरातू क्षेत्र, झारखंड",
  });
  const used = JSON.parse(chart.content[0].text).birth_chart.location_used;
  assert.equal(used.latitude, point.latitude);
  assert.equal(used.longitude, point.longitude);
});

void test("Bhuindhara native address uses its sourced village reference and retains namesake guards", () => {
  const point = {
    name: "Bhuindhara",
    latitude: 25.7904,
    longitude: 82.23816,
    tzOffset: "+05:30",
  };
  for (const query of [
    "Bhuindhara Jaunpur Uttar Pradesh",
    "Bhuindhara Uttar Pradesh",
    "Bhuiendhara Sujanganj Jaunpur",
    "भुईंधरा उत्तर प्रदेश",
    "भुईधरा सुजानगंज जौनपुर उत्तर प्रदेश",
    "भुईंधरा दक्षिण, पोस्ट बेलवार, ब्लॉक सुजानगंज, तहसील मछली शहर, जिला जौनपुर, उत्तर प्रदेश",
    "भुईंधरा दक्षिण का पूरा सुजानगंज जौनपुर",
  ]) {
    assert.deepEqual(geocode(query), point, query);
  }
  for (const query of [
    "भुईंधरा",
    "भुईंधरा दक्षिण बिहार",
    "भुईंधरा सुजानगंज वाराणसी उत्तर प्रदेश",
    "भुईंधरा सुजानगंज अज्ञात गांव",
  ]) {
    assert.equal(indiaPlace(query), null, query);
  }
  assert.equal(indiaPlace("Bhuindhara Begusarai Bihar").latitude, 25.59013);
  const chart = get_horoscope_predictions({
    birth_date: "08/05/1991",
    birth_time: "08:30 AM",
    location_name: "भुईंधरा दक्षिण, पोस्ट बेलवार, ब्लॉक सुजानगंज, तहसील मछली शहर, जिला जौनपुर, उत्तर प्रदेश",
  });
  const used = JSON.parse(chart.content[0].text).birth_chart.location_used;
  assert.equal(used.latitude, point.latitude);
  assert.equal(used.longitude, point.longitude);
});

void test("Buteri uses its mapped village point with supplied Bansur or postcode", () => {
  const point = { name: "Buteri", latitude: 27.7302994, longitude: 76.2588072, tzOffset: "+05:30" };
  for (const query of [
    "Buteri Bansur Rajasthan",
    "Buteri Bansur Kotputli Behror Rajasthan 301402",
    "Buteri Alwar 301402",
    "Buteri gav hai teh bansur jila kotputli behror rajasthan",
    "Buteri gav hai teh bansur jila kotputli behror rajasthan Pin code 301402",
    "बुटेरी बानसूर राजस्थान",
  ]) {
    assert.deepEqual(geocode(query), point, query);
  }
  assert.equal(indiaPlace("Buteri"), null);
  assert.equal(indiaPlace("Buteri Bansur Bihar"), null);
  assert.equal(indiaPlace("Buteri Bansur Jaipur Rajasthan"), null);
  assert.equal(indiaPlace("Buteri gav hai teh Bansur jila Jaipur Rajasthan"), null);
  assert.equal(indiaPlace("Buteri gav hai teh Bansur Bihar"), null);
  assert.equal(indiaPlace("Buteri gav hai teh Bansur Rajasthan Pin code 301403"), null);
  const chart = get_horoscope_predictions({
    birth_date: "18/04/1996",
    birth_time: "14:45",
    location_name: "Buteri Bansur Rajasthan 301402",
  });
  assert.equal(
    JSON.parse(chart.content[0].text).birth_chart.location_used.latitude,
    point.latitude,
  );
});

void test("a curated required taluka cannot fall through to a different unqualified namesake", () => {
  assert.equal(indiaPlace("Vittalwadi"), null);
  assert.equal(indiaPlace("Vittalwadi Maharashtra"), null);
  assert.equal(indiaPlace("Vittalwadi Satara"), null);
  assert.equal(indiaPlace("Vittalwadi Wai Satara Maharashtra").latitude, 17.944142);
  // A supplied different state still selects its actual source-backed namesake.
  assert.equal(indiaPlace("Vittalwadi Telangana").latitude, 18.29273);
});

void test("Nipani retains its locality point with the source-corrected Karnataka identity", () => {
  for (const text of [
    "Nipani Karnataka",
    "Nippani Belagavi Karnataka",
    "Nipani Chikodi Belgaum Karnataka",
    "निपाणी तालुका चिक्कोडी जिल्हा बेळगांव",
  ]) {
    assert.deepEqual(
      geocode(text),
      { name: "Nipani", latitude: 16.399, longitude: 74.38285, tzOffset: "+05:30" },
      text,
    );
  }
  assert.equal(geocode("Nipani Maharashtra"), null);
  assert.notEqual(geocode("Nipani Karnataka")?.latitude, geocode("Belagavi Karnataka")?.latitude);
});

void test("Sakri resolves with its supplied Bihar district/block without choosing a namesake", () => {
  for (const text of [
    "Sakri Darbhanga Bihar",
    "Sakri gaon Bihar",
    "Sakri gaon prakhand Manigachi jila Darbhanga Bihar",
    "Sakri gav hai teh Manigachi jila Darbhanga Bihar",
    "Sakri Manigachhi",
  ]) {
    assert.deepEqual(
      geocode(text),
      { name: "Sakri", latitude: 26.22378, longitude: 86.07729, tzOffset: "+05:30" },
      text,
    );
  }
  assert.equal(geocode("Sakri"), null, "unqualified namesakes remain ambiguous");
  assert.equal(geocode("Sakri Darbhanga Maharashtra"), null);
  assert.notEqual(geocode("Sakri Maharashtra")?.latitude, 26.22378);
  assert.notEqual(geocode("Sakri Chhattisgarh")?.latitude, 26.22378);
  const chart = get_horoscope_predictions({
    birth_date: "18/04/1996",
    birth_time: "20:30",
    location_name: "Sakri Manigachi Darbhanga Bihar",
  });
  assert.ok(chart);
  assert.doesNotMatch(JSON.stringify(chart), /birthplace_unresolved|NaN/);
});

void test("unlisted birth towns resolve from source data without a nearby-city substitution", () => {
  for (const [text, latitude, longitude] of [
    ["Madhubani district Madhubani Bihar India", 26.35367, 86.07169],
    ["Azamgarh, Uttar Pradesh, India", 26.06832, 83.18358],
    ["Darbhanga Bihar", 26.15216, 85.89707],
  ]) {
    const result = geocode(text);
    assert.ok(result, text);
    assert.equal(result.latitude, latitude, text);
    assert.equal(result.longitude, longitude, text);
    assert.equal(result.tzOffset, "+05:30");
  }
  assert.ok(indiaPlace("Benipatti, Madhubani, Bihar"));
  assert.ok(indiaPlace("Porbandar gujrat"));
  const marathi = indiaPlace("डोंबिवली ठाणे महाराष्ट्र भारत");
  assert.equal(marathi.name, "Dombivali");
  assert.equal(marathi.latitude, 19.21667);
  assert.equal(indiaPlace("डोंबिवली बिहार भारत"), null);
  assert.equal(geocode("Banki Mogra, Korba, Chhattisgarh").latitude, 22.40702);
  assert.equal(geocode("Banki Mongra Korba").longitude, 82.60867);
  assert.equal(geocode("Banki Mogra, Odisha"), null);
});

void test("Runni Saidpur qualified locality and PIN resolve without discarding contradictory qualifiers", () => {
  for (const name of ["Runni Saidpur", "Runni Saidpur Sitamarhi Bihar Pincode 843328", "Runnisaidpur, Sitamarhi, Bihar",
      "Runi Saidpur, Bihar, 843328", "Runisaidpur Sitamarhi Bihar 843328"]) {
    const result = geocode(name);
    assert.equal(result?.latitude, 26.37456, name);
    assert.equal(result?.longitude, 85.49053, name);
    assert.equal(result?.tzOffset, "+05:30", name);
  }
  const chart = get_horoscope_predictions({
    birth_date: "05/06/1995", birth_time: "04:30",
    location_name: "Runni Saidpur Sitamarhi Bihar Pincode 843328",
  });
  assert.ok(chart);
  assert.doesNotMatch(JSON.stringify(chart), /birthplace_unresolved|NaN/);
  for (const name of ["Runni Saidpur Sitamarhi Bihar Pincode 843329", "Runni Saidpur Maharashtra", "Runnisaidpur, Bihar, USA"]) {
    assert.equal(geocode(name), null, name);
  }
});

void test("contradictory states and unsupported places do not become guessed coordinates", () => {
  assert.equal(indiaPlace("Madhubani Maharashtra India"), null);
  assert.equal(indiaPlace("Unlisted Fictional Village"), undefined);
  assert.equal(indiaPlace("Madhubani Bihar Canada"), null);
  assert.equal(geocode("Jaipur").latitude, 26.9124, "established city reference stays unchanged");
});

void test("dotted state abbreviations resolve without weakening district or state checks", () => {
  for (const [town, state, abbreviation] of [
    ["Azamgarh", "Uttar Pradesh", "U.P."],
    ["Bhopal", "Madhya Pradesh", "M.P."],
  ]) {
    assert.deepEqual(indiaPlace(`${town}, ${abbreviation}`), indiaPlace(`${town}, ${state}`));
    assert.ok(indiaPlace(`${town}, ${abbreviation}`));
  }
  assert.equal(indiaPlace("Azamgarh M.P."), null);
  assert.ok(indiaPlace("Gundlawada Agar Malwa M.P."));
});

void test("sourced Gundlawada village resolves aliases and completes a chart without city substitution", () => {
  for (const text of [
    "Gundlawada Agar Malwa M.P.",
    "Gundlavda Susner Madhya Pradesh",
    "Gundlawada Shajapur Madhya Pradesh",
  ]) {
    assert.deepEqual(geocode(text), {
      name: "Gundlawada",
      latitude: 24.0470911,
      longitude: 76.1838341,
      tzOffset: "+05:30",
    });
  }
  assert.equal(indiaPlace("Gundlawada Bihar"), null);
  assert.equal(indiaPlace("Gundlawada Indore Madhya Pradesh"), null);
  const chart = get_horoscope_predictions({
    birth_date: "05/06/1995",
    birth_time: "21:15",
    location_name: "Gundlawada Agar Malwa M.P.",
  });
  assert.ok(chart);
  assert.doesNotMatch(JSON.stringify(chart), /birthplace_unresolved|NaN/);
});
void test("Agartala hospital and explicit landmark aliases retain the verified city reference", () => {
  const original = geocode("Agartala");
  for (const text of [
    "I,G,M hospital, Agartala, West Tripura",
    "I.G.M. Hospital, Agartala, West Tripura",
    "Indira Gandhi Memorial Hospital, Agartala",
    "Agartalla west tripura, North east",
    "Agartala, motor stand, near East police station",
  ]) {
    assert.deepEqual(geocode(text), original, text);
  }
  for (const text of ["Hospital", "I.G.M. Hospital", "I.G.M. Hospital, Agartala, Maharashtra", "Agartalla west tripura, Canada"]) {
    assert.equal(geocode(text), null, text);
  }
});

void test("qualified Jamhar birthplaces use the village reference in both supplied scripts", () => {
  const village = { name: "Jamhar", latitude: 21.28837698, longitude: 82.40749994, tzOffset: "+05:30" };
  for (const place of [
    "Jamhar tahsil Pithora distict Mahasamund CG",
    "Gram जम्हर Pithora distict Mahasamund",
    "Jamhar, Mahasamund, Chhattisgarh",
  ]) {
    assert.deepEqual(geocode(place), village, place);
  }
  assert.equal(geocode("Jamhar"), null);
  assert.equal(geocode("Jamhar Pithora Madhya Pradesh"), null);
  assert.equal(geocode("Pithora, Mahasamund, Chhattisgarh").name, "Pithora");
  const chart = get_horoscope_predictions({
    birth_date: "18/10/1996",
    birth_time: "05:00 AM",
    location_name: "Gram जम्हर Pithora distict Mahasamund",
  });
  assert.deepEqual(JSON.parse(chart.content[0].text).birth_chart.location_used, village);
});

void test("the Hindi Shastri Nagar address reuses the explicitly supplied Kanpur city", () => {
  const kanpur = geocode("Kanpur");
  for (const place of ["गुरुनानक सास्त्री नगर कानपूर", "शास्त्री नगर, कानपुर, उत्तर प्रदेश"]) {
    assert.deepEqual(geocode(place), kanpur, place);
  }
  for (const place of ["गुरुनानक सास्त्री नगर", "सास्त्री नगर कानपुर देहात", "शास्त्री नगर कानपुर राजस्थान"]) {
    assert.notDeepEqual(geocode(place), kanpur, place);
  }
});
