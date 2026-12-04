import assert from "node:assert/strict";
import test from "node:test";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { matchingBirth } from "../extensions/reviewed-reading/direct/assets/dev-v2/matching-birth.mjs";
import { sourceReading } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

void test("Jhansi retains the same gazetteer point despite the displayed macron", () => {
  const point = geocode("Jhansi");
  assert.equal(point.name, "Jhānsi");
  for (const place of ["Jhansi", "Jhansi, Uttar Pradesh, India", "Jhansi, UP", "Jhānsi, India"]) {
    const parsed = matchingBirth("20/08/1992", "04:00", place, geocode);
    assert.equal(parsed.loc.latitude, point.latitude);
    assert.equal(parsed.loc.longitude, point.longitude);
    assert.equal(parsed.utc.toISOString(), "1992-08-19T22:30:00.000Z");
  }
  for (const place of ["Jhansi, Madhya Pradesh", "Jhansi, Canada", "Unknown Jhansi suburb"]) {
    assert.throws(
      () => matchingBirth("20/08/1992", "04:00", place, geocode),
      /conflicts|supported exact city/,
    );
  }
});

void test("the actual source matching route calculates both supplied profiles without another birth question", async () => {
  const birth = { date: "7 April 1981", time: "10:35 AM", location_name: "Indore" };
  const execute = createTools({
    birth,
    gender: "female",
    query: "Please compare our charts.",
    history: [{ role: "user", text: "20 Aug 1992\n4am\nJhansi" }],
    env: { VEDASTRO_DIRECT_USE_LOCAL_ENGINE: "1", VEDASTRO_DIRECT_FLOW: "source" },
    reading: sourceReading,
    fetchImpl: () => assert.fail("Local matching must not send birth details elsewhere"),
  });
  const raw = await execute("get_match_report", {
    male_birth_date: "20/08/1992",
    male_birth_time: "04:00 AM",
    male_location_name: "Jhansi",
    female_birth_date: "07/04/1981",
    female_birth_time: "10:35 AM",
    female_location_name: "Indore",
  });
  const result = JSON.parse(raw);
  assert.equal(result.guna_milan.status, "ok");
  assert.ok(result.guna_milan.score_points >= 0 && result.guna_milan.score_points <= 36);
  assert.ok(result.male_chart && result.female_chart);
});
