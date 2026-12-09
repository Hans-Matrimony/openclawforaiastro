import assert from "node:assert/strict";
import test from "node:test";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test("Delhi Maujpur resolves the settlement point only with a supplied qualifier", () => {
  for (const place of [
    "Maujpur Delhi",
    "Moujpur Delhi",
    "मौजपुर दिल्ली",
    "Maujpur Yamuna Vihar Delhi",
    "Maujpur North East Delhi",
  ]) {
    const point = indiaPlace(place);
    assert.ok(point, place);
    assert.equal(point.latitude, 28.69032);
    assert.equal(point.longitude, 77.27367);
  }
  for (const place of ["Moujpur", "Maujpur", "Moujpur Rajasthan", "Moujpur unknown village"]) {
    assert.equal(indiaPlace(place), null, place);
  }
});
