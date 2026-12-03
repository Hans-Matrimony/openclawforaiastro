import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test("Bulandshahar conversational city labels retain the original reference point and reject unknown geography", () => {
  const base = JSON.parse(
    readFileSync(
      new URL(
        "../extensions/reviewed-reading/direct/assets/dev-v2/india-places.json",
        import.meta.url,
      ),
    ),
  ).find((r) => r[0] === 1275120);
  const expected = { name: base[1], latitude: base[2], longitude: base[3], tzOffset: "+05:30" };
  for (const text of [
    "Bulandshahr",
    "Bulandshahar",
    "Bulandshahar shahar",
    "Bulandshahar city Uttar Pradesh",
    "Bulandshahar Apne Ghar",
  ]) {
    assert.deepEqual(indiaPlace(text), expected, text);
  }
  for (const text of [
    "Bulandshahar Maharashtra",
    "Bulandshahar unknown village",
    "Bulandshahar Mirchi Tola Kasai Wade",
  ]) {
    assert.equal(indiaPlace(text), null, text);
  }
  for (const alias of base[6]) {
    assert.ok(indiaPlace(alias), "Existing alias remains indexed: " + alias);
  }
});
