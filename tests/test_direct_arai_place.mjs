import assert from "node:assert/strict";
import test from "node:test";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test("Baglan Arai preserves the village point and supplied Marathi aliases", () => {
  for (const place of [
    "Arai Baglan Nashik Maharashtra",
    "आरई नासिक सटाणा बागलाण",
    "आराई तालुका सटाणा जिल्हा नासिक",
  ]) {
    const point = indiaPlace(place);
    assert.ok(point, place);
    assert.equal(point.latitude, 20.56047);
    assert.equal(point.longitude, 74.22981);
  }
  for (const place of ["Arai", "Arai Nashik", "Arai Baglan Bihar", "आरई नासिक दुसरेगाव"]) {
    assert.equal(indiaPlace(place), null, place);
  }
});
