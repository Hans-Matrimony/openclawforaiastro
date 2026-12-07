import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

void test("same writer receives contextual closing and exception rules without an extra call", async () => {
  const reply = "Your experience can help you decide which roles fit.\n\nWhat kind of work would you like to explore next?";
  let calls = 0;
  const result = await openCalculationFlow({ query: "How should I explore a new career?", language: "english", history: [] }, {
    reviewEnabled: false,
    execute: () => assert.fail("Practical advice requires no chart"),
    generate: async ({ messages }) => {
      calls++;
      const prompt = messages[0].content;
      assert.match(prompt, /ONE brief, context-specific follow-up question in its own final chat paragraph/);
      assert.match(prompt, /date bounds and any verdict before this question/);
      assert.match(prompt, /payment or access replies, birth intake/);
      assert.match(prompt, /explicit requests for no questions or listening only/);
      assert.match(prompt, /Never repeat a question already answered or just asked/);
      return { finish_reason: "stop", message: { content: reply } };
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.reply, reply);
  assert.deepEqual(result.tools, []);
});
