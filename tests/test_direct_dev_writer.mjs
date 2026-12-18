import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { sourceReading } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

const value = {
  user_id: "synthetic-dev-writer",
  user_gender: "female",
  query: "Meri naukri kab lagegi?",
  language: "hinglish",
  birth: { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" },
  history: [],
  reply_surface: "app",
};
const answer = (content, finish_reason = "stop") => ({
  finish_reason,
  message: { content },
});

void test("direct writer delivers support without a second-model review", async () => {
  let calls = 0;
  const result = await openCalculationFlow(
    { ...value, query: "Aaj udaas hoon, bas meri baat suniye." },
    {
      reviewEnabled: false,
      execute: () => assert.fail("Emotional support needs no chart calculation"),
      generate: async (body) => {
        calls++;
        assert.ok(!body.review);
        const context = JSON.parse(body.messages[1].content);
        assert.deepEqual(context.assistant_identity, { name: "Aarav", grammatical_gender: "male" });
        return answer("Aaj ka din bhaari lag raha hai. Main aapki baat sun raha hoon.");
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.modelCalls, 1);
  assert.match(result.reply, /sun raha hoon/);
});

for (const content of ["", "An unfinished reply"]) {
  void test(`direct writer rejects ${content ? "truncated" : "empty"} output`, async () => {
    await assert.rejects(
      openCalculationFlow(value, {
        reviewEnabled: false,
        generate: async () => answer(content, content ? "length" : "stop"),
      }),
      /Incomplete open calculation response|Empty open calculation answer/,
    );
  });
}

for (const outage of [false, true]) {
  void test(`direct writer keeps calculated evidence and dev retrieval without reviewer; outage=${outage}`, async () => {
    let calls = 0;
    let lookups = 0;
    const result = await openCalculationAnswer(value, {
      env: {
        OPENROUTER_API_KEY: "test",
        ASTROFRIEND_READING_WRITER_MODEL: "test-model",
        ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
        VEDASTRO_DIRECT_ENVIRONMENT: "development",
        ASTROFRIEND_DEV_INTERPRETATION_RAG: "1",
        ASTROFRIEND_DEV_INTERPRETATION_COLLECTION: "dev_interpretation_examples_v1",
        QDRANT_URL: "https://qdrant.invalid",
        QDRANT_API_KEY: "test",
      },
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => sourceReading(name, args, null, { rawSource: true }),
        }),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (String(url).startsWith("https://qdrant.invalid/")) {
          lookups++;
          assert.ok(!options.body.includes(value.birth.date));
          if (outage) {
            return new Response("{}", { status: 503 });
          }
          const condition = body.filter.must.find((x) => x.key === "condition").match.any[0];
          return new Response(
            JSON.stringify({
              result: [
                {
                  id: "example",
                  payload: {
                    version: "interpretation-examples-v1",
                    environment: "development",
                    kind: "authored_interpretation_example",
                    condition,
                    text: "Explain the applicable calculated factors in ordinary words.",
                    source: "Authored synthetic example",
                  },
                },
              ],
            }),
          );
        }
        assert.ok(!body.response_format, "No model reviewer request is allowed");
        calls++;
        if (calls === 1) {
          assert.match(body.messages[0].content, /call calculate_event_timing/);
          return new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    tool_calls: [
                      {
                        id: "timing",
                        type: "function",
                        function: {
                          name: "calculate_event_timing",
                          arguments: JSON.stringify({ subject: "self", topic: "career" }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          );
        }
        assert.equal(calls, 2, "Only the tool selection and final writer calls are needed");
        const evidence = JSON.parse(body.messages.at(-1).content);
        assert.ok(evidence.event_timing);
        assert.equal(
          evidence.interpretation_knowledge.status,
          outage ? "unavailable" : "available",
        );
        return new Response(
          JSON.stringify({
            choices: [answer("Naukri ke liye apni taiyari aur applications par dhyaan rakhiye.")],
          }),
        );
      },
    });
    assert.equal(calls, 2);
    assert.ok(lookups > 0);
    assert.equal(result.answer_model_calls, 2);
    assert.deepEqual(result.answer_validation, ["open_calculation_source_checked"]);
    assert.ok(result.answer_reading_tools.includes("calculate_event_timing"));
  });
}
