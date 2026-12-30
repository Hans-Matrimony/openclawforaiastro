import places from "./india-places.json" with { type: "json" };
import regions from "./india-regions.json" with { type: "json" };
import supplementalPlaces from "./india-supplemental-places.json" with { type: "json" };
import administrativePlaces from "./india-admin-centre-places.json" with { type: "json" };
import { settlementRows } from "./india-settlement-fallback.mjs";
import { villageRows } from "./india-village-directory.mjs";

const normalize = (text) => String(text ?? "").normalize("NFKD")
  .replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const index = new Map();
// Source-backed corrections replace the matching GeoNames ID, avoiding a
// second conflicting entry (for example Nipani's incorrect border state).
// Census villages 015965 (Dhar (80), Belar Dhar) and 015960 (D.P.F. Udhmu) are distinct.
// https://censusindia.gov.in/nada/index.php/catalog/481/download/1572/DH_2011_0205_PART_B_DCHB_MANDI.pdf
// https://slbchp.com/Files/service_area/mandi.pdf#page=73
// Village reference points (not house-level coordinates):
// https://www.mapsofindia.com/pincode/india/himachal-pradesh/mandi/dhar-80.html
// https://www.mapsofindia.com/pincode/india/himachal-pradesh/mandi/dpfudhmu-177.html
// Dhar Belar requires the supplied tehsil; a bare Dhar or a panchayat name is not this alias.
const correctedIds = new Set(supplementalPlaces.map(row => row[0]));
for (const sourceRow of [...places.filter(row => !correctedIds.has(row[0])), ...administrativePlaces.filter(row => !correctedIds.has(row[0])), ...supplementalPlaces]) {
  // The Odisha government locates Chainpal Colony within Talcher, Angul,
  // and the locality directory maps it to the existing Chainpal point.
  // https://www.optcl.co.in/writereaddata/Tender/275123125109TSpec_04_2023-24.pdf
  // https://indiamapia.com/Anugul/Chainpal_Colony.html
  const row = sourceRow[0] === 10281811
    ? [...sourceRow.slice(0, 6), [...sourceRow[6], 'Chainpal Colony'], [...(sourceRow[7] ?? []), 'Talcher', 'Talcher Sadar', '759104'], ...sourceRow.slice(8)]
    : sourceRow;
  // Tripura records use both spellings for the Teliamura area in Khowai.
  // https://health.tripura.gov.in/sites/default/files/Final%20Data_merged_1.pdf#page=62
  const aliases = row[0] === 12523317 ? [...row[6], 'Telimura'] : row[6];
  for (const alias of aliases) {
    const key = normalize(alias);
    if (!key) continue;
    const rows = index.get(key) ?? [];
    if (!rows.includes(row)) rows.push(row);
    index.set(key, rows);
  }
}

// Official bilingual town name: https://balodabazar.gov.in/ and
// https://balodabazar.gov.in/en/about-district/. Reuse the existing reference
// point and qualifier checks; a district mention never selects a nearby village.
for (const alias of ['बलौदाबाजार', 'बलौदा बाजार', 'बलौदा बाज़ार']) {
  const rows = index.get(normalize('Baloda Bazar'));
  if (rows) {
    index.set(normalize(alias), rows);
  }
}
// The district administration uses Mohammadabad; the existing source record
// spells the same Ghazipur town Muhammadabad. Preserve other namesakes.
// https://ghazipur.nic.in/contact-directory/
const ghazipurTown = (index.get(normalize('Muhammadabad')) ?? [])
  .filter(row => normalize(row[5]) === 'ghazipur');
if (ghazipurTown.length) {
  const key = normalize('Mohammadabad');
  index.set(key, [...new Set([...(index.get(key) ?? []), ...ghazipurTown])]);
}

// Official bilingual city name: https://jalna.gov.in/ and
// https://jalna.gov.in/en/about-district/administrative-setup/.
// Reuse the existing point; do not infer a different town from its district.
const jalnaCity = (index.get(normalize('Jalna')) ?? [])
  .filter(row => normalize(row[4]) === 'maharashtra' && normalize(row[5]) === 'jalna');
if (jalnaCity.length) {
  const key = normalize('जालना');
  index.set(key, [...new Set([...(index.get(key) ?? []), ...jalnaCity])]);
}

// Karnataka Tourism uses both Davanagere and Davanagare on its district page.
// https://old.karnatakatourism.org/tour-item/davanagere/
// Reuse the existing city record without bypassing any supplied qualifiers.
const davangereCity = (index.get(normalize('Davanagere')) ?? [])
  .filter(row => row[0] === 1273368);
