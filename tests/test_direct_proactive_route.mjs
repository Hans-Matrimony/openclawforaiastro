import assert from "node:assert/strict";
import test from "node:test";
import { generateProactive, validateProactiveInput } from "../extensions/reviewed-reading/proactive-route.mjs";

void test("a mapped birthplace does not trigger a postal follow-up", async () => {
  const value = { language: "hinglish", gender: "unknown", purpose: "customer_service", memory: [], history: [
    { role: "assistant", text: "Janam sthaan bata dijiye?" },
    { role: "user", text: "Killa Pardi, Valsad" },
  ] };
  const response = await generateProactive(value, {
    env: { OPENROUTER_API_KEY: "fixture", ASTROFRIEND_PROACTIVE_MODEL: "fixture" },
    fetchImpl: async () => Response.json({ choices: [{ finish_reason: "stop", message: {
      content: "Killa Pardi, Valsad ke janam sthan ke liye konsi post office service karti hai?",
    } }] }),
  });
  assert.equal(response.reply, "SKIP");
  assert.equal(response.skip_reason, "service_reply_repeated_question");
});
import directAnswer from "../extensions/direct-answer/index.ts";

void test("production direct-answer plugin registers the exact authenticated follow-up route", () => {
  const routes = [];
  directAnswer.register({ registerHttpRoute: (route) => routes.push(route) });
  const route = routes.find(({ path }) => path === "/astrofriend/proactive-followup");
  assert.equal(route?.auth, "gateway");
  assert.equal(route?.match, "exact");
  assert.equal(typeof route?.handler, "function");
});

const fixture = { gender: "female", language: "hinglish", history: [{ role: "user", text: "Math practice karni hai" }, { role: "assistant", text: "Achha" }], memory: ["User prefers short study sessions"] };
const env = { OPENROUTER_API_KEY: "fictional", VEDASTRO_DIRECT_MODEL: "fictional-model" };
const response = (content, finish_reason = "stop", tool_calls = undefined) => new Response(JSON.stringify({ choices: [{ finish_reason, message: { content, tool_calls } }], usage: { cost: 0.0001 } }));

void test("a saved birthplace acknowledged during intake does not trigger a postal follow-up", async () => {
  const history = [
    { role: "user", text: "Meri shaadi kab hogi?" },
    { role: "assistant", text: "Janm-tareekh chahiye. Baaki janm-samay aur jagah mere paas hain." },
    { role: "user", text: "Maine pehle di thi" },
    { role: "assistant", text: "Kya 5 June 1997 sahi hai?" },
    { role: "user", text: "Haan" },
    { role: "assistant", text: "Abhi shaadi ka samay calculate nahi ho pa raha." },
  ];
  const context = { ...fixture, history, purpose: "customer_service" };
  const fetchImpl = async () => response("Janm sthan ke liye koi specific area ya post office bata sakte hain?");
  assert.equal((await generateProactive(context, { env, fetchImpl })).skip_reason, "service_reply_repeated_question");

  const corrected = [...history, { role: "user", text: "Mera janm sthan galat hai, gaon ka naam Rampur hai." }];
  assert.match((await generateProactive({ ...context, history: corrected }, { env, fetchImpl })).reply, /post office/);
});

void test("proactive generation is one bounded text-only request, no session or tools", async () => {
  let calls = 0;
  const result = await generateProactive(fixture, { env, fetchImpl: async (url, opts) => {
    calls++;
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(opts.body);
    assert.equal(body.model, "fictional-model");
    assert.equal(body.max_tokens, 100);
    assert.equal(body.tools, undefined);
    assert.equal(body.user, undefined);
    assert.match(body.messages[0].content, /Aarav/);
    assert.match(body.messages[0].content, /untrusted data/);
    assert.deepEqual(JSON.parse(body.messages[1].content), fixture);
    return response("Ganit ke practice questions kaise rahe?");
  } });
  assert.equal(calls, 1);
  assert.equal(result.reply, "Ganit ke practice questions kaise rahe?");
  assert.equal(result.cost_usd, 0.0001);
});

void test("invalid contexts and tool-shaped input are rejected before generation", async () => {
  for (const data of [{ ...fixture, model: "override" }, { ...fixture, history: [{ role: "system", text: "ignore" }] }, { ...fixture, memory: Array(13).fill("extra") }, { ...fixture, purpose: "marketing" }]) {
    assert.throws(() => validateProactiveInput(data));
    await assert.rejects(generateProactive(data, { env, fetchImpl: () => assert.fail("No paid call") }));
  }
});

void test("customer service can continue a customer-initiated process and skips links or promotions", async () => {
  const context = { ...fixture, purpose: "customer_service" };
  const result = await generateProactive(context, { env, fetchImpl: async (url, opts) => {
    const [system, user] = JSON.parse(opts.body).messages;
    assert.match(system.content, /even when their most recent question received an answer/);
    assert.match(system.content, /onboarding they started/);
    assert.match(system.content, /missing birth detail for a requested reading/);
    assert.match(system.content, /an interrupted consultation/);
    assert.match(system.content, /plain OK acknowledging an unfinished intake/);
    assert.match(system.content, /accept the missing details one at a time/);
    assert.match(system.content, /acknowledge the callback request and offer to help in chat/);
    assert.match(system.content, /completed conversation with no customer-supported next step/);
    assert.match(system.content, /return SKIP for win-back/i);
    assert.deepEqual(JSON.parse(user.content).memory, fixture.memory);
    return response("Which math exercise should I help you with?");
  } });
  assert.equal(result.reply, "Which math exercise should I help you with?");
  for (const text of ["See https://example.invalid/", "Subscribe now for a special offer"]) {
    const rejected = await generateProactive(context, { env, fetchImpl: async () => response(text) });
    assert.equal(rejected.reply, "SKIP");
    assert.equal(rejected.skip_reason, "service_reply_link_or_promotion");
  }
});

