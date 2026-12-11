import assert from "node:assert/strict";
import test from "node:test";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { matchingFormText } from "../extensions/reviewed-reading/direct/matching-text.mjs";
import {
  sourceDate,
  sourceReading,
  sourceTime,
} from "../extensions/reviewed-reading/direct/source-engine.mjs";

void test("explicit midnight and noon reach the chart engine on the supplied date", async () => {
  for (const [input, expected] of [["midnight", "00:00"], ["noon", "12:00"]]) {
    const result = await sourceReading(
      "get_horoscope_predictions",
      { birth_date: "18-04-1996", birth_time: input, location_name: "Jaipur Rajasthan" },
      null,
      { rawSource: true },
    );
    assert.equal(sourceTime(input), expected);
    assert.ok(JSON.parse(result.content[0].text).birth_chart);
  }
  for (const input of ["raat 12 baje", "midnight or noon", "midnight next day"]) {
    assert.throws(() => sourceTime(input), /Invalid birth time/);
  }
});

void test("comma-separated source dates keep the existing day-month-year convention", async () => {
  for (const date of ["12,4,1990", "12, 4, 1990", "1990,4,12"]) {
    assert.equal(sourceDate(date), "12/4/1990");
    let selected;
    await sourceReading(
      "get_current_transits",
      { birth_date: date, birth_time: "14:45", location_name: "Delhi" },
      null,
      {
        loadEngine: async () => ({
          get_current_transits: (args) => {
            selected = args;
            return { content: [] };
          },
        }),
      },
    );
    assert.equal(selected.birth_date, "12/4/1990");
  }
  for (const date of ["31,2,1990", "12,4,1990 or 1991", "12,4,90", "12,4,1990 extra"]) {
    assert.throws(() => sourceDate(date), /Invalid birth date/);
  }
});
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

void test("explicit dotted meridiem and daypart clocks keep the supplied time", async () => {
  for (const value of ["2.45 p.m", "2.45 p.m.", "02:45 P. M.", "2-45 afternoon", "2,45 PM"]) {
    assert.equal(sourceTime(value), "14:45", value);
  }
  assert.equal(sourceTime("8-50 morning"), "08:50");
  assert.equal(sourceTime("8:50 सुबह"), "08:50");
  assert.equal(sourceTime("7:15 सायंकाळी"), "19:15");
  for (const value of [
    "2.75 p.m",
    "13.45 p.m",
    "2.45 a.m p.m",
    "2.45 p.m or a.m",
    "2.45 p.m tomorrow",
    "5/5 am",
  ]) {
    assert.throws(() => sourceTime(value), value);
  }
  const report = await sourceReading("get_horoscope_predictions", {
    birth_date: "31-10-1993",
    birth_time: "2.45 p.m",
    location_name: "Alwar Rajasthan",
  });
  const chart = JSON.parse(report.content[0].text);
  assert.ok(chart.birth_chart);
  assert.doesNotMatch(JSON.stringify(chart), /birthplace_unresolved|NaN/);
});

void test("explicit comma-separated clock keeps its minutes and meridiem", () => {
  for (const input of ["9 ,15am", "9,15 AM", "09,15am"]) {
    assert.equal(sourceTime(input), "09:15");
    assert.equal(sourceTime(matchingFormText(input)), "09:15");
  }
  assert.equal(sourceTime("9,15pm"), "21:15");
  for (const invalid of ["9,15", "9,75am", "13,15pm", "9,15am or pm", "9,15amfoo", "9,15,30am"]) {
    assert.throws(() => sourceTime(invalid));
  }
});

void test("new source outlook reaches the agent without changing calculated evidence", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-23T12:00:00Z") });
  const args = { birth_date: "3/1/2001", birth_time: "05:00", location_name: "Delhi" };
  const upstream = JSON.parse(get_horoscope_predictions(args).content[0].text);
  const actual = JSON.parse(
    (await sourceReading("get_horoscope_predictions", args)).content[0].text,
  );
  const { instruction: upstreamInstruction, ...upstreamEvidence } = upstream;
  const { instruction, evidence_scope, ...actualEvidence } = actual;
  assert.match(evidence_scope.placements, /natal placements only/);
  assert.match(evidence_scope.timing, /does not calculate event-specific windows/);
  assert.deepEqual(actualEvidence, upstreamEvidence);
  assert.notEqual(instruction, upstreamInstruction);
  assert.doesNotMatch(instruction, /2027|3-4/);
  assert.match(instruction, /period boundaries, not guaranteed event dates/);
  assert.ok(actual.dasha.upcoming_antardashas.length > 0);
  assert.ok(actual.dasha.next_mahadasha.from > "2026-10-23");
  for (const period of actual.dasha.upcoming_antardashas) {
    assert.ok(period.from > "2026-10-23");
    assert.ok(period.to > period.from);
    assert.ok(actual.timeline_note.includes(period.from));
  }
});

void test("local source engine is the default and returns tool text without network or rewriting", async () => {
  const execute = createTools({
    memory: {},
    env: {},
    reading: async (name, args, birth) => {
      assert.equal(name, "get_current_transits");
      assert.equal(args.query_text, "today");
      assert.equal(birth.location_name, "Delhi");
      return { content: [{ type: "text", text: "Exact source result." }] };
    },
    birth: { location_name: "Delhi" },
    fetchImpl: () => {
      throw new Error("Network must not run");
    },
  });
  assert.equal(
    await execute("mcp__VedAstro__get_current_transits", { query_text: "today" }),
    "Exact source result.",
  );
});

