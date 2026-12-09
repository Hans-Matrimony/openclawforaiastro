import assert from "node:assert/strict";
import test from "node:test";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test("district-first Talcher and verified Chainpal Colony qualifiers retain the original locality points", () => {
  const talcher = { name: "Tālcher", latitude: 20.94927, longitude: 85.23354, tzOffset: "+05:30" };
  for (const value of [
    "Talcher Angul",
    "Angul, Talcher",
    "Anugul district Talcher Odisha",
    "Angul Talcher Orissa",
  ]) {
    assert.deepEqual(indiaPlace(value), talcher, value);
  }
  const chainpal = {
    name: "Chainpal",
    latitude: 20.88556,
    longitude: 85.21919,
    tzOffset: "+05:30",
  };
  for (const value of [
    "Chainpal",
    "Chainpal Colony",
    "Chainpal Colony Talcher Angul Odisha",
    "Chainpal Talcher Sadar Angul 759104",
  ]) {
    assert.deepEqual(indiaPlace(value), chainpal, value);
  }
  for (const value of [
    "Chainpal Colony Talcher Rajasthan",
    "Chainpal Colony Talcher Angul 999999",
    "Angul Talcher Bihar",
    "Angul Talcher Unknown Village",
  ]) {
    assert.ok(!indiaPlace(value), value);
  }
});