if (davangereCity.length) {
  const key = normalize('Davanagare');
  index.set(key, [...new Set([...(index.get(key) ?? []), ...davangereCity])]);
}

// The district website uses both spellings. Reuse the existing city point.
// https://muzaffarnagar.nic.in/
const muzaffarnagarCity = (index.get(normalize('Muzaffarnagar')) ?? [])
  .filter(row => row[0] === 1262332);
if (muzaffarnagarCity.length) {
  const key = normalize('Muzaffar Nagar');
  index.set(key, [...new Set([...(index.get(key) ?? []), ...muzaffarnagarCity])]);
}

// The Udaipur census catalogs Bhinder municipality under code 800624.
// https://censusindia.mha.gov.in/nada/index.php/catalog/6321/study-description
const bhindarTown = (index.get(normalize('Bhindar')) ?? []).find(row => row[0] === 1275925);
if (bhindarTown) {
  const key = normalize('Bhinder');
  index.set(key, [...new Set([...(index.get(key) ?? []), bhindarTown])]);
}

const cityLabels = new Set(['city', 'सिटी', 'शहर'].map(normalize));

// Valsad district lists the Pardi municipal office at Killa-Pardi, 396125.
// https://valsad.nic.in/public-utility/pardi-nagarpalika/
const pardiTown = (index.get('pardi') ?? []).find(row => row[0] === 1260335);
if (pardiTown) {
  index.set('killa pardi', [[...pardiTown.slice(0, 7), [...(pardiTown[7] ?? []), '396125']]]);
}
function cityQualifier(text) {
  const words = text.split(' ');
  // Only a label immediately after a known full place alias is redundant.
  // Unknown neighbourhoods and contradictory regions still have to match.
  return cityLabels.has(words[0]) ? words.slice(1).join(' ') : text;
}

const stateAliases = {
  "uttar pradesh": ["up"], "madhya pradesh": ["mp"], "west bengal": ["wb"],
  "bihar": ["br"], "chhattisgarh": ["cg"], "maharashtra": ["mh"],
  "uttarakhand": ["uttaranchal"], "odisha": ["orissa"], "tamil nadu": ["tn"],
  "gujarat": ["gujrat"],
};
const districtAliases = {
  "ahmadabad": ["amdabad", "amdavad", "amadavad"],
  "jalgaon": ["jalgav"],
  // Common omitted-vowel spelling, restricted to the existing district
  // qualifier. Never changes a village name or its reference coordinates.
  "muzaffarnagar": ["muzaffarnagr"],
};
// Spoken Marathi gaav/gaon variants apply only to an already known qualifier,
// never to a village name or to coordinates. Canonical administration:
// https://jalgaon.gov.in/en/tehsil/ and /en/villages/.
const qualifierAliases = { "chalisgaon": ["chalisgav", "chalisgaav"], "maharashtra": ["maharastr"] };

function qualifiersMatch(text, row) {
  // Some village names have multiple known namesakes within the same district.
  // Resolve such a supplemental record only with its explicit required taluka.
  if (row[8]?.length && !row[8].some(value => (` ${text} `).includes(` ${normalize(value)} `))) return false;
  const state = normalize(row[4]), district = normalize(row[5]);
  const abbreviations = stateAliases[state] ?? [];
  const phrases = [state, district, ...(districtAliases[district] ?? []), ...(row[7] ?? []), ...abbreviations,
    ...abbreviations.filter(alias => /^[a-z]{2}$/.test(alias)).map(alias => alias.split("").join(" ")),
    ...(regions.states[row[4]] ?? []), ...(regions.districts[row[4]]?.[row[5]] ?? []),
    ...regions.country, "तालुका", "जिल्हा", "जिला"]
    .map(normalize).filter(Boolean).flatMap(p => [p, ...(qualifierAliases[p] ?? [])])
    .sort((a, b) => b.length - a.length);
  // User-authored addresses often retain spoken labels such as "gav hai teh".
  // Remove those labels only from the qualifier tail, never from the village
  // alias itself. Every remaining state, district and postcode must still match.
  let remaining = text.replace(/\b(?:district|dist|state|village|gaon|gaav|gav|gaw|hai|jila|zila|block|prakhand|tehsil|tahsil|teh|taluka|taluk|tq|pin|pincode|postal|code)\b/gu, "").replace(/(?:तालुका|जिल्हा|जिला)/gu, "").replace(/\s+/gu, " ").trim();
  while (remaining) {
    const phrase = phrases.find(p => remaining === p || remaining.startsWith(p + " "));
    if (!phrase) return false;
    remaining = remaining.slice(phrase.length).trim();
  }
  return true;
}

