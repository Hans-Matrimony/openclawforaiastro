import assert from "node:assert/strict";
import test from "node:test";
import { localBirthTime } from "../extensions/reviewed-reading/direct/assets/dev-v2/matching-birth.mjs";
import { sourceReading } from "../extensions/reviewed-reading/direct/source-engine.mjs";

for (const [place, date, clock, expected] of [
  ["Delhi", "14/03/1995", "10:30", "1995-03-14T05:00:00.000Z"],
  ["New York", "14/01/1995", "13:20", "1995-01-14T18:20:00.000Z"],
  ["New York", "14/07/1995", "13:20", "1995-07-14T17:20:00.000Z"],
  ["London", "14/07/1995", "13:20", "1995-07-14T12:20:00.000Z"],
  ["Sydney", "29/02/2000", "04:15", "2000-02-28T17:15:00.000Z"],
]) {
  void test(`natal and transit tools use the correct birth instant: ${place} ${date}`, async () => {
    const input = { birth_date: date, birth_time: clock, location_name: place };
    const natal = JSON.parse(
      (await sourceReading("get_horoscope_predictions", input, null, { rawSource: true }))
        .content[0].text,
    );
    const transits = JSON.parse(
      (await sourceReading("get_current_transits", input, null, { rawSource: true })).content[0]
        .text,
    );
    assert.equal(natal.birth_chart.utc_time, expected);
    assert.deepEqual(transits.natal_ascendant, natal.birth_chart.ascendant);
    assert.deepEqual(transits.current_mahadasha, natal.dasha.current_mahadasha);
    assert.deepEqual(input, { birth_date: date, birth_time: clock, location_name: place });
  });
}

for (const [city, date, time] of [
  ["New York", "08/03/2026", "02:30"],
  ["New York", "01/11/2026", "01:30"],
  ["London", "29/03/2026", "01:30"],
  ["London", "25/10/2026", "01:30"],
]) {
  void test(`DST gap or repeated clock is not silently guessed: ${city} ${date}`, async () => {
    await assert.rejects(
      sourceReading(
        "get_horoscope_predictions",
        {
          birth_date: date,
          birth_time: time,
          location_name: city,
        },
        null,
        { rawSource: true },
      ),
      /ambiguous or nonexistent/u,
    );
  });
}

void test("fixed negative half-hour offsets apply the sign once and preserve location", () => {
  const loc = { name: "Synthetic fixed-offset location", tzOffset: "-03:30" };
  const original = structuredClone(loc);
  const result = localBirthTime(Date.UTC(1995, 0, 14, 23, 50), loc);
  assert.equal(result.utc.toISOString(), "1995-01-15T03:20:00.000Z");
  assert.deepEqual(result.loc, original);
  assert.deepEqual(loc, original);
});
