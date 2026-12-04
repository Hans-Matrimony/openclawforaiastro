import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { sourceReading, sourceTime, sourceDate } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

void test("a spoken village address repairs a bare saved place through the actual source calculation", async () => {
  const place = "Buteri gav hai teh bansur jila kotputli behror rajasthan";
  const input = {
    user_id: "synthetic_spoken_place",
    user_gender: "male",
    query: "How will I meet my life partner?",
    language: "english",
    reply_surface: "app",
    birth: { date: "1998-10-18", time: "06:35", location_name: "Buteri" },
    history: [{ role: "user", text: place }],
  };
  const before = structuredClone(input);
  let calls = 0, readings = 0;
  const result = await openCalculationAnswer(input, {
    env: {
      OPENROUTER_API_KEY: "test",
      ASTROFRIEND_DIRECT_MODE: "production",
      ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
      VEDASTRO_DIRECT_FLOW: "source",
      ASTROFRIEND_OPEN_CALCULATION_FLOW: "1",
      ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
      ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "1",
      ASTROFRIEND_READING_WRITER_MODEL: "openai/gpt-6-luna",
    },
    makeTools: options => createTools({ ...options, reading: async (name, args) => {
      readings++;
      assert.equal(args.location_name, place);
      assert.equal(sourceDate(args.birth_date), "18/10/1998");
      assert.equal(sourceTime(args.birth_time), "06:35");
      return sourceReading(name, args, null, { rawSource: true });
    } }),
    fetchImpl: async () => {
      const choice = ++calls === 1 ? {
        finish_reason: "tool_calls",
        message: { tool_calls: [{ id: "c1", type: "function", function: {
          name: "mcp__VedAstro__get_horoscope_predictions",
          arguments: JSON.stringify({ subject: "self", birth_fields: {
            place: { message_index: 0, text: place },
          } }),
        } }] },
      } : { finish_reason: "stop", message: { content: "Here is the calculated relationship reading." } };
      return new Response(JSON.stringify({ choices: [choice], usage: { cost: 0 } }));
    },
  });
  assert.equal(readings, 1);
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
  assert.deepEqual(input, before, "Resolving the source address must not modify the saved profile");
});
