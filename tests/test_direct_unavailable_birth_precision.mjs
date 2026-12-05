import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

const env = {
  OPENROUTER_API_KEY: "test",
  ASTROFRIEND_READING_WRITER_MODEL: "openai/gpt-6-luna",
  ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
};
const choice = (message) =>
  new Response(JSON.stringify({ choices: [message], usage: { cost: 0 } }));
async function run({ availability, place = "Amritsar", role = "user", text = "No sure" } = {}) {
  let calls = 0;
  const evidence = [];
  const result = await openCalculationAnswer(
    {
      user_id: "fictional-unavailable-precision",
      reply_surface: "whatsapp",
      language: "hinglish",
      user_gender: "female",
      birth: { date: "10 July 1997", location_name: place },
      history: [
        { role: "assistant", text: "Janm ka samay kya tha?" },
        { role, text },
      ],
      query: "Ab meri shaadi ke baare mein batao.",
    },
    {
      env,
      makeTools: () => assert.fail("An unavailable time cannot authorize an exact chart"),
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.response_format, undefined);
        if (++calls === 1) {
          return choice({
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                {
                  id: "precision",
                  type: "function",
                  function: {
                    name: "calculate_event_timing",
                    arguments: JSON.stringify({
                      subject: "self",
                      topic: "marriage",
                      event: "marriage",
                      ...(availability
                        ? { birth_fields: { time: { message_index: 1, text, availability } } }
                        : {}),
                    }),
                  },
                },
              ],
            },
          });
        }
        const last = body.messages.findLast((m) => m.role === "tool");
        if (last) {
          evidence.push(JSON.parse(last.content));
        }
        return choice({
          finish_reason: "stop",
          message: { content: "Shaadi ki planning par hum baat kar sakte hain." },
        });
      },
    },
  );
  return { result, evidence, calls };
}

void test("an explicitly unavailable time does not reopen collection or become a calculated reading", async () => {
  for (const text of ["No sure", "not sure", "Time maloom nahi"]) {
    const { result, evidence, calls } = await run({ availability: "unavailable", text });
    assert.equal(calls, 2);
    assert.equal(evidence[0].status, "precision_unavailable");
    assert.deepEqual(evidence[0].unavailable_fields, ["time"]);
    assert.equal(result.answer_outcome, "calculation_unavailable");
    assert.deepEqual(result.answer_reading_tools, []);
    assert.match(evidence[0].reason, /Do not ask.*return/);
  }
});

void test("an unsupplied time still allows one targeted collection question", async () => {
  const { result, evidence } = await run();
  assert.equal(evidence[0].status, "needs_birth_details");
  assert.deepEqual(evidence[0].fields, ["time"]);
  assert.equal(result.answer_outcome, "needs_details");
});

void test("a missing birthplace is collected without reopening an explicitly unavailable time", async () => {
  const { result, evidence } = await run({ availability: "unavailable", place: "" });
  assert.equal(evidence[0].status, "needs_birth_details");
  assert.deepEqual(evidence[0].fields, ["place"]);
  assert.deepEqual(evidence[0].unavailable_fields, ["time"]);
  assert.equal(result.answer_outcome, "needs_details");
});

void test("an assistant statement cannot declare a user birth field unavailable", async () => {
  const { result, evidence } = await run({ availability: "unavailable", role: "assistant" });
  assert.equal(evidence[0].status, "retry_arguments");
  assert.deepEqual(result.answer_reading_tools, []);
});
