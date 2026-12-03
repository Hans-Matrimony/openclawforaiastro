import assert from "node:assert/strict";
import test from "node:test";
import { validateDirectInput } from "../extensions/reviewed-reading/direct-route.mjs";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

void test("voice transcription provenance reaches the existing generation without rewriting source facts or adding calls", async () => {
  const value = {
    user_id: "synthetic",
    query: "صبح پانچ بج کر پندرہ منٹ",
    language: "hinglish",
    input_mode: "audio",
    history: [{ role: "user", text: "Meri shaadi kab hogi" }],
  };
  validateDirectInput(value);
  for (const input_mode of ["video", true, {}, null]) {
    assert.throws(() => validateDirectInput({ ...value, input_mode }));
  }
  let calls = 0;
  const result = await openCalculationFlow(value, {
    reviewEnabled: false,
    execute: () => assert.fail("No calculation during clarification"),
    generate: async (body) => {
      calls++;
      const context = JSON.parse(body.messages[1].content);
      assert.equal(context.latest_message, value.query);
      assert.equal(context.input_mode, "audio");
      assert.equal(context.user_context.neutral_fragment_language_hint, "hinglish");
      assert.deepEqual(context.history[0].text, value.history[0].text);
      return {
        finish_reason: "stop",
        message: { content: "Subah 5:15 note hai. Bas janm-sthan bata dein." },
      };
    },
  });
  assert.equal(calls, 1);
  assert.match(result.reply, /5:15/);
});
