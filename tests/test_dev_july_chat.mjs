import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

for (const [surface, stage, expected] of [
  ["whatsapp", "staging", true], ["app", "staging", true], ["web", "staging", true],
  ["voice", "staging", false], ["web", "production", false], ["app", "unknown", false],
]) {
  test(`July replies for ${surface} in ${stage}: ${expected}`, async () => {
    const result = await openCalculationAnswer({
      user_id: "synthetic-july", user_gender: "male", history: [],
      reply_surface: surface, query: "Aaj din kharab tha", language: "hinglish",
    }, {
      env: {
        ASTROFRIEND_DEV_CHAT_STYLE: "july", ASTROFRIEND_DIRECT_ENVIRONMENT: stage,
        VEDASTRO_DIRECT_ENVIRONMENT: "development", ASTROFRIEND_READING_WRITER_MODEL: "existing",
        ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0", OPENROUTER_API_KEY: "fixture",
        ASTROFRIEND_DECISION_ROUTING_ENABLED: expected ? "1" : "0",
      },
      fetchImpl: async (_, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.model, expected ? "deepseek/deepseek-v4-flash" : "existing");
        const system = body.messages[0].content;
        assert.equal(system.includes("ENDING CONVERSATIONS GENTLY"), expected);
        assert.equal(system.includes("Event-reading bubble format"), !expected);
        assert.match(system, /calculate_event_timing/);
        assert.match(system, /never restart the form/);
        return Response.json({ choices: [{finish_reason: "stop", message: {content: "Aaj kya hua?"}}] });
      },
    });
    assert.equal(result.answer_model_calls, 1);
    assert.equal(result.reply, "Aaj kya hua?");
  });
}
