import assert from "node:assert/strict";
import test from "node:test";
import {
  geocode,
  get_horoscope_predictions,
} from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test("city labels and the native Jalna name reuse the existing reference point", () => {
  const expected = indiaPlace("Jalna");
  assert.ok(expected);
  for (const place of [
    "Jalna city",
    "In Jalna city",
    "City Jalna",
    "Jalna city Maharashtra",
    "जालना",
    "जालना सिटी",
    "सिटी जालना जी",
    "जालना शहर महाराष्ट्र",
  ]) {
    assert.deepEqual(geocode(place), expected, place);
  }
});

void test("city wrappers retain conflicting-region, namesake and full-name boundaries", () => {
  for (const place of ["Jalna city Bihar", "जालना सिटी राजस्थान", "Jalna city Unknown Colony"]) {
    assert.equal(geocode(place), null, place);
  }
  assert.equal(indiaPlace("Unknown Colony Jalna city"), undefined);
  assert.equal(indiaPlace("Sayal city Jharkhand"), null);
  assert.equal(indiaPlace("Rohini city Maharashtra"), null);
  const literalName = indiaPlace("Bokaro Steel City");
  assert.ok(literalName);
  assert.deepEqual(literalName, indiaPlace("Bokaro Steel City ji"));
  assert.deepEqual(
    indiaPlace("In Mohammadabad city Ghazipur"),
    indiaPlace("Mohammadabad Ghazipur"),
  );
});

void test("a reading accepts the supplied city phrase without another birthplace question", () => {
  const result = get_horoscope_predictions({
    birth_date: "14/02/1994",
    birth_time: "11:30 PM",
    location_name: "In Jalna city",
  });
  const chart = JSON.parse(result.content[0].text).birth_chart;
  assert.deepEqual(chart.location_used, geocode("Jalna"));
  assert.ok(chart.planets.length > 0);
});
