// City/locality reference points, not guessed nearby-city substitutions.
// GeoNames (CC BY 4.0): https://www.geonames.org/1270239/hassan.html
// https://www.geonames.org/1279017/aligarh.html
// Sagar city centre: https://sagar.nic.in/en/tourist-place/sagarlake/
// Andheri West tahsil reference: https://mumbaisuburban.gov.in/en/32227-2/
// Banki Mongra locality reference: CGWB Korba aquifer plan, Annexure II/III,
// https://cgwb.gov.in/cgwbpnm/public/uploads/documents/17450213821162590693file.pdf
// SBI branch directory uses the alternate spelling Banki Mogra:
// https://sbi.bank.in/documents/136/1364568/Working%2BBranches%2B15042020.pdf/b0771189-c605-0a6d-f056-bdf5523bd272
// Runni Saidpur: India Post confirms the town/district/PIN 843328:
// https://www.indiapost.gov.in/sites/PostalCircles/Bihar/Lists/SpeedPostCenters/Offices%20having%20Speed%20Post%20facility.pdf
// GeoNames locality reference (Runi Saiyadpur, ID 1257981, CC BY 4.0):
// https://mapcarta.com/14861640 . Locality coordinates, not an address-level point.
const runniRegions = ["Sitamarhi", "Bihar", "Sitamarhi Bihar", "843328", "Pincode 843328",
  "Sitamarhi Bihar 843328", "Sitamarhi Bihar Pincode 843328", "Bihar Pincode 843328"];
const locations = [
  ...["Runni Saidpur", "Runnisaidpur", "Runisaidpur", "Runi Saidpur", "Runi Saiyadpur"].map(name => ({
    name, latitude: 26.37456, longitude: 85.49053, regions: runniRegions,
  })),
  { name: "Banki Mongra", latitude: 22.40702, longitude: 82.60867, regions: ["Korba", "Chhattisgarh", "Korba Chhattisgarh", "CG"] },
  { name: "Banki Mogra", latitude: 22.40702, longitude: 82.60867, regions: ["Korba", "Chhattisgarh", "Korba Chhattisgarh", "CG"] },
  { name: "Hassan", latitude: 13.00715, longitude: 76.0962, regions: ["Karnataka"] },
  { name: "Aligarh", latitude: 27.88145, longitude: 78.07464, regions: ["Uttar Pradesh", "UP"] },
  { name: "Sagar", latitude: 23 + 50 / 60, longitude: 78.75, regions: ["Madhya Pradesh", "MP"], qualified: true },
  { name: "Andheri West", latitude: 19.1245671658262, longitude: 72.8399989223332, regions: ["Maharashtra", "Mumbai", "Mumbai Maharashtra"] },
];

export function supplementalLocation(value) {
  // Older extraction stored a labelled birth-place sentence, including the
  // name suffix. Strip only that closed wrapper; never select a city from
  // arbitrary prose or silently modify the saved profile itself.
  const text = String(value ?? "").trim().replace(/\s+/gu, " ")
    .replace(/^(?:place\s*of\s*birth|off\s*birth|birth\s*place)\s*(?:is|hai|:)\s*/iu, "")
    .replace(/\s+naam\s+hai\s+[\p{L}\p{M} .'’-]+$/iu, "");
  // The district directory confirms IGM Hospital in Agartala:
  // https://westtripura.nic.in/public-utility/igm-hospital/
  // Use only the existing Agartala city reference, not a street-level coordinate.
  const cityText = text.toLowerCase().replace(/\b[.,]\s*/gu, " ").replace(/\s+/gu, " ").trim();
  const agartalaCity = /^(?:agartala|agartalla)(?: west tripura(?: north east)?| tripura)(?: india)?$/u;
  const agartalaHospital = /^(?:i g m|igm|indira gandhi memorial) hospital agartala(?: west tripura| tripura)?(?: india)?$/u;
  const agartalaLandmark = /^agartala motor stand near east police station(?: west tripura| tripura)?(?: india)?$/u;
  if (agartalaCity.test(cityText) || agartalaHospital.test(cityText) || agartalaLandmark.test(cityText)) {
    return { name: "Agartala", latitude: 23.83605, longitude: 91.27939, tzOffset: "+05:30" };
  }
  // The Uttar Pradesh revenue directory confirms Shastri Nagar in Kanpur city.
  // https://bor.up.nic.in/rc_new/Report/Pending_RC.aspx?Dep_id=Zw%2Fd&Dist_Cd=g8gQXxkYQbroVNrDQ2MnGA%3D%3D
  // Use the engine's existing Kanpur city point for the city-qualified variant.
  const kanpurShastriNagar = /^(?:गुरु\s*नानक\s+)?(?:शास्त्री|सास्त्री) नगर कानप[ुू]र(?: नगर)?(?: उत्तर प्रदेश)?$/u;
  if (kanpurShastriNagar.test(text.replace(/[,\s]+/gu, " ").trim())) {
    return { name: "Kanpur", latitude: 26.4499, longitude: 80.3319, tzOffset: "+05:30" };
  }
  const lower = text.toLowerCase();
  const row = locations.find(loc => lower === loc.name.toLowerCase() || lower.startsWith(loc.name.toLowerCase() + ",") || lower.startsWith(loc.name.toLowerCase() + " "));
  if (!row) return undefined; // Existing cities retain their calculation path.
  const remainder = text.slice(row.name.length).replace(/^\s*,?\s*/u, "");
  const parts = remainder ? remainder.split(",").map(p => p.trim().toLowerCase()) : [];
  const allowed = [...row.regions, "India", "IN"].map(p => p.toLowerCase());
  if (parts.length > 3 || parts.some(p => !allowed.includes(p)) ||
      (row.qualified && !parts.some(p => row.regions.some(r => r.toLowerCase() === p)))) return null;
  return { name: row.name, latitude: row.latitude, longitude: row.longitude, tzOffset: "+05:30" };
}
