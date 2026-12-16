import assert from "node:assert/strict";
import test from "node:test";
import { birthKey, sameBirth } from "../extensions/reviewed-reading/direct/birth-evidence.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { sourceDate, sourceTime, sourceReading } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

void test("saved birth formats share the calculator's date and clock grammar", () => {
  for (const date of ["27 November 1998", "November 27th 1998", "27/11/1998", "1998/11/27",
    "27 11 1998", "27111998", "२७/११/१९९८", "২৭/১১/১৯৯৮"]) {
    assert.equal(sourceDate(date), "27/11/1998", date);
  }
  for (const time of ["9:50AM", "9.50 a.m.", "०९:५०", "০৯:৫০", "सुबह ९:५०"]) {
    assert.equal(sourceTime(time), "09:50", time);
  }
  assert.throws(() => sourceDate("३१/०२/१९९८"), /Invalid birth date/);
});

void test("saved birth identity accepts the calculator's explicit clock formats", () => {
  const birth = { date: "11 julay 1994", location_name: "sabarmati amdabad" };
  for (const time of [
    "sub 7 :45",
    "subah 7:45",
    "7:45 morning",
    "2.45 p.m.",
    "02:45 P. M.",
    "3-20pm",
    "12.12pm",
    "19:45",
    "8 PM",
    "8pm",
    "8 p.m.",
    "8 PM Friday",
    "12 AM",
    "12 PM",
    "19:45:30",
    "7:45:30 p.m.",
    "7 : 45 PM",
  ]) {
    const normalized = sourceTime(time);
    assert.ok(birthKey({ ...birth, time }), time);
    assert.ok(sameBirth({ ...birth, time }, { ...birth, time: normalized }), time);
  }
  for (const time of [
    "",
    "unknown",
    "13:45 PM",
    "7:75 AM",
    "7:45 AM or PM",
    "7:45 tomorrow",
    "00:45 AM",
    "0 PM",
    "13 AM",
    "8",
    "8 PM or 9 PM",
    "8 PM tomorrow",
    "19:45:60",
    "19:75:30",
  ]) {
    assert.equal(birthKey({ ...birth, time }), null, time);
  }
});

void test("the birth identity uses calculator output without changing existing keys", () => {
  const birth = { date: "05/01/2000", time: "12:05:10 a.m.", location_name: " Jaipur, India " };
  assert.deepEqual(birthKey(birth), { date: "2000-1-5", time: "0:5", place: "jaipur,india" });
  assert.equal(birthKey({ ...birth, date: "29/02/2001" }), null);
  assert.equal(birthKey({ ...birth, time: "12:05:60 AM" }), null);
  assert.equal(birthKey({ ...birth, location_name: "Unknown" }), null);
});

void test("an absent review setting never restores a second model judge", async () => {
  let calls = 0;
  const result = await openCalculationAnswer(
    {
      user_id: "synthetic_default_without_judge",
      query: "Hello",
      history: [],
      language: "english",
    },
    {
      env: { OPENROUTER_API_KEY: "fixture" },
      fetchImpl: async (_url, options) => {
        calls++;
        assert.equal(calls, 1);
        assert.equal(JSON.parse(options.body).response_format, undefined);
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: "Hello! How are you?" } }],
        });
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.answer_outcome, "answered");
  assert.ok(result.answer_validation.includes("open_calculation_source_checked"));
});

void test("a complete saved spoken form calculates without asking for known fields again", async () => {
  const birth = { date: "11 julay 1994", time: "sub 7 :45", location_name: "sabarmati amdabad" };
  const before = structuredClone(birth);
  let requests = 0,
    readings = 0;
  const result = await openCalculationAnswer(
    {
      user_id: "synthetic_saved_clock_contract",
      user_gender: "female",
      language: "hinglish",
      query: "Mere career ke baare mein batao.",
      birth,
      reply_surface: "whatsapp",
      history: [
        {
          role: "user",
          text: "Meri birth date 11 julay 1994, time sub 7 :45 aur jagah sabarmati amdabad hai.",
        },
      ],
    },
    {
      env: { OPENROUTER_API_KEY: "fixture", ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
      makeMemory: () => ({
        read: async () => [],
        write: async () => {
          throw Error("No profile writes");
        },
      }),
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => {
            readings++;
            return sourceReading(name, args, birth, { rawSource: true });
          },
        }),
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.response_format, undefined);
        requests++;
        if (requests === 2) {
          const tool = body.messages.findLast((message) => message.role === "tool");
          assert.ok(tool);
          const payload = JSON.parse(tool.content);
          assert.ok(
            payload.chart_factors,
            "complete birth must reach actual local chart calculation",
          );
          assert.notEqual(payload.status, "needs_birth_details");
        }
        assert.ok(requests <= 2, "no repeated argument-selection loop");
        const message =
          requests === 1
            ? {
                tool_calls: [
                  {
                    id: "chart",
                    type: "function",
                    function: {
                      name: "mcp__VedAstro__get_horoscope_predictions",
                      arguments: JSON.stringify({ subject: "self" }),
                    },
                  },
                ],
              }
            : { content: "Career mein mehnat ka phal dheere mil sakta hai." };
        return new Response(
          JSON.stringify({
            choices: [{ finish_reason: requests === 1 ? "tool_calls" : "stop", message }],
          }),
        );
      },
    },
  );
  assert.equal(requests, 2);
  assert.equal(readings, 1);
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
  assert.deepEqual(birth, before, "source profile stays unchanged");
});
