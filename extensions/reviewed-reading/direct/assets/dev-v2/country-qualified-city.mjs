// These are the Indian names already present in the engine's bundled CITIES.
// A country-only suffix adds no new place choice; keep the existing bare-city
// point. Any state, district, village or foreign-country text stays untouched.
const indianCities = new Set([
  "mumbai", "delhi", "new delhi", "bangalore", "bengaluru", "hyderabad", "chennai", "kolkata",
  "pune", "ahmedabad", "jaipur", "lucknow", "kanpur", "nagpur", "indore", "bhopal", "patna",
  "surat", "varanasi", "agra", "amritsar", "chandigarh", "kochi", "coimbatore", "jamshedpur",
  "ranchi", "bhubaneswar", "guwahati", "dehradun", "jodhpur", "udaipur", "gwalior", "ludhiana",
  "nashik", "aurangabad", "solapur", "vadodara", "rajkot", "meerut", "faridabad", "ghaziabad",
  "noida", "gurugram", "gurgaon", "howrah", "allahabad", "prayagraj", "vijayawada",
  "visakhapatnam", "madurai", "mysore", "mysuru", "hubli", "mangalore", "thiruvananthapuram",
  "trivandrum", "srinagar", "shimla", "haridwar", "rishikesh", "mathura", "vrindavan", "ajmer",
  "tirupati", "salem", "warangal", "gaya", "jabalpur", "raipur", "bilaspur", "durgapur",
  "asansol", "siliguri", "jammu", "karnal", "panipat", "rohtak", "hisar", "bikaner", "kota",
  "bhilai", "kalyan", "thane", "navi mumbai",
]);

export function countryQualifiedIndianCity(value) {
  const match = /^([a-z ]+?)(?:\s*,\s*|\s+)(?:india|in)\s*$/i.exec(String(value ?? "").trim());
  const city = match?.[1].trim().replace(/\s+/g, " ").toLowerCase();
  return indianCities.has(city) ? city : null;
}
