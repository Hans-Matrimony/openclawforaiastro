import assert from "node:assert/strict";
import test from "node:test";
import { isGenericAdEntry } from "../extensions/reviewed-reading/direct/ad-entry.mjs";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

void test("a returning ad enquiry does not resume an old unresolved birth calculation", async () => {
  for (const query of [
    "Hello! Can I get more info on this?",
    "नमस्ते! क्या मुझे इस बारे में और पता चल सकता है?",
  ]) {
    let calls = 0;
    const result = await openCalculationFlow(
      {
        query,
        birth: { date: "Dhanteras 1963", time: "08:00", location_name: "Dandeli" },
        history: [{ role: "assistant", text: "Your chart has an interesting career change." }],
      },
      {
        reviewEnabled: false,
        execute: async () => assert.fail("An ad greeting must not calculate a chart"),
        generate: async (body) => {
          calls++;
          assert.equal(body.tool_choice, "none");
          assert.match(body.messages.at(-1).content, /generic click-to-chat enquiry/);
          return {
            finish_reason: "stop",
            message: { content: "Hello! What would you like to know?" },
          };
        },
      },
    );
    assert.equal(result.outcome, "answered");
    assert.deepEqual(result.tools, []);
    assert.equal(calls, 1);
  }
  for (const query of [
    "Finance",
    "Tell me more about my chart",
    "Hello, when will I get married?",
  ]) {
    assert.equal(isGenericAdEntry({ query }), false);
  }
  assert.equal(
    isGenericAdEntry({
      query: "Hello! Can I get more info on this?",
      reply_to: { text: "My marriage reading" },
    }),
    false,
  );
});

void test("a supplied Ahmedabad transliteration retains the Sabarmati reference point", () => {
  const point = geocode("Sabarmati Ahmedabad");
  assert.ok(point);
  for (const text of ["sabarmati amdabad", "Sabarmati Amdavad Gujarat", "Sabarmati Amadavad"]) {
    assert.deepEqual(geocode(text), point, text);
  }
  for (const text of [
    "Sabarmati Amdabad Bihar",
    "Sabarmati unknown district",
    "Sabarmati Maharashtra",
  ]) {
    assert.equal(geocode(text), null, text);
  }
});

void test("finance argument aliases calculate money instead of presenting a service failure", async () => {
  for (const topic of ["finance", "finances", "income"]) {
    let calls = 0;
    const result = await openCalculationAnswer(
      {
        user_id: "synthetic_finance",
        query: "Finance",
        language: "hinglish",
        birth: { date: "18 October 1998", time: "06:35 AM", location_name: "Jaipur" },
        history: [],
      },
      {
        env: { OPENROUTER_API_KEY: "test", ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
        fetchImpl: async (_url, options) => {
          const body = JSON.parse(options.body);
        assert.match(body.messages[0].content, /short topic label following a reading is a complete follow-up/);
          assert.equal(body.response_format, undefined, "No extra reviewer");
          const message =
            ++calls === 1
              ? {
                  tool_calls: [
                    {
                      id: "money",
                      type: "function",
                      function: {
                        name: "calculate_event_timing",
                        arguments: JSON.stringify({ topic, event: "income", subject: "self" }),
                      },
                    },
                  ],
                }
              : { content: "Aapki aamdani ke baare mein calculated outlook yeh hai." };
          if (calls === 2) {
            const data = JSON.parse(body.messages.findLast((row) => row.role === "tool").content);
            assert.equal(data.calculation_scope, "money");
            assert.ok(data.event_timing);
            assert.notEqual(data.status, "unavailable");
          }
          return Response.json({
            choices: [{ finish_reason: calls === 1 ? "tool_calls" : "stop", message }],
          });
        },
      },
    );
    assert.equal(result.answer_outcome, "answered");
    assert.deepEqual(result.answer_reading_tools, ["calculate_event_timing"]);
    assert.equal(calls, 2);
  }
});
