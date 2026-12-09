import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";
import { sourceReading, sourceDate, sourceTime } from "../extensions/reviewed-reading/direct/source-engine.mjs";

import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";

void test("Alwar datum accepts explicit qualifiers without substring substitution", () => {
  for (const place of ["Alwar", "Alwar Rajasthan", "Alwar, Rajasthan, India"]) {
    assert.equal(geocode(place)?.name, "Alwar");
  }
  for (const place of ["Talwara", "Alwar Punjab", "Alwar Rajasthan Punjab"]) {
    assert.equal(geocode(place), null);
  }
});

const env = { OPENROUTER_API_KEY: "test", ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" };
const history = [
  { role: "user", text: "Meri naukri ke baare mein batao." },
  { role: "assistant", text: "Janm ki tareekh, samay aur jagah bata dijiye." },
  { role: "user", text: "31-10-1993 time 2.45 p.m" },
];
const fields = {
  date: { message_index: 2, text: "31-10-1993" },
  time: { message_index: 2, text: "2.45 p.m" },
  place: { message_index: 3, text: "Alwar Rajasthan" },
};

for (const scenario of ["missing", "partial", "saved", "saved_conflict", "assistant", "invented", "pending"]) {
  void test(`self calculation uses supplied split details without profile mutation: ${scenario}`, async () => {
    const saved = { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" };
    const birth =
      ["saved","saved_conflict"].includes(scenario) ? saved : scenario === "partial" ? { date: "1993-10-31" } : null;
    const value = {
      birth,
      history: structuredClone(history),
      query: "Alwar Rajasthan. Ab naukri ka samay batao.",
      user_gender: "male",
      reply_surface: "web",
      ...(scenario === "pending" ? { profile_update_status: "needs_confirmation" } : {}),
    };
    const selected = structuredClone(fields);
    if (scenario === "assistant") {
      value.history[2].role = "assistant";
    }
    if (scenario === "invented") {
      selected.time.text = "3:45 PM";
    }
    const original = structuredClone(value);
    let calls = 0,
      calculations = 0;
    await openCalculationAnswer(value, {
      env,
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => {
            calculations++;
            assert.equal(sourceDate(args.birth_date), sourceDate(scenario === "saved" ? saved.date : "31-10-1993"));
            assert.equal(sourceTime(args.birth_time), sourceTime(scenario === "saved" ? saved.time : "2:45 pm"));
            assert.equal(
              args.location_name,
              scenario === "saved" ? saved.location_name : "Alwar Rajasthan",
            );
            return sourceReading(name, args, null, { rawSource: true });
          },
        }),
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    tool_calls: [
                      {
                        id: "self",
                        type: "function",
                        function: {
                          name: "mcp__VedAstro__get_horoscope_predictions",
                          arguments: JSON.stringify({ subject: "self", ...(scenario === "saved" ? {} : {birth_fields: selected}) }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          );
        }
        if (body.messages.at(-1).role === "user") {
          assert.match(body.messages.at(-1).content, /Correct the calculation arguments/);
          return new Response(JSON.stringify({choices:[{finish_reason:"stop",message:{content:"Please clarify the missing detail."}}]}));
        }
        const evidence = JSON.parse(body.messages.at(-1).content);
        if (["assistant", "invented", "pending", "saved_conflict"].includes(scenario)) {
          assert.ok(["unavailable", "confirmation_required", "retry_arguments"].includes(evidence.status));
        } else {
          assert.ok(evidence.chart_factors, JSON.stringify(evidence));
        }
        return new Response(
          JSON.stringify({
            choices: [
              { finish_reason: "stop", message: { content: "Kaam ke sanket mile-jule hain." } },
            ],
          }),
        );
      },
    });
    assert.equal(calculations, ["assistant", "invented", "pending", "saved_conflict"].includes(scenario) ? 0 : 1);
    assert.equal(calls, ["assistant","invented"].includes(scenario) ? 3 : 2);
    assert.deepEqual(value, original);
  });
}
