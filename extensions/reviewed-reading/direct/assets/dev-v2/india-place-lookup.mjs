import places from "./india-places.json" with { type: "json" };
import regions from "./india-regions.json" with { type: "json" };
import supplementalPlaces from "./india-supplemental-places.json" with { type: "json" };
import administrativePlaces from "./india-admin-centre-places.json" with { type: "json" };

const normalize = (text) => String(text ?? "").normalize("NFKD")
  .replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const index = new Map();
// Source-backed corrections replace the matching GeoNames ID, avoiding a
// second conflicting entry (for example Nipani's incorrect border state).
const correctedIds = new Set(supplementalPlaces.map(row => row[0]));
for (const row of [...places.filter(row => !correctedIds.has(row[0])), ...administrativePlaces.filter(row => !correctedIds.has(row[0])), ...supplementalPlaces]) {
  for (const alias of row[6]) {
    const key = normalize(alias);
    if (!key) continue;
    const rows = index.get(key) ?? [];
    if (!rows.includes(row)) rows.push(row);
    index.set(key, rows);
  }
}

const stateAliases = {
  "uttar pradesh": ["up"], "madhya pradesh": ["mp"], "west bengal": ["wb"],
  "bihar": ["br"], "chhattisgarh": ["cg"], "maharashtra": ["mh"],
  "uttarakhand": ["uttaranchal"], "odisha": ["orissa"], "tamil nadu": ["tn"],
  "gujarat": ["gujrat"],
};

function qualifiersMatch(text, row) {
  // Some village names have multiple known namesakes within the same district.
  // Resolve such a supplemental record only with its explicit required taluka.
  if (row[8]?.length && !row[8].some(value => (` ${text} `).includes(` ${normalize(value)} `))) return false;
  const state = normalize(row[4]), district = normalize(row[5]);
  const abbreviations = stateAliases[state] ?? [];
  const phrases = [state, district, ...(row[7] ?? []), ...abbreviations,
    ...abbreviations.filter(alias => /^[a-z]{2}$/.test(alias)).map(alias => alias.split("").join(" ")),
    ...(regions.states[row[4]] ?? []), ...(regions.districts[row[4]]?.[row[5]] ?? []),
    ...regions.country, "तालुका", "जिल्हा", "जिला"]
    .map(normalize).filter(Boolean).sort((a, b) => b.length - a.length);
  let remaining = text.replace(/\b(?:district|dist|state|village|gaon|jila|zila|block|prakhand|tehsil|taluka|taluk)\b/gu, "").replace(/(?:तालुका|जिल्हा|जिला)/gu, "").replace(/\s+/gu, " ").trim();
  while (remaining) {
    const phrase = phrases.find(p => remaining === p || remaining.startsWith(p + " "));
    if (!phrase) return false;
    remaining = remaining.slice(phrase.length).trim();
  }
  return true;
}

// Exact name/alias lookup only. Never choose a nearby city or the largest
// population when the supplied state/district still leaves multiple places.
export function indiaPlace(value) {
  const text = normalize(value), words = text.split(" ");
  for (let end = words.length; end > 0; end--) {
    const rows = index.get(words.slice(0, end).join(" "));
    if (!rows) continue;
    const matching = rows.filter(row => qualifiersMatch(words.slice(end).join(" "), row));
    const canonical = matching.filter(row => normalize(row[1]) === words.slice(0, end).join(" "));
    const matches = canonical.length ? canonical : matching;
    if (matches.length !== 1) return null;
    const row = matches[0];
    return { name: row[1], latitude: row[2], longitude: row[3], tzOffset: "+05:30" };
  }
  return undefined;
}