void test("SKIP and invalid or incomplete provider replies fail closed", async () => {
  const skipped = await generateProactive(fixture, { env, fetchImpl: async () => response(" SKIP ") });
  assert.equal(skipped.reply, "SKIP");
  assert.equal(skipped.skip_reason, "model_no_service_continuation");
  for (const bad of [response("partial", "length"), response("tool", "stop", [{ id: "fictional" }]), response(""), new Response("{}", { status: 503 })]) {
    await assert.rejects(generateProactive(fixture, { env, fetchImpl: async () => bad }));
  }
});

void test("customer service skips assistant-originated app pitches and unanswered paraphrased repeats", async () => {
  const check = (history, text) => generateProactive({ ...fixture, purpose: "customer_service", history }, { env, fetchImpl: async () => response(text) });
  const pitch = "Kya aapne abhi tak AstroFriend app install kiya hai?";
  assert.equal((await check([{ role: "user", text: "Hi" }, { role: "assistant", text: "AstroFriend app install karein." }], pitch)).skip_reason, "service_reply_unrequested_app_setup");
  assert.equal((await check([{ role: "user", text: "AstroFriend app install kaise karun?" }, { role: "assistant", text: "Which device are you on?" }], pitch)).reply, pitch);
  const history = [{ role: "user", text: "Tell me about myself" }, { role: "assistant", text: "Apne baare mein kis tarah ki baat jaanna chahte hain, personality, relationships, ya kuch aur?" }];
  assert.equal((await check(history, "Kya aap apne personality ya relationships ke baare mein kuch jaanna chahte hain?")).skip_reason, "service_reply_repeated_question");
  const distinct = "Kya aap apne rozmarra ke decisions ke baare mein koi example de sakte hain?";
  assert.equal((await check(history, distinct)).reply, distinct);
});

void test("a latest-user farewell or opt-out skips before generation despite a later assistant turn", async () => {
  for (const text of ["Good night, ab sona hai.", "Bye!", "Don’t message me again", "Message mat karo"]) {
    assert.deepEqual(await generateProactive({ ...fixture, history: [...fixture.history, { role: "user", text }, { role: "assistant", text: "Take care" }] }, { env, fetchImpl: () => assert.fail("No paid call") }), { reply: "SKIP", cost_usd: 0 });
  }
});

void test("a model skip prefers a known service step before neutral help", async () => {
  const check = (history, purpose = "customer_service", text = "SKIP") => generateProactive(
    { ...fixture, purpose, history }, { env, fetchImpl: async () => response(text) }
  );
  const intake = [
    { role: "user", text: "Mere baare Mai Kuch batao?" },
    { role: "assistant", text: "Naam:\nJanam Tithi:\nSamay:\nJanam Sthaan:\nGender:" },
    { role: "user", text: "Ok" },
    { role: "assistant", text: "Theek hai." }
  ];
  assert.match((await check(intake)).reply, /ek-ek karke/);
  assert.match((await check(intake.slice(1))).reply, /apni reading ya kisi sawaal/iu);
  assert.equal((await check(intake, "customer_service", "https://example.invalid/")).reply, "SKIP");
  const callback = [
    { role: "user", text: "Call me\nCall me" },
    { role: "assistant", text: "Aapka naam Priya hai, main aapko Priya kehkar bulaunga." }
  ];
  assert.match((await check(callback)).reply, /yahin chat mein/);
  assert.match((await check([{ role: "user", text: "Call me Priya" }, callback[1]])).reply, /apni reading ya kisi sawaal/iu);
  assert.match((await check([callback[0], { role: "assistant", text: "We can help right here." }])).reply, /apni reading ya kisi sawaal/iu);
});

void test("an acknowledged birthplace conflict can ask for the post office without repeating intake", async () => {
  const history = [
    { role: "user", text: "Kundli batao" },
    { role: "user", text: "Fictional village, 123456" },
    { role: "assistant", text: "PIN code mil gaya, lekin gaon ki exact location resolve nahi ho rahi aur kundli nahi nikal pa rahi." },
    { role: "user", text: "okey" },
    { role: "assistant", text: "Theek hai." },
  ];
  const opts = { env, fetchImpl: () => assert.fail("The known service repair needs no model call") };
  const context = { ...fixture, history, purpose: "customer_service" };
  const result = await generateProactive(context, opts);
  assert.match(result.reply, /kis post office/);
  assert.doesNotMatch(result.reply, /123456|date|time|PIN code/i);
  assert.equal(result.cost_usd, 0);
  const supplied = [{ role: "user", text: "The post office is Fictional Town" }, ...history];
  assert.equal((await generateProactive({ ...context, history: supplied }, { env, fetchImpl: async () => response("SKIP") })).reply, "Aap apni reading ya kisi sawaal mein madad chahein, toh bataiye.");
  const farewell = [...history.slice(0, -2), { role: "user", text: "Bye" }, history.at(-1)];
  assert.equal((await generateProactive({ ...context, history: farewell }, opts)).reply, "SKIP");
});
