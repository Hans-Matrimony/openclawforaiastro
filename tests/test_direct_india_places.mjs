import assert from "node:assert/strict";
import test from "node:test";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

void test("unlisted birth towns resolve from source data without a nearby-city substitution", () => {
  for (const [text, latitude, longitude] of [
    ["Madhubani Bihar India", 26.35367, 86.07169],
    ["Azamgarh, Uttar Pradesh, India", 26.06832, 83.18358],
    ["Darbhanga Bihar", 26.15216, 85.89707],
  ]) {
    const result = geocode(text);
    assert.equal(result.latitude, latitude, text);
    assert.equal(result.longitude, longitude, text);
    assert.equal(result.tzOffset, "+05:30");
  }
  assert.ok(indiaPlace("Benipatti, Madhubani, Bihar"));
  assert.ok(indiaPlace("Porbandar gujrat"));
  const marathi = indiaPlace("डोंबिवली ठाणे महाराष्ट्र भारत");
  assert.equal(marathi.name, "Dombivali");
  assert.equal(marathi.latitude, 19.21667);
  assert.equal(indiaPlace("डोंबिवली बिहार भारत"), null);
  assert.equal(geocode("Banki Mogra, Korba, Chhattisgarh").latitude, 22.40702);
  assert.equal(geocode("Banki Mongra Korba").longitude, 82.60867);
  assert.equal(geocode("Banki Mogra, Odisha"), null);
});

void test("contradictory states and unsupported places do not become guessed coordinates", () => {
  assert.equal(indiaPlace("Madhubani Maharashtra India"), null);
  assert.equal(indiaPlace("Unlisted Fictional Village"), undefined);
  assert.equal(indiaPlace("Madhubani Bihar Canada"), null);
  assert.equal(geocode("Jaipur").latitude, 26.9124, "established city reference stays unchanged");
});
