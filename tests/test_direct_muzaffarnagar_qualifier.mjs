import assert from "node:assert/strict";
import test from "node:test";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

test("a shortened Muzaffarnagar district spelling reuses the same village reference", () => {
  const expected = indiaPlace("Bhaisani Muzaffarnagar UP");
  assert.ok(expected);
  for (const query of ["Bhaisani Muzaffarnagr UP", "Village bhaisani up muzaffarnagr"]) {
    assert.deepEqual(indiaPlace(query), expected, query);
    assert.deepEqual(geocode(query), expected, query);
  }
});

test("the district spelling does not choose bare namesakes or discard conflicting qualifiers", () => {
  assert.equal(indiaPlace("Bhaisani"), null);
  assert.equal(indiaPlace("Bhaisani Muzaffarnagr Bihar"), null);
  assert.equal(indiaPlace("Bhaisani Muzaffarnagr unknown village"), null);
  const other = indiaPlace("Bhaisani Islampur");
  assert.ok(other);
  assert.notDeepEqual(other, indiaPlace("Bhaisani Muzaffarnagar UP"));
  assert.deepEqual(
    indiaPlace("Bhaisani Islampur Muzaffarnagr UP"),
    indiaPlace("Bhaisani Islampur Muzaffarnagar UP"),
  );
});
