import assert from "node:assert/strict";
import test from "node:test";
import { generateProactive } from "../extensions/reviewed-reading/proactive-route.mjs";

test("an unanswered intake form does not lead to an exact location or postal request", async () => {
  for (const form of [
    "Kripya apni details yahan share karein:\n\nJanam Tithi:\nSamay:\nJanam Sthaan:",
    "Kripya apni details yahan share karein:\n\nNaam:\nJanam Tithi:\nSamay:\nJanam Sthaan:\nGender:",
  ]) {
    const result = await generateProactive({
      language: "hinglish", gender: "unknown", purpose: "customer_service", memory: ["Birth place is Fictional City"],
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

test("an explicit first-contact reading can resume an empty birth form without repeating it", async () => {
  for (const [language, text, expected] of [
    ["hinglish", "Meri shaadi kab hogi?", /ek-ek karke/u],
    ["english", "When will I get married?", /one at a time/u],
    ["hindi", "मेरी शादी कब होगी?", /एक-एक करके/u],
  ]) {
    const result = await generateProactive({
      language, gender: "unknown", purpose: "customer_service", memory: [],
      history: [
        { role: "user", text },
        { role: "assistant", text: "Please share your details.\nDate of birth:\nBirth time:\nPlace of birth:" },
      ],
    }, { fetchImpl: () => assert.fail("The open form needs no model request") });
    assert.match(result.reply, expected);
    assert.doesNotMatch(result.reply, /post office|postcode|date of birth|birth time/iu);
    assert.equal(result.cost_usd, 0);
  }
});

test("a greeting receives neutral help without repeating the assistant-generated form", async () => {
  const result = await generateProactive({
    language: "english", gender: "unknown", purpose: "customer_service", memory: [],
    history: [
      { role: "user", text: "Hi" },
      { role: "assistant", text: "Date of birth:\nBirth time:\nPlace of birth:" },
    ],
  }, {
    env: { OPENROUTER_API_KEY: "fixture", ASTROFRIEND_PROACTIVE_MODEL: "fixture" },
    fetchImpl: async () => Response.json({
      choices: [{ finish_reason: "stop", message: { content: "SKIP" } }],
    }),
  });
  assert.equal(result.reply, "If you still need help with your reading or have a question, I'm here to help.");
});

test("an acknowledged photo without a question can get one service clarification", async () => {
  const request = { role: "user", text: "[Image: https://example.invalid/fixture.jpg]" };
  const acknowledgment = {
    role: "assistant", text: "I notice you've shared a few photos. I'm here whenever you'd like to talk.\n\nIf you'd like a reading, please share your birth details.",
  };
  const context = { language: "english", gender: "unknown", purpose: "customer_service", memory: [] };
  const result = await generateProactive({ ...context, history: [request, acknowledgment] }, {
    env: {}, fetchImpl: () => assert.fail("The clarification needs no model request"),
  });
  assert.deepEqual(result, {
    reply: "What would you like help with regarding the photo you shared?",
    cost_usd: 0,
  });
  for (const text of [
    "I see you shared a photo. What would you like to know about it?",
    "You shared a photo showing the payment confirmation. Your subscription is active.",
  ]) {
    const other = await generateProactive({ ...context, history: [request, { ...acknowledgment, text }] }, {
      env: { OPENROUTER_API_KEY: "fixture", ASTROFRIEND_PROACTIVE_MODEL: "fixture" },
      fetchImpl: async () => Response.json({
        choices: [{ finish_reason: "stop", message: { content: "SKIP" } }],
      }),
    });
    assert.match(other.reply, /If you still need help with your reading/iu);
  }
});

test("a topicless request for help can follow up after a plain acknowledgment", async () => {
  const request = { role: "user", text: "I need help" };
  const context = { language: "english", gender: "unknown", purpose: "customer_service", memory: [] };
  const plainAcknowledgment = { role: "assistant", text: "Of course." };
  assert.deepEqual(await generateProactive({ ...context, history: [request, plainAcknowledgment] }, {
    env: {}, fetchImpl: () => assert.fail("A generic service clarification needs no model request"),
  }), { reply: "What would you like help with?", cost_usd: 0 });
  for (const history of [
    [{ role: "user", text: "Hello" }, plainAcknowledgment],
    [request, { role: "assistant", text: "What would you like help with?" }],
  ]) {
    const skipped = await generateProactive({ ...context, history }, {
      env: { OPENROUTER_API_KEY: "fixture", ASTROFRIEND_PROACTIVE_MODEL: "fixture" },
      fetchImpl: async () => Response.json({
        choices: [{ finish_reason: "stop", message: { content: "SKIP" } }],
      }),
    });
    assert.match(skipped.reply, /If you still need help with your reading/iu);
  }
});

test("a saved skip recheck never falls through to the model", async () => {
  const value = {
    language: "english", gender: "unknown", purpose: "customer_service", memory: [], saved_skip_recheck: true,
    history: [{ role: "user", text: "Hello" }, { role: "assistant", text: "How can I help?" }],
  };
  const opts = { env: { OPENROUTER_API_KEY: "fixture" }, fetchImpl: () => assert.fail("No model use during recovery") };
  assert.deepEqual(await generateProactive(value, opts), {
    reply: "If you still need help with your reading or have a question, I'm here to help.", cost_usd: 0,
  });
  value.history = [{ role: "user", text: "Can you help?" }, { role: "assistant", text: "Sure." }];
  assert.deepEqual(await generateProactive(value, opts), { reply: "What would you like help with?", cost_usd: 0 });
  await assert.rejects(generateProactive({ ...value, purpose: undefined }, opts));
});

test("an unfinished intake continues after the user says they do not know their birth time", async () => {
  const value = {
    language: "hinglish", gender: "unknown", purpose: "customer_service", memory: [], saved_skip_recheck: true,
    history: [
      { role: "assistant", text: "Kripya apni details share karein:\nSamay:" },
      { role: "user", text: "Time?" },
      { role: "assistant", text: "Aapka janam samay kya tha? Agar yaad nahi hai toh bata dijiye." },
      { role: "user", text: "Malum nhi" },
      { role: "assistant", text: "Koi baat nahi, janam ka samay yaad nahi hai. Use dobara batane ki zaroorat nahi." },
    ],
  };
  const opts = { env: {}, fetchImpl: () => assert.fail("Continuing this intake needs no model call") };
  const result = await generateProactive(value, opts);
  assert.match(result.reply, /jo janam ki details aapne di hain/);
  assert.doesNotMatch(result.reply, /samay|time|DOB|post office/i);
  assert.equal(result.cost_usd, 0);
  value.history[0].text = "Kripya apni details share karein:\nJanam Tithi:\nSamay:";
  assert.equal((await generateProactive(value, opts)).reply, "Aap apni reading ya kisi sawaal mein madad chahein, toh bataiye.");
});

test("saved-skip replay offers localized help for payment, clarification, and reading acknowledgment", async () => {
  const context = { language: "hinglish", gender: "unknown", purpose: "customer_service", memory: [], saved_skip_recheck: true };
  const opts = { env: {}, fetchImpl: () => assert.fail("These follow-ups need no model call") };
  for (const [history, expected] of [
    [[{role:"user",text:"Reading kab hogi"}, {role:"assistant",text:"I understand your question."}, {role:"assistant",text:"Payment link: Monthly Plan - Rs.499"}], /Payment karte waqt koi dikkat/u],
    [[{role:"user",text:"Yes"}, {role:"assistant",text:"Aapka “haan” kis baat par hai, form ya delivery?"}], /Jo baat hum clear kar rahe the/u],
    [[{role:"user",text:"A reading using my birth details"}, {role:"assistant",text:"Here is the reading."}, {role:"user",text:"Ok"}, {role:"assistant",text:"Theek hai."}], /Reading ko lekar koi aur sawaal/u],
  ]) {
    const result = await generateProactive({ ...context, history }, opts);
    assert.match(result.reply, expected);
    assert.equal(result.cost_usd, 0);
  }
  const skipped = await generateProactive({
    ...context,
    history: [{ role: "user", text: "No thanks" }, { role: "assistant", text: "Payment link: Monthly Plan" }],
  }, opts);
  assert.equal(skipped.reply, "SKIP");
});
