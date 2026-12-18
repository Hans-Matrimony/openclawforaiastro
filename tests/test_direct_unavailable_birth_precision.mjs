import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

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

void test("an explicitly unavailable time gives date-only evidence without reopening time collection", async () => {
  for (const text of ["No sure", "not sure", "Time maloom nahi"]) {
    const { result, evidence, calls } = await run({ availability: "unavailable", text });
    assert.equal(calls, 2);
    assert.equal(evidence[0].status, "precision_unavailable");
    assert.deepEqual(evidence[0].unavailable_fields, ["time"]);
    assert.equal(result.answer_outcome, "calculation_unavailable");
    assert.deepEqual(result.answer_reading_tools, []);
    assert.match(evidence[0].reason, /Do not ask for the birth time again/);
    assert.match(evidence[0].reference_time, /^00:00 local/);
    assert.ok(evidence[0].date_only_planet_signs.length > 0);
  }
});

void test("an unsupplied time still allows one targeted collection question", async () => {
  const { result, evidence } = await run();
  assert.equal(evidence[0].status, "needs_birth_details");
  assert.deepEqual(evidence[0].fields, ["time"]);
  assert.equal(result.answer_outcome, "needs_details");
});

void test("a source-backed unknown self birth time survives a missing model field selection", async () => {
  const {result, evidence} = await run({text: "Mujhe mera time nahin pata, date of birth pata hai"});
  assert.equal(evidence[0].status, "precision_unavailable");
  assert.deepEqual(evidence[0].unavailable_fields, ["time"]);
  assert.equal(result.answer_outcome, "calculation_unavailable");
  assert.deepEqual(result.answer_reading_tools, []);

  const other = await run({text: "Mujhe mere bete ka time nahin pata"});
  assert.deepEqual(other.evidence[0].fields, ["time"]);
});

void test("a missing birthplace is collected without reopening an explicitly unavailable time", async () => {
  const { result, evidence } = await run({ availability: "unavailable", place: "" });
  assert.equal(evidence[0].status, "needs_birth_details");
  assert.deepEqual(evidence[0].fields, ["place"]);
  assert.deepEqual(evidence[0].unavailable_fields, ["time"]);
  assert.equal(result.answer_outcome, "needs_details");
  assert.match(evidence[0].reason, /general date-only reading can continue/);
  assert.match(evidence[0].reason, /Do not promise exact event timing/);
});

void test("unknown-time and ambiguous-place follow-ups keep the calculator's capability boundary in the initial draft", async () => {
  for (const query of ["Taim nhi pata", "Bhor, my"]) {
    let calls = 0;
    const history = [
      { role: "user", text: "Meri naukri ke baare mein batao" },
      { role: "assistant", text: "Janam ki tareekh, samay aur jagah bata dijiye" },
      { role: "user", text: "18 October 1996" },
      { role: "user", text: "Taim nhi pata" },
      { role: "assistant", text: "Janam ka shehar ya gaon bata dijiye" },
    ];
    const reply = "Aap naukri dhoondh rahe hain ya badalne ka soch rahe hain?";
    const result = await openCalculationFlow(
      { query, language: "hinglish", history, birth: { date: "18 October 1996" } },
      {
        reviewEnabled: false,
        execute: () => assert.fail("The draft must not fabricate a chart result"),
        generate: async (body) => {
          calls++;
          assert.equal(body.review, undefined);
          assert.equal(body.tool_choice, "auto");
          const context = JSON.parse(body.messages[1].content);
          assert.deepEqual(
            context.history,
            history.map((item, index) => ({ ...item, index })),
          );
          assert.equal(context.latest_message, query);
          assert.match(
            body.messages[0].content,
            /Collecting a missing birthplace supports a general reading/,
          );
          assert.match(
            body.messages[0].content,
            /Only a new user-supplied clock can support precise timing, a house reading or an event window/,
          );
          assert.match(body.messages[0].content, /already been acknowledged.*without repeating it/);
          assert.match(body.messages[0].content, /End the reply immediately after the missing-field question or form/);
          assert.match(body.messages[0].content, /place names, abbreviations/);
          assert.match(
            body.messages[0].content,
            /Do not expand an unclear place abbreviation into a confirmed state or district/,
          );
          return { finish_reason: "stop", message: { content: reply } };
        },
      },
    );
    assert.equal(calls, 1);
    assert.equal(result.reply, reply);
  }
});

void test("an assistant statement cannot declare a user birth field unavailable", async () => {
  const { result, evidence } = await run({ availability: "unavailable", role: "assistant" });
  assert.equal(evidence[0].status, "retry_arguments");
  assert.deepEqual(result.answer_reading_tools, []);
});
