import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";
const assets = new URL("../extensions/reviewed-reading/direct/assets/dev-v2/", import.meta.url);

void test("population-filter omissions retain settlement coordinates rather than administrative centroids", () => {
  const expected = {
    name: "Sāgardīghi",
    latitude: 24.29406,
    longitude: 88.09544,
    tzOffset: "+05:30",
  };
  for (const name of [
    "Sagardighi",
    "সাগরদিঘি",
    "সাগরদিঘী",
    "Sagardighi block Murshidabad West Bengal",
  ]) {
    assert.deepEqual(indiaPlace(name), expected, name);
  }
  assert.notEqual(
    expected.latitude,
    24.30949,
    "The ADM3 administrative reference is not a birth settlement",
  );
  assert.equal(indiaPlace("Sagardighi Maharashtra"), null);
  assert.equal(indiaPlace("Sagardighi Bangladesh"), null);
  assert.equal(indiaPlace("Sagardighi unknown village"), null);
});

void test("additional references have unique source IDs and do not duplicate the original or corrected records", () => {
  const load = (name) => JSON.parse(readFileSync(new URL(name, assets)));
  const extra = load("india-admin-centre-places.json");
  assert.equal(extra.length, 1820);
  const ids = new Set(
    [...load("india-places.json"), ...load("india-supplemental-places.json")].map((r) => r[0]),
  );
  for (const row of extra) {
    assert.ok(Number.isInteger(row[0]));
    assert.ok(!ids.has(row[0]));
    ids.add(row[0]);
    assert.ok(row[4] && row[5]);
    assert.ok(row[6].length);
    assert.ok(Number.isFinite(row[2]) && Number.isFinite(row[3]));
  }
  assert.ok(indiaPlace("Yangang Sikkim"));
  assert.ok(indiaPlace("Yadiki Andhra Pradesh"));
  assert.ok(indiaPlace("Velhe Maharashtra"));
  assert.equal(
    indiaPlace("Madhubani Bihar India"),
    null,
    "Distinct same-state settlements require the district",
  );
  assert.ok(indiaPlace("Madhubani district Madhubani Bihar India"));
});