const settlementQualifierCorrections = new Map([
  [10837664, ['Piro', 'Piru', '802207', 'PS Piro']],
  // Mumbai Suburban District lists Bhandup in Kurla taluka, within Mumbai.
  // https://mumbaisuburban.gov.in/en/kurla-3/
  [1276174, ['Mumbai', 'Mumbai Suburban', 'Kurla']],
]);

// Exact name/alias lookup only. Never choose a nearby city or the largest
// population when the supplied state/district still leaves multiple places.
export function indiaPlace(value) {
  const direct = indiaPlaceOrdered(value);
  if (!direct && typeof value === 'string' && value.length <= 200 && value.includes(',')) {
    // Keep every geographic component. Explicit address annotations do not
    // change an already supplied, uniquely resolvable birth town.
    const parts = value.split(',').map(part => part.trim());
    const geographic = parts.filter((part, idx) => idx === 0 ||
      !/^(?:house\s+(?:number|no\.?)(?:\s*[:#-]?\s*[\w/-]+)?|ward\s+(?:no\.?\s*)?\d+|landmark\s*:\s*[^,]+)$/iu.test(part));
    if (geographic.length < parts.length) {
      const resolved = indiaPlaceOrdered(geographic.join(', '));
      if (resolved) return resolved;
    }
  }
  const text = normalize(value);
  if (direct || index.has(text) || text.length > 200) return direct;
  // A state may precede the town in a supplied address. Move only a known
  // state label, retaining every other word and the original qualifier checks.
  const matches = new Map();
  for (const state of Object.keys(regions.states)) {
    const labels = [state, ...(regions.states[state] ?? []), ...(stateAliases[normalize(state)] ?? [])];
    for (const label of labels.map(normalize).filter(Boolean)) {
      if (!text.startsWith(label + ' ')) continue;
      const rest = text.slice(label.length).trim();
      // A labelled village can follow its district on the birthplace row.
      // Keep the district and state in the lookup, including for namesakes.
      const parts = /^([a-z]+(?: [a-z]+){0,3}) district village ([a-z]+(?: [a-z]+){0,3})$/.exec(rest);
      const districtKnown = parts && Object.keys(regions.districts[state] ?? {}).some(
        (district) => normalize(district) === parts[1]);
      const place = districtKnown ? 'village ' + parts[2] + ' district ' + parts[1] : rest;
      const candidate = indiaPlaceOrdered(place + ' ' + normalize(state));
      if (candidate) matches.set(JSON.stringify(candidate), candidate);
    }
  }
  if (matches.size === 1) return [...matches.values()][0];
  // An unresolved labelled village must not fall through to a substring
  // match on a city that happens to be the district's name.
  return /\bdistrict village\b/.test(text) ? null : direct;
}

function indiaPlaceOrdered(value) {
  const labelledVillage = /^village\s+/.test(normalize(value));
  const supplied = String(value ?? '').trim();
  // Retain literal full names first. Closed conversational wrappers do not
  // change the place ("In Jalna city", "सिटी जालना जी"). Never extract a
  // familiar city from arbitrary address prose or discard its qualifiers.
  const unwrapped = index.has(normalize(supplied)) ? supplied : supplied
    .replace(/^(?:in|city|सिटी|शहर)\s+/iu, '')
    .replace(/\s+(?:ji|जी)$/iu, '');
  const normalized = normalize(unwrapped).replace(/^village\s+/, '');
  // Closed input spelling correction with an explicit state, not fuzzy
  // geography or a village-to-city substitution. Reuse the existing Jhansi
  // point; extra locality words or contradictory qualifiers stay unresolved.
  const jhansiWithState = /^(?:(?:up|uttar pradesh) (?:jhansi|jhasie)|jhasie (?:up|uttar pradesh))$/.test(normalized);
  // Gazette and district sources identify Talcher as a town in Angul district.
  // Reverse this exact district-first wording without accepting extra locations.
  const angulFirst = /^(?:angul|anugul)(?: district)? talcher(?: odisha| orissa)?$/.test(normalized);
  const text = jhansiWithState ? 'jhansi uttar pradesh' : angulFirst ? 'talcher angul odisha' : normalized, words = text.split(" ");
  let knownName = false;
  for (let end = words.length; end > 0; end--) {
    const alias = words.slice(0, end).join(" ");
    const rows = index.get(alias);
    if (!rows) continue;
    knownName = true;
    const qualifier = cityQualifier(words.slice(end).join(" "));
    const matching = rows.filter(row => qualifiersMatch(qualifier, row));
    // Berhampur is equally valid for the Baleshwar locality and Ganjam city.
    // https://www.geonames.org/12522797/berhampur.html
    // https://www.berhampur.gov.in/wp-content/uploads/2020/08/Suo-Moto-Disclosure.pdf#page=3
    if (alias === "berhampur" && matching.filter(row => row[4] === "Odisha").length > 1) return null;
    const canonical = matching.filter(row => normalize(row[1]) === alias);
    const matches = canonical.length ? canonical : matching;
    if (matches.length > 1) return null;
    if (!matches.length) {
      // A curated namesake may require a taluka even though its supplied
      // state/district already match. Do not silently select a different
      // expanded-source village while that qualifier remains unresolved.
      const pendingQualifier = rows.some(row => row[8]?.length &&
        qualifiersMatch(qualifier, row.slice(0, 8)));
      if (pendingQualifier) return null;
      continue;
    }
    const row = matches[0];
    return { name: row[1], latitude: row[2], longitude: row[3], tzOffset: "+05:30" };
  }
  // Existing resolved cities and existing ambiguities always win. Only an
  // unmatched place reaches the expanded source; never rank by population.
  if (text.length > 200 || words.length > 24) return knownName || labelledVillage ? null : undefined;
  for (let end = words.length; end > 0; end--) {
    const alias = words.slice(0, end).join(" ");
    // Preserve the expanded GeoNames record, including its original point.
    // Census village 247392 identifies Baisa Dih in Piro, Bhojpur, Bihar;
    // the postal directory confirms 802207 and police station Piro.
    // https://censusindia.gov.in/nada/index.php/catalog/260/download/690/DH_2011_1029_PART_A_DCHB_BHOJPUR.pdf
    // https://www.mapsofindia.com/pincode/india/bihar/bhojpur/baisa-dih.html
    const rows = (alias === 'baisa dih' ? [...settlementRows(alias), ...settlementRows('baisadih').filter(row => row[0] === 10837664)] : settlementRows(alias))
      .map(row => {
        const qualifiers = settlementQualifierCorrections.get(row[0]);
        return qualifiers ? [...row.slice(0, 7), [...(row[7] ?? []), ...qualifiers], ...row.slice(8)] : row;
      });
    if (rows.length) knownName = true;
    const matches = rows.filter(row => qualifiersMatch(cityQualifier(words.slice(end).join(" ")), row));
    if (matches.length > 1) return null;
    if (!matches.length) continue;
    const row = matches[0];
    return { name: row[1], latitude: row[2], longitude: row[3], tzOffset: "+05:30" };
  }
  return knownName || labelledVillage ? null : undefined;
}

// West Bengal lists Baishpatra (also Baispatra) in Bankura. Resolve the
// Bengali spelling only with its district, using the existing village point.
// https://maps.wbphed.gov.in/house_hold-2020/com-ong-pwss-school-awc/at-339
const baishpatraAliases = new Set(['baispatra bankura',
  ...['বাইশ পাতড়া', 'বাইশ পাত্রা', 'বাইশপাতড়া', 'বাইশপাত্রা'].flatMap(name =>
    [`${name} বাঁকুড়া`, `${name} জেলা বাঁকুড়া`, `গ্রাম ${name} জেলা বাঁকুড়া`]),
].map(normalize));

export function indiaVillagePlace(value) {
  const normalized = normalize(value).replace(/^village\s+/, '');
  const text = baishpatraAliases.has(normalized) ? 'baishpatra bankura' : normalized;
  const words = text.split(' ');
  if (!text || text.length > 200 || words.length > 24) return null;

  for (let end = words.length; end > 0; end--) {
    const rows = villageRows(words.slice(0, end).join(' '));
    if (!rows.length) continue;
    const tail = words.slice(end).join(' ');
    const matching = rows.filter(row => qualifiersMatch(tail, row));
    // A namesake without a map point still makes the name ambiguous.
    if (matching.length !== 1) return null;
    const [, name, latitude, longitude] = matching[0];
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return {name, latitude, longitude, tzOffset: '+05:30'};
  }
  return null;
}
