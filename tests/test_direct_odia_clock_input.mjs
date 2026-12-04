import assert from "node:assert/strict";
import test from "node:test";
import { birthKey } from "../extensions/reviewed-reading/direct/birth-evidence.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { sourceTime } from "../extensions/reviewed-reading/direct/source-engine.mjs";

void test("explicit Odia morning clocks and hour-only dayparts reuse the supplied time", () => {
  for (const [input, expected] of [
    ["sakal 8ta bele", "08:00"],
    ["sakal 8ta", "08:00"],
    ["ସକାଳ ୮ଟା ବେଳେ", "08:00"],
    ["ସକାଳ୮ଟାବେଳେ", "08:00"],
    ["ସକାଳ ୮:୧୫ଟା", "08:15"],
    ["8 morning", "08:00"],
    ["8 ସକାଳ", "08:00"],
    ["8 evening", "20:00"],
    ["12 afternoon", "12:00"],
  ]) {
    assert.equal(sourceTime(input), expected, input);
    assert.ok(birthKey({ date: "14 August 1998", time: input, location_name: "Jaipur" }), input);
  }
  for (const input of [
    "8ta",
    "ସକାଳ ୮ରୁ୯ଟା",
    "sakal 8 or 9ta",
    "sakal 13ta",
    "sakal 8:75ta",
    "sakal 8ta PM",
    "sakal 8ta tomorrow",
    "8 morning or evening",
    "5/5 am",
  ]) {
    assert.throws(() => sourceTime(input), /Invalid birth time/, input);
  }
});

void test("an exact user-authored Odia clock reaches source execution without another detail question", async () => {
  let calls = 0;
  const result = await openCalculationAnswer(
    {
      user_id: "synthetic_odia_clock",
      query: "ମୋ ବିଷୟରେ କହନ୍ତୁ",
      language: "odia",
      birth: { date: "14 August 1998", time: "", location_name: "Jaipur" },
      history: [{ role: "user", text: "ସମୟ ବୋଉ kahutila sakal 8ta bele" }],
    },
    {
      env: { OPENROUTER_API_KEY: "fixture", ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
      makeMemory: () => ({
        read: async () => [],
        write: async () => assert.fail("No profile writes"),
      }),
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.response_format, undefined);
        if (++calls === 1) {
          return Response.json({
            choices: [
              {
                finish_reason: "tool_calls",
                message: {
                  tool_calls: [
                    {
                      id: "chart",
                      type: "function",
                      function: {
                        name: "mcp__VedAstro__get_horoscope_predictions",
                        arguments: JSON.stringify({
                          subject: "self",
                          birth_fields: { time: { message_index: 0, text: "sakal 8ta bele" } },
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          });
        }
        assert.equal(calls, 2, "No argument-selection loop or extra model review");
        const evidence = JSON.parse(body.messages.findLast((m) => m.role === "tool").content);
        assert.ok(evidence.chart_factors, "Actual local chart succeeds with the supplied clock");
        assert.notEqual(evidence.status, "needs_birth_details");
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: "ଆପଣଙ୍କ ଜନ୍ମବିବରଣୀ ଅନୁସାରେ ଦେଖୁଛି।" } }],
        });
      },
    },
  );
  assert.equal(calls, 2);
  assert.equal(result.answer_outcome, "answered");
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
});
