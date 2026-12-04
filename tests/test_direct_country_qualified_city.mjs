import assert from "node:assert/strict";
import test from "node:test";
import { countryQualifiedIndianCity } from "../extensions/reviewed-reading/direct/assets/dev-v2/country-qualified-city.mjs";
import { geocode, get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";

void test("a country-only suffix retains the established bundled city point", () => {
  for (const city of ["Jaipur", "Delhi", "New Delhi", "Mumbai", "Bengaluru", "Chennai", "Lucknow", "Pune", "Navi Mumbai"]) {
    for (const suffix of [", India", " India", ", IN", "  INDIA"]) {
      assert.deepEqual(geocode(city + suffix), geocode(city), city + suffix);
    }
  }
  const read = location_name => get_horoscope_predictions({ birth_date: "18/10/1998", birth_time: "06:35", location_name });
  assert.deepEqual(read("Jaipur, India"), read("Jaipur"));
});

void test("country normalization never drops conflicting or unknown qualifiers", () => {
  for (const place of ["Jaipur Bihar India", "Jaipur Canada", "Jaipur, Canada, India", "Jaipur Rajasthan India", "London India", "Colombo India", "Unknown Village India", "near Jaipur India"]) {
    assert.equal(countryQualifiedIndianCity(place), null, place);
  }
  assert.equal(geocode("Jaipur Canada"), null);
  assert.equal(geocode("Jaipur, Canada, India"), null);
});