void test("source adapter handles saved ISO dates and 12-hour input without altering calculation output", async () => {
  const result = { content: [{ type: "text", text: "source output" }] };
  const loadEngine = async () => ({
    get_horoscope_predictions: (args) => {
      assert.deepEqual(args, {
        birth_date: "3/1/2001",
        birth_time: "05:00",
        location_name: "Delhi",
      });
      return result;
    },
  });
  assert.equal(
    await sourceReading(
      "get_horoscope_predictions",
      {},
      { date: "2001-01-03", time: "5:00 AM", place: "Delhi" },
      { loadEngine },
    ),
    result,
  );
});

void test("invalid dates and times fail before loading the engine", async () => {
  const loadEngine = () => {
    throw new Error("should not load");
  };
  for (const birth of [
    { date: "2001-02-30", time: "05:00" },
    { date: "2001-01-03", time: "25:00" },
  ]) {
    await assert.rejects(
      sourceReading("get_horoscope_predictions", {}, birth, { loadEngine }),
      /Invalid birth/,
    );
  }
});

void test("saved month-name dates normalize without guessing or changing the selected person", async () => {
  for (const date of [
    "14 September 2002",
    "14th september 2002",
    "14 Sep 2002",
    "14 Sept. 2002",
    "September 14, 2002",
    " 14-september-2002 ",
  ]) {
    let input;
    await sourceReading(
      "get_current_transits",
      {},
      { date, time: "6:00 am", location_name: "Delhi" },
      {
        loadEngine: async () => ({
          get_current_transits: (args) => {
            input = args;
            return { content: [] };
          },
        }),
      },
    );
    assert.deepEqual(
      input,
      { birth_date: "14/9/2002", birth_time: "06:00", location_name: "Delhi" },
      date,
    );
  }
  for (const date of [
    "31 June 2002",
    "29 February 2001",
    "14 Septober 2002",
    "September 2002",
    "next June",
    "14 September 2002 or 2003",
  ]) {
    await assert.rejects(
      sourceReading(
        "get_current_transits",
        {},
        { date, time: "06:00", place: "Delhi" },
        {
          loadEngine: () => assert.fail("Invalid date must not reach calculator"),
        },
      ),
      /Invalid birth date/,
      date,
    );
  }
});

void test("selected self month-name profile reaches the real calculator despite model formatting", async () => {
  const query = "Meri shadi kab hogi";
  const birth = { date: "14 September 2002", time: "6:00 am", location_name: "Delhi" };
  const execute = createTools({
    memory: {},
    birth,
    query,
    history: [],
    env: { VEDASTRO_DIRECT_FLOW: "source" },
  });
  const actual = JSON.parse(
    await execute("mcp__VedAstro__get_horoscope_predictions", {
      birth_date: "2002-09-14",
      birth_time: "06:00",
      location_name: "Delhi",
      query_text: query,
    }),
  );
  const numeric = JSON.parse(
    (
      await sourceReading(
        "get_horoscope_predictions",
        {},
        { ...birth, date: "2002-09-14" },
        { rawSource: true },
      )
    ).content[0].text,
  );
  assert.equal(actual.engine, "local-sweph-v2");
  assert.deepEqual(actual, numeric);
});

void test("actual Dev calculation produces complete natal, transit, horary and matching tools", async () => {
  const birth = { date: "2001-01-03", time: "05:00", location_name: "Delhi" };
  const natal = JSON.parse(
    (await sourceReading("get_horoscope_predictions", {}, birth)).content[0].text,
  );
  assert.equal(natal.engine, "local-sweph-v2");
  assert.equal(natal.ashtakavarga.grand_total, 337);
  assert.equal(natal.birth_chart.utc_time, "2001-01-02T23:30:00.000Z");
  assert.ok(natal.verdict_signals);
  const transit = JSON.parse(
    (await sourceReading("get_current_transits", {}, birth)).content[0].text,
  );
  assert.equal(transit.gochara.length, 9);
  const horary = JSON.parse(
    (
      await sourceReading(
        "get_horary_prediction",
        { horary_number: 123, question_text: "Will it happen?" },
        birth,
      )
    ).content[0].text,
  );
  assert.equal(horary.horary_number, 123);
  const match = JSON.parse(
    (
      await sourceReading("get_match_report", {
        male_birth_date: "2001-01-03",
        male_birth_time: "05:00",
        male_location_name: "Delhi",
        female_birth_date: "2000-01-01",
        female_birth_time: "12:00",
        female_location_name: "Mumbai",
      })
    ).content[0].text,
  );
  assert.ok(match.compatibility);
});

void test("complete apostrophe-separated dates preserve literal day, month and year", () => {
  for (const date of ["18'04'1996", "18\u201904\u20191996", "18 ' 04 ' 1996"]) {
    assert.equal(sourceDate(date), "18/4/1996");
  }
  for (const date of ["31'02'1996", "18'04'96", "18'04'1996 or 1997"]) {
    assert.throws(() => sourceDate(date));
  }
});
