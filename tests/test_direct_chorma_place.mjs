import assert from "node:assert/strict";
import test from "node:test";
import {
  geocode,
  get_horoscope_predictions,
} from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test("the sourced Chorma village reference resolves its native spelling and Bihar qualifiers", () => {
  for (const query of [
    "चोरमा",
    "चोरमा पकड़ीदयाल पूर्वी चंपारण",
    "Chorma Pakri Dayal Purba Champaran Bihar",
    "Chorma Bihar",
  ]) {
    assert.deepEqual(
      geocode(query),
      { name: "Chorma", latitude: 26.51104, longitude: 85.08615, tzOffset: "+05:30" },
      query,
    );
  }
});

void test("the existing Chhattisgarh namesake remains separate and bare Latin Chorma is ambiguous", () => {
  assert.equal(indiaPlace("Chorma"), null);
  assert.equal(indiaPlace("Chorma Chhattisgarh").latitude, 22.17047);
  assert.equal(indiaPlace("Chorma Pakri Dayal Uttar Pradesh"), null);
  assert.equal(indiaPlace("Chorma Bihar unknown village"), null);
});

void test("the horoscope calculator consumes the village reference without requiring another spelling", () => {
  const chart = get_horoscope_predictions({
    birth_date: "18/10/1996",
    birth_time: "05:00 AM",
    location_name: "चोरमा",
  });
  const data = JSON.parse(chart.content[0].text);
  assert.equal(data.birth_chart.location_used.latitude, 26.51104);
  assert.equal(data.birth_chart.location_used.longitude, 85.08615);
});
