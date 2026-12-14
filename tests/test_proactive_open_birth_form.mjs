import assert from "node:assert/strict";
import test from "node:test";
import { generateProactive } from "../extensions/reviewed-reading/proactive-route.mjs";

test("an unanswered intake form does not lead to an exact location or postal request", async () => {
  for (const form of [
    "Kripya apni details yahan share karein:\n\nJanam Tithi:\nSamay:\nJanam Sthaan:",
    "Kripya apni details yahan share karein:\n\nNaam:\nJanam Tithi:\nSamay:\nJanam Sthaan:\nGender:",
  ]) {
    const result = await generateProactive({
      language: "hinglish", gender: "unknown", purpose: "customer_service", memory: [],
      history: [
        { role: "user", text: "Mere baare mein kuch batao?" },
        { role: "assistant", text: form },
      ],
    }, {
      env: { OPENROUTER_API_KEY: "fictional", ASTROFRIEND_PROACTIVE_MODEL: "fixture" },
      fetchImpl: async () => Response.json({ choices: [{ finish_reason: "stop", message: {
        content: "Janam sthaan ka exact naam ya nearby post office bataiye.",
      } }] }),
    });
    assert.equal(result.reply, "SKIP");
    assert.equal(result.skip_reason, "service_reply_repeated_question");
  }
});
