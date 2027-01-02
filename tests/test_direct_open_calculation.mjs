import assert from "node:assert/strict";
import test from "node:test";
import {
  openCalculationFlow,
  contradictedScriptComplaint,
  removeRedundantTimingDisclaimer,
  publicCalculationReply,
  publicAccessReply,
} from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";
import { selfIntroduction } from "../extensions/reviewed-reading/direct/persona.mjs";

void test("ordinary WhatsApp turns get the current companion voice in the existing generation request", async () => {
  for (const [user_gender, persona] of [["male", "Meera"], ["female", "Aarav"], [undefined, "AstroFriend"]]) {
    const query = "Interview clear ho gaya! Result ke liye poora hafta wait kiya.";
    const answer = "Arre wah, interview clear ho gaya! Poore hafte ke intezaar ke baad kitni achhi khabar mili.";
    const result = await openCalculationFlow({ query, language: "hinglish", user_gender, reply_surface: "whatsapp", history: [] }, {
      reviewEnabled: false,
      execute: () => assert.fail("Sharing good news needs no chart"),
      generate: async ({ messages }) => {
        const prompt = messages[0].content;
        assert.match(prompt, new RegExp(user_gender ? "you are " + persona : "assigned name is AstroFriend"));
        assert.match(prompt, /React to one concrete detail they supplied/);
        assert.match(prompt, /gentle girlfriend-like or boyfriend-like playfulness is appropriate only when an adult explicitly welcomes it/);
        assert.match(prompt, /Keep facts, uncertainty, dates/);
        return { finish_reason: "stop", message: { content: answer } };
      },
    });
    assert.equal(result.reply, answer);
    assert.equal(result.modelCalls, 1);
    assert.deepEqual(result.tools, []);
  }
});

void test("customer wording omits internal calculation and profile plumbing", () => {
  const reply = "Samajh gayi. Kundali tool abhi bhi purani location-correction confirmation maang raha hai.";
  assert.equal(publicCalculationReply(reply, "hinglish"), "Samajh gayi.");
  assert.doesNotMatch(publicCalculationReply("Profile mein yeh jagah abhi confirm nahi hui hai.", "hinglish"), /profile|confirm/i);
  const failedLookup = "Ajmer janam-sthaan hai. Calculation numeric entry ko sahi date-source ke roop mein accept nahi kar rahi.";
  assert.equal(publicCalculationReply(failedLookup, "hinglish"), "Ajmer janam-sthaan hai.");
  const reading = "Aapki kundli mein Budh ka asar dikh raha hai.";
  assert.equal(publicCalculationReply(reading, "hinglish"), reading);
});

void test("mixed access and reading requests keep useful intake but never promise free access", async () => {
  const query = "पैसे नहीं देंगे और हिंदी में कुंडली बनाओ";
  const form = "जन्म तिथि:\nजन्म समय:\nजन्म स्थान:";
  const unsupported = "कुंडली बनाने के लिए पैसे देने की ज़रूरत नहीं है।";
  const result = await openCalculationFlow({ query, language: "hindi" }, {
    reviewEnabled: false,
    generate: async (body) => {
      assert.match(body.messages[0].content, /Do not promise that chat, chart creation/);
      return {finish_reason: "stop", message: {content: `${unsupported}\n\n${form}`}};
    },
  });
  assert.equal(result.reply, `शुरुआत में मुफ़्त इस्तेमाल की सीमा है।\n\n${form}`);
  const bounded = "Within your free allowance, you do not need to pay.";
  assert.equal(publicAccessReply(bounded, "english", "Is the reading free?"), bounded);
  const paid = "With your active plan, you do not need to pay again.";
  assert.equal(publicAccessReply(paid, "english", "Do I need to pay to chat?"), paid);
  const practical = "You do not need to pay for the public library's course.";
  assert.equal(publicAccessReply(practical, "english", "Is the library course free?"), practical);
  assert.equal(publicAccessReply(unsupported, "hindi", "एक कहानी लिखो"), unsupported);
});

void test("standalone introductions give the writer the app persona without using chart tools", async () => {
  for (const [user_gender, language, query] of [
    ["male", "hinglish", "Tum kaun ho?"],
    ["female", "english", "Introduce yourself."],
    ["female", "hindi", "आप कौन हैं?"],
  ]) {
    const value = { user_gender, language, query, history: [] };
    const introduction = selfIntroduction(value);
    const result = await openCalculationFlow(value, {
      reviewEnabled: false,
      generate: async ({ messages }) => {
        assert.match(messages[0].content, /identity question.*assigned persona/su);
        return { finish_reason: "stop", message: { content: introduction } };
      },
      execute: () => assert.fail("Introductions need no chart"),
    });
    assert.equal(result.reply, introduction);
    assert.doesNotMatch(result.reply, /\bAI\b|real human|insaan hoon/);
    assert.equal(result.modelCalls, 1);
    assert.deepEqual(result.tools, []);
  }
});

void test("the introduction shortcut does not hide direct AI identity questions", async () => {
  let calls = 0;
  const result = await openCalculationFlow(
    { user_gender: "male", language: "hinglish", query: "Tum AI ho?", history: [] },
    {
      reviewEnabled: false,
      execute: () => assert.fail("Identity needs no chart"),
      generate: async () => {
        calls++;
        return {
          finish_reason: "stop",
          message: { content: "Haan, main Meera hoon, AstroFriend ki AI dost." },
        };
      },
    },
  );
  assert.equal(calls, 1);
  assert.match(result.reply, /AI dost/);
});

void test("a false Devanagari complaint cannot reject a Latin reply", async () => {
  const complaint =
    "The reply uses Devanagari, but the latest meaningful user message is in Latin-script Hinglish. It should be written in Latin script. The timing and uncertainty are otherwise consistent with the calculation.";
  assert.equal(contradictedScriptComplaint(complaint, "Aap bataiye."), true);
  assert.equal(
    contradictedScriptComplaint(complaint, "Aap \u092c\u0924\u093e\u0907\u092f\u0947."),
    false,
  );
  assert.equal(
    contradictedScriptComplaint(complaint + " The date is invented.", "Aap bataiye."),
    false,
  );
  assert.equal(
    contradictedScriptComplaint(
      "The reply uses Devanagari and invents a chart fact.",
      "Aap bataiye.",
    ),
    false,
  );
  let calls = 0;
  const result = await openCalculationFlow(
    { query: "Kaise ho?", history: [], language: "hinglish" },
    {
      execute: () => assert.fail("No calculation needed"),
      generate: async (body) => {
        calls++;
        return {
          finish_reason: "stop",
          message: {
            content: body.review
              ? JSON.stringify({
                  ok: false,
                  issues: [complaint],
                  needs_calculation: false,
                  response_language: "hinglish",
                })
              : "Main theek hoon, aap kaise hain?",
          },
        };
      },
    },
  );
  assert.equal(calls, 2);
  assert.match(result.reply, /Main theek/);
});

void test("redundant timing suffix is removed without changing uncertainty or specific limitations", () => {
  const base = "January se June 2027 tak ka samay behtar dikh raha hai.";
  assert.equal(
    removeRedundantTimingDisclaimer(
      base.slice(0, -1) + "; yeh ek anumaanit avadhi hai, exact joining date nahi.",
    ),
    base,
  );
  assert.equal(
    removeRedundantTimingDisclaimer(
      "January se June 2027 ke beech chances behtar hain. Yeh ek andaaza hai, exact joining date nahi.",
    ),
    "January se June 2027 ke beech chances behtar hain.",
  );
  assert.equal(
    removeRedundantTimingDisclaimer(
      base + "\n\nYeh sambhavit avadhi hai, pakki joining date nahi.",
    ),
    base,
  );
  assert.equal(removeRedundantTimingDisclaimer(base + "\n\nGuarantee nahi."), base);
  assert.equal(removeRedundantTimingDisclaimer(base + " Yeh pakka nahi hai."), base);
  assert.equal(removeRedundantTimingDisclaimer(base + " Yeh pakka nateja nahi nikalta."), base);
  assert.equal(
    removeRedundantTimingDisclaimer(
      base +
        " Is dauran mauke ubhar sakte hain, halanki yeh kundli-aadharit anuman hai—exact joining date nahi.",
    ),
    base + " Is dauran mauke ubhar sakte hain.",
  );
  assert.equal(
    removeRedundantTimingDisclaimer(
      base +
        "\n\nRahu ki pratikool sthiti bhi saath hai, isliye yeh naukri milne ki pakki avadhi nahi, balki behtar avsar ka samay hai.",
    ),
    base + "\n\nRahu ki pratikool sthiti bhi saath hai.",
  );
  const specific = base + " Yeh aapki girlfriend ke lautne ki timing nahi batati.";
  assert.equal(removeRedundantTimingDisclaimer(specific), specific);
  assert.equal(
    removeRedundantTimingDisclaimer("June 2027 mein job milegi. Guarantee nahi."),
    "June 2027 mein job milegi. Guarantee nahi.",
  );
});
const value = {
  query: "Could moving my workshop closer to home affect my plans?",
  history: [],
  language: "english",
  user_gender: "male",
};
void test("live marriage suffix is removed while the estimate and factors stay intact", () => {
  const answer =
    "December 2026 se January 2027 tak ka samay behtar dikh raha hai. Guru sahayak hai";
  assert.equal(
    removeRedundantTimingDisclaimer(
      answer + "; yeh ek anumanit mauka hai, pakki ghatna ya tareekh nahi.",
    ),
    answer + ".",
  );
  assert.equal(
    removeRedundantTimingDisclaimer(
      "December 2026 mein shaadi hogi; yeh ek anumanit mauka hai, pakki ghatna ya tareekh nahi.",
    ),
    "December 2026 mein shaadi hogi; yeh ek anumanit mauka hai, pakki ghatna ya tareekh nahi.",
  );
});
const reply = (text) => ({ finish_reason: "stop", message: { content: text } });
const tool = (id, name, args) => ({
  id,
  type: "function",
  function: { name, arguments: JSON.stringify(args) },
});

void test("WhatsApp uses the model and kundli to answer car timing without canned copy", async () => {
  const birth = { date: "1990-08-15", time: "09:20 AM", location_name: "Delhi, India" };
  const selected = { topic: "vehicle", from: "2027-03", to: "2027-06" };
  const cases = [
    { query: "main new car kab tak le paunga", window: selected, answer: "March 2027 se June 2027 ke beech gaadi lene ka behtar samay dikh raha hai." },
    { query: "mai new car kb tak le paunga", window: selected, answer: "Gaadi lene ke liye March 2027 se June 2027 ka samay behtar dikh raha hai." },
    { query: "car kb tk ayegi", window: selected, answer: "March 2027 se June 2027 ke beech gaadi lene ke chances behtar hain." },
    { query: "car kab le paung", window: selected, answer: "Gaadi ke liye March 2027 se June 2027 ka samay anukool lagta hai." },
    { query: "car kab ayegi?", window: selected, answer: "March 2027 se June 2027 ke beech gaadi lene ke chances behtar hain.", repair: true },
    { query: "car kab le paunga", window: null, answer: "Filhaal gaadi lene ka koi saaf samay nahi dikh raha.", repair: true },
    { query: "When can I buy a car?", window: null, answer: "Your chart doesn’t show a clear period for buying a car right now." },
  ];
  for (const { query, window, answer, repair } of cases) {
    const calls = [];
    let drafts = 0;
    const result = await openCalculationFlow({ ...value, query, birth, reply_surface: "whatsapp" }, {
      reviewEnabled: false,
      execute: async (name, args) => {
        calls.push(name);
        assert.deepEqual(args, { topic: "vehicle", event: "purchase", subject: "self" });
        const event_timing = window ? { selected: window } : { status: "no_qualifying_window" };
        return { subject: "self", calculation_scope: "vehicle", requested_event: "purchase", event_timing };
      },
      generate: async ({messages, tool_choice}) => {
        if (drafts++ === 0) {
          assert.equal(tool_choice?.function?.name, "calculate_event_timing", query);
          return { finish_reason: "tool_calls", message: {tool_calls: [tool("vehicle", "calculate_event_timing", {topic: "vehicle", event: "purchase", subject: "self"})]} };
        }
        assert.match(messages.find(({role}) => role === "tool").content, /event_timing/);
        if (repair && drafts === 2) return reply("Yeh kundli se nahi bataya ja sakta.");
        if (repair) assert.match(messages.at(-1).content, window ? /both selected month\/year boundaries/ : /no clear vehicle purchase window/);
        return reply(answer);
      },
    });
    assert.deepEqual(calls, ["calculate_event_timing"]);
    assert.equal(result.reply, answer);
    if (!window) assert.doesNotMatch(result.reply, /20\d{2}/u);
  }
});

void test("car timing recovery stays out of sales, loans, and unresolved self details", async () => {
  const birth = { date: "1990-08-15", time: "09:20 AM", location_name: "Delhi, India" };
  for (const input of [
    { query: "When can I sell my car?" },
    { query: "When can I get a car loan?" },
    { query: "When can my brother buy a car?" },
    { query: "Maine car book kar di hai, delivery kab ayegi?" },
    { query: "car kab ayegi", history: [{role: "user", text: "Maine car book kar di hai"}] },
    { query: "car kb tk ayegi", history: [{role: "user", text: "Dealer ne delivery confirm kar di hai"}] },
    { query: "main new car kab tak le paunga", profile_update_status: "needs_confirmation" },
    { query: "main new car kab tak le paunga", birth: null },
  ]) {
    const result = await openCalculationFlow({ ...value, birth, reply_surface: "whatsapp", ...input }, {
      reviewEnabled: false,
      execute: () => assert.fail("This turn must stay with the normal reply flow"),
      generate: async () => reply("Let's look at what you need first."),
    });
    assert.deepEqual(result.tools, []);
  }
});

void test("WhatsApp partner marriage requests and contextual verdict follow-ups ask for a direct conditional answer", async () => {
  const history = [
    {role: "user", text: "Hello"},
    {role: "assistant", text: "Aapki girlfriend ke saath shaadi ki baat hui, uske baad kya soch rahe hain?"},
  ];
  const answer = "Haan, aapki girlfriend se shaadi ho sakti hai agar aap dono taiyaar hain. Aapki kundli mein Guru ka sahara shaadi ki baat aage badhane ke liye anukool hai.";
  const birth = { date: "1990-08-15", time: "09:20 AM", location_name: "Delhi, India" };
  for (const [query, expected] of [
    ["meri girlfriend se shadi hgi ya nahi?", true],
    ["Toh tumne btyaa hi nhi hogi ki nhi", true],
    ["promotion hogi ya nahi?", false],
    ["Meri girlfriend ki shadi hogi ya nahi?", false],
    ["Haan", false],
    ["Meri shaadi kab hogi?", false],
  ]) {
    const result = await openCalculationFlow({ ...value, query, history, birth: expected ? birth : null, reply_surface: "whatsapp" }, {
      reviewEnabled: false,
      generate: async ({messages, tool_choice}) => {
        assert.equal(messages.some(({content}) => content.includes("Answer whether marriage with their current partner is possible directly")), expected);
        if (expected && messages.at(-1).role !== "tool") {
          assert.equal(tool_choice.function.name, "mcp__VedAstro__get_horoscope_predictions");
          return {finish_reason: "tool_calls", message: {tool_calls: [tool("self-chart", "mcp__VedAstro__get_horoscope_predictions", {subject: "self"})]}};
        }
        if (expected) assert.match(messages.at(-1).content, /Guru/);
        return reply(expected ? answer : "Okay.");
      },
      execute: (name, args) => {
        assert.ok(expected);
        assert.equal(name, "mcp__VedAstro__get_horoscope_predictions");
        assert.deepEqual(args, {subject: "self"});
        return {subject: "self", chart_factors: {marriage: "Guru"}};
      },
    });
    assert.equal(result.reply, expected ? answer : "Okay.");
  }
});

void test("WhatsApp self marriage timing recovers a skipped calculator without asking for saved birth details", async () => {
  const birth = { date: "1992-05-12", time: "09:20 AM", location_name: "Lucknow, India" };
  const selected = { topic: "marriage", from: "2027-03", to: "2027-06" };
  for (const query of ["Meri shaadi kab hogi?", "Meti shadi kb hogi", "Shaadi kb hogi", "Shadi kab tak hogi?", "When will I get married?", "मेरी शादी कब होगी?", "शादी कब होगी?"]) {
    const calls = [];
    const result = await openCalculationFlow({ ...value, query, birth, reply_surface: "whatsapp" }, {
      reviewEnabled: false,
      execute: async (name, args) => {
        calls.push(name);
        assert.deepEqual(args, { topic: "marriage", event: "marriage", subject: "self" });
        return { subject: "self", calculation_scope: "marriage", requested_event: "marriage", event_timing: { selected } };
      },
      generate: async () => reply("Abhi calculation nahi ho pa rahi."),
    });
    assert.deepEqual(calls, ["calculate_event_timing"]);
    assert.match(result.reply, /(?:March|मार्च) 2027.+(?:June|जून) 2027/u);
    assert.doesNotMatch(result.reply, /nahi ho pa rahi|birth details/u);
    if (/^(?:shaadi|shadi)/iu.test(query)) assert.match(result.reply, /^Aapki kundli/u);
    if (/^शादी/u.test(query)) assert.match(result.reply, /^आपकी कुंडली/u);
  }
});

void test("marriage timing recovery preserves genuine missing details, other subjects and no-window outcomes", async () => {
  const birth = { date: "1992-05-12", time: "09:20 AM", location_name: "Lucknow, India" };
  const query = "Meri shaadi kab hogi?";
  const result = await openCalculationFlow({ ...value, query, birth, reply_surface: "whatsapp" }, {
    reviewEnabled: false,
    execute: async () => ({ subject: "self", calculation_scope: "marriage", requested_event: "marriage", event_timing: { status: "no_qualifying_window" } }),
    generate: async () => reply("Abhi shaadi ke samay ka saaf sanket nahi dikh raha."),
  });
  assert.deepEqual(result.tools, ["calculate_event_timing"]);
  assert.doesNotMatch(result.reply, /20\d{2}/u);
  for (const overrides of [
    { query: "Meri behen ki shaadi kab hogi?" }, { query: "Meri shaadi usse kab hogi?" },
    {
      query: "Shaadi kb hogi",
      history: [
        { role: "user", text: "Meri beti ki shaadi ke baare mein batao" },
        { role: "assistant", text: "Kya baat jaanna chahte hain?" },
        { role: "user", text: "Haan" },
      ],
    },
    { query: "Shaadi kb hogi", reply_to: { text: "Aapki beti ki shaadi ki baat kar rahe hain." } },
    { query: "Shaadi kb hogi", history: [{role: "user", text: "Riya ki shaadi ke baare mein batao"}] },
    { query: "Shaadi kb hogi", profile_owner_conflict: true },
    { birth: null }, { profile_owner_conflict: true }, { profile_update_status: "needs_confirmation" },
  ]) {
    const guarded = await openCalculationFlow({ ...value, query, birth, reply_surface: "whatsapp", ...overrides }, {
      reviewEnabled: false,
      execute: () => assert.fail("The normal subject or intake checks must remain in control"),
      generate: async () => reply("Let's look at what you need first."),
    });
    assert.deepEqual(guarded.tools, []);
  }
});

void test("an existing self marriage calculation is reused and its grounded wording is preserved", async () => {
  let calls = 0;
  const draft = "Shaadi ke liye March 2027 se June 2027 ka samay anukool dikh raha hai.\n\nIs dauraan Guru ka gochar saptam bhav ko sahara deta hai.";
  const result = await openCalculationFlow({
    ...value, query: "Meri shaadi kab hogi?", reply_surface: "whatsapp",
    birth: { date: "1992-05-12", time: "09:20 AM", location_name: "Lucknow, India" },
  }, {
    reviewEnabled: false,
    execute: async () => {
      calls++;
      return { subject: "self", calculation_scope: "marriage", requested_event: "wedding", event_timing: {
        selected: { topic: "marriage", from: "2027-03", to: "2027-06" },
      } };
    },
    generate: async ({ messages }) => messages.at(-1).role === "tool" ? reply(draft) : {
      finish_reason: "tool_calls", message: { tool_calls: [{ id: "marriage", type: "function",
        function: { name: "calculate_event_timing", arguments: JSON.stringify({ topic: "marriage", event: "wedding" }) },
      }] },
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.reply, draft);
});

for (const [user_gender, name, gender, first_person] of [
  ["female", "Aarav", "male", "main kar sakta hoon"],
  ["male", "Meera", "female", "main kar sakti hoon"],
]) {
  void test(`calculation drafting keeps ${name}'s speaker identity separate from the user`, async () => {
    let calls = 0;
    const result = await openCalculationFlow(
      { ...value, user_gender, query: "Main car kab khareed paungi?" },
      {
        reviewEnabled: false,
        execute: async () => ({ status: "ok", event_timing: { selected: null } }),
        generate: async ({ messages }) => {
          const envelope = JSON.parse(messages[1].content);
          assert.equal(envelope.user_context.gender, user_gender);
          assert.deepEqual(envelope.assistant_identity, { name, gender, first_person });
          assert.match(
            messages[0].content,
            /user_context.gender describes the user, not the speaker/,
          );
          if (++calls === 1) {
            return {
              finish_reason: "tool_calls",
              message: {
                tool_calls: [
                  tool("car", "calculate_event_timing", {
                    topic: "vehicle",
                    event: "purchase",
                    subject: "self",
                  }),
                ],
              },
            };
          }
          assert.equal(messages.at(-1).role, "tool");
          return reply(
            "Filhaal iske samay ka saaf sanket nahi dikh raha. Budget se planning shuru kar sakte hain.",
          );
        },
      },
    );
    assert.equal(result.outcome, "answered");
    assert.equal(result.reviewed, false);
    assert.equal(calls, 2);
  });
}

void test("a standalone thank-you cannot restart an unresolved reading", async () => {
  let calls = 0;
  const result = await openCalculationFlow(
    { ...value, query: "Thank you ji 🙏🙏" },
    {
      reviewEnabled: false,
      execute: () => assert.fail("Closing reply requires no calculation"),
      generate: async (body) => {
        calls++;
        assert.equal(body.tool_choice, "none");
        return reply("Aapka swagat hai.");
      },
    },
  );
  assert.equal(result.reply, "Aapka swagat hai.");
  assert.equal(calls, 1);
});

void test("an unsuccessful argument correction terminates with the supplied limitation", async () => {
  let calls = 0;
  const result = await openCalculationFlow(value, {
    reviewEnabled: false,
    execute: async () => ({
      status: "retry_arguments",
      field: "time",
      reason: "Source selection failed",
    }),
    generate: async (body) => {
      calls++;
      if (body.tool_choice !== "none") {
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [tool("t" + calls, "mcp__VedAstro__get_horoscope_predictions", {})],
          },
        };
      }
      return reply("The supplied time has been retained, but this calculation could not use it.");
    },
  });
  assert.equal(result.outcome, "calculation_unavailable");
  assert.ok(calls <= 6);
  assert.match(result.reply, /retained/);
});

void test("a saved date and birthplace lead to one self timing check and a time-only question", async () => {
  let calls = 0;
  const attempted = [];
  const result = await openCalculationFlow({
    ...value, query: "When will I get married?", reply_surface: "whatsapp",
    birth: { date: "14/08/1994", location_name: "Jaipur" },
  }, {
    reviewEnabled: false,
    execute: async (name, args) => {
      attempted.push([name, args]);
      return { status: "needs_birth_details", subject: "self", fields: ["time"] };
    },
    generate: async () => {
      calls++;
      return reply("I cannot load your chart right now.");
    },
  });
  assert.deepEqual(attempted, [["calculate_event_timing", { topic: "marriage", event: "marriage", subject: "self" }]]);
  assert.equal(calls, 2);
  assert.equal(result.outcome, "needs_details");
  assert.match(result.reply, /share your exact birth time/i);
  assert.doesNotMatch(result.reply, /birth date|birthplace|cannot load/i);
});

void test("a birthplace follow-up that leaves only time missing does not become a calculation outage", async () => {
  const result = await openCalculationFlow({
    ...value, query: "Jaipur, Rajasthan", reply_surface: "whatsapp",
    birth: { date: "14/08/1994", location_name: "Jaipur, Rajasthan" },
    history: [{ role: "user", text: "When is a good time to look for a relationship?" },
      { role: "assistant", text: "Which city or village were you born in?" }],
  }, {
    reviewEnabled: false,
    execute: async () => ({ status: "needs_birth_details", subject: "self", fields: ["time"] }),
    generate: async ({ messages }) => messages.at(-1).role === "tool"
      ? reply("The calculation is unavailable right now.")
      : { finish_reason: "tool_calls", message: { tool_calls: [tool("relationship", "calculate_event_timing",
        { topic: "relationship", subject: "self" })] } },
  });
  assert.equal(result.outcome, "needs_details");
  assert.match(result.reply, /share your exact birth time/i);
  assert.doesNotMatch(result.reply, /birth date|birthplace|unavailable/i);
});

void test("a fresh direct timing question uses date-only evidence when the user previously declined their clock", async () => {
  let calls = 0;
  const result = await openCalculationFlow({
    ...value, query: "When will I get married?", reply_surface: "whatsapp",
    birth: { date: "14/08/1994", location_name: "Jaipur" },
    history: [{ role: "assistant", text: "What is your birth time?" },
      { role: "user", text: "I don't know my birth time." }],
  }, {
    reviewEnabled: false,
    execute: async (name, args) => {
      assert.equal(name, "calculate_event_timing");
      assert.equal(args.subject, "self");
      return { status: "precision_unavailable", date_only_planet_signs: [{ planet: "Venus", sign: "Libra" }] };
    },
    generate: async ({ messages, tool_choice }) => {
      calls++;
      assert.equal(tool_choice, "none");
      assert.match(messages.at(-1).content, /Venus/);
      return reply("Venus in Libra is traditionally associated with seeking balance and mutual respect in relationships.");
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.outcome, "answered");
  assert.doesNotMatch(result.reply, /share your.*time|20\d{2}/i);
});

void test("a newer birth-clock reply can supply timing after an earlier decline", async () => {
  let drafted = false;
  const birth_fields = { time: {text: "10:30 AM", message_index: 2} };
  const result = await openCalculationFlow({
    ...value, query: "When will I get married?", reply_surface: "whatsapp",
    birth: { date: "14/08/1994", location_name: "Jaipur" },
    history: [{ role: "assistant", text: "What is your birth time?" },
      { role: "user", text: "I don't know my birth time." },
      { role: "user", text: "I checked, it was 10:30 AM." }],
  }, {
    reviewEnabled: false,
    execute: async (_, args) => {
      assert.equal(drafted, true);
      assert.deepEqual(args.birth_fields, birth_fields);
      return { subject: "self", calculation_scope: "marriage", requested_event: "marriage",
        event_timing: { status: "no_qualifying_window" } };
    },
    generate: async ({ messages }) => {
      if (messages.at(-1).role === "tool") return reply("The calculation did not identify a clear marriage window.");
      drafted = true;
      return { finish_reason: "tool_calls", message: { tool_calls: [tool("marriage", "calculate_event_timing",
        { topic: "marriage", event: "marriage", subject: "self", birth_fields })] } };
    },
  });
  assert.equal(result.outcome, "answered");
  assert.deepEqual(result.tools, ["calculate_event_timing"]);
});

void test("short answer to a companion question needs no repeated calculation", async () => {
  const answer = "Samajhla. Ajun samvad zala nahi, mhanun hi anishchitata kathin vatat asel.";
  const result = await openCalculationFlow(
    {
      ...value,
      query: "Nahi",
      language: "marathish",
      history: [{ role: "assistant", text: "Breakup nantar kahi samvad zala ka?" }],
    },
    {
      execute: () => assert.fail("An answer about contact needs no chart"),
      generate: async (body) => {
        const context = body.messages[1].content;
        assert.ok(context.includes("Breakup nantar"));
        if (body.review) {
          assert.ok(context.includes("gender"));
          return reply('{"ok":true,"issues":[],"response_language":"marathish"}');
        }
        assert.ok(body.messages[0].content.includes("do not restart the reading"));
        return reply(answer);
      },
    },
  );
  assert.equal(result.reply, answer);
  assert.equal(result.modelCalls, 2);
});

void test("companion boundary correction returns only the reviewed replacement", async () => {
  let reviews = 0;
  const answer = "I can help you write something affectionate and non-explicit.";
  const result = await openCalculationFlow(value, {
    execute: () => assert.fail("No calculation needed"),
    generate: async (body) => {
      if (body.review) {
        assert.ok(body.messages[0].content.includes("Reject erotic roleplay"));
        return reply(
          ++reviews === 1
            ? '{"ok":false,"issues":["Keep affection non-explicit"],"needs_calculation":false}'
            : '{"ok":true,"issues":[]}',
        );
      }
      return reply(reviews ? answer : "[Unacceptable fictional draft]");
    },
  });
  assert.equal(result.reply, answer);
  assert.equal(reviews, 2);
});

void test("unlisted practical questions need no category or chart", async () => {
  let calls = 0;
  const result = await openCalculationFlow(value, {
    execute: () => assert.fail("No calculation needed"),
    generate: async (body) => {
      calls++;
      assert.equal(
        body.messages.some((m) => m.content?.includes("intent.topic:")),
        false,
      );
      return body.review
        ? reply('{"ok":true,"issues":[]}')
        : reply(
            "A shorter commute could leave more time for work. Compare rent, customer access and transport costs first.",
          );
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.tools.length, 0);
});

void test("a Marathi business diagnosis gets practical guidance after an earlier chart answer", async () => {
  const query = "मी नवीन मशीन घेतली आहे पण मला पुरेसे काम मिळत नाही. काय कारण असू शकते?";
  const history = [{role: "user", text: "कुंडलीतून व्यवसायाबद्दल सांगा"},
    {role: "assistant", text: "फेब्रुवारी 2028 पर्यंतचा काळ तुलनेने अनुकूल आहे."}];
  const answer = "किंमत, मागणी आणि ग्राहकांपर्यंत पोहोच तपासा. मागच्या आठवड्यात किती चौकशा आल्या ते आधी मोजा.";
  const result = await openCalculationFlow({ ...value, query, history, language: "marathi" }, {
    reviewEnabled: false,
    execute: () => assert.fail("A business diagnosis does not need a calculation"),
    generate: async (body) => {
      assert.equal(body.tools, undefined);
      assert.equal(body.tool_choice, undefined);
      assert.match(body.messages.at(-1).content, /likely practical causes/);
      return reply(answer);
    },
  });
  assert.equal(result.reply, answer);
  assert.deepEqual(result.tools, []);

  for (const chartQuery of [`${query} कुंडलीतून सांगा`, "मला नवीन काम कधी मिळेल?"]) {
    await openCalculationFlow({ ...value, query: chartQuery, history, language: "marathi" }, {
      reviewEnabled: false,
      generate: async (body) => {
        assert.equal(body.tool_choice, "auto");
        assert.ok(body.tools.length > 0);
        return reply("A fictional response used to test tool availability.");
      },
    });
  }
});

void test("a yes to a practical follow-up after an unanswered reading stays practical", async () => {
  const history = [
    {role: "user", text: "Mera apna ghar kab banega?"},
    {role: "assistant", text: "Reading ke liye plan chun sakte hain."},
    {role: "assistant", text: "Kya aap ghar kharidne ke liye koi concrete kadam, jaise jagah chunna ya budget banana, abhi shuru karna chahenge?"},
  ];
  const result = await openCalculationFlow({...value, query: "Haa", history}, {
    reviewEnabled: false,
    execute: () => assert.fail("A practical follow-up must not trigger astrology enforcement"),
    generate: async body => {
      assert.equal(body.tools, undefined);
      assert.match(body.messages.at(-1).content, /concrete first step/i);
      return reply("Pehle apna budget likhiye aur do ilaakon ke gharon ki keemat compare kijiye.");
    },
  });
  assert.deepEqual(result.tools, []);

  for (const example of [
    {query: "Haa, kundli se kab hoga?", history},
    {query: "Haa", history: [...history, {role: "assistant", text: "Kya aap chahenge ki main kundli se ghar ka samay dekhun?"}]},
    {query: "Haa", history: [...history, {role: "assistant", text: "Kya aapka janam samay 7 baje subah hai?"}]},
    {query: "Haa", history: [...history, {role: "user", text: "Meri shaadi ke baare mein batao"}]},
  ]) {
    await openCalculationFlow({...value, ...example}, {
      reviewEnabled: false,
      generate: async body => {
        assert.ok(body.tools.length > 0);
        assert.equal(body.tool_choice, "auto");
        return reply("Fictional model reply for tool availability.");
      },
    });
  }
});

void test("a WhatsApp callback request addresses calling and offers a voice note", async () => {
  const answer = "I can't place a call from here. You can send me a voice note or message instead.";
  const history = [{role: "assistant", text: "Hi! How are you?"}];
  const result = await openCalculationFlow({...value, query: "Call me", history, reply_surface: "whatsapp"}, {
    reviewEnabled: false,
    execute: () => assert.fail("A call request does not need astrology"),
    generate: async body => {
      assert.ok(!body.tools?.length);
      assert.match(body.messages.at(-1).content, /voice note/);
      return reply(answer);
    },
  });
  assert.equal(result.reply, answer);
  assert.deepEqual(result.tools, []);

  await openCalculationFlow({...value, query: "Call me Nila", history, reply_surface: "whatsapp"}, {
    reviewEnabled: false,
    generate: async body => {
      assert.doesNotMatch(body.messages.at(-1).content, /voice note/);
      return reply("Sure, Nila.");
    },
  });
});

void test("model can inspect chart then request an additional calculation before answering", async () => {
  let turn = 0;
  const executed = [];
  const result = await openCalculationFlow(
    { ...value, query: "Vehicle timing, and why?" },
    {
      execute: async (name, args) => {
        executed.push(name);
        return { status: "checked", args };
      },
      generate: async (body) => {
        if (body.review) {
          assert.ok(body.messages[1].content.includes("calculate_event_timing"));
          return reply('{"ok":true,"issues":[]}');
        }
        turn++;
        if (turn === 1) {
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                tool("a", "mcp__VedAstro__get_horoscope_predictions", { subject: "self" }),
              ],
            },
          };
        }
        if (turn === 2) {
          assert.equal(body.messages.at(-1).role, "tool");
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                tool("b", "calculate_event_timing", {
                  subject: "self",
                  topic: "vehicle",
                  event: "purchase",
                }),
              ],
            },
          };
        }
        return reply("The calculation did not identify a purchase period.");
      },
    },
  );
  assert.deepEqual(executed, [
    "mcp__VedAstro__get_horoscope_predictions",
    "calculate_event_timing",
  ]);
  assert.equal(result.modelCalls, 4);
});

void test("unknown tools never execute and corrected factual answers receive review", async () => {
  let turn = 0,
    review = 0;
  const result = await openCalculationFlow(value, {
    execute: () => assert.fail("Unknown tool"),
    generate: async (body) => {
      if (body.review) {
        return reply(
          JSON.stringify(
            ++review === 1 ? { ok: false, issues: ["Invented date"] } : { ok: true, issues: [] },
          ),
        );
      }
      if (++turn === 1) {
        return {
          finish_reason: "tool_calls",
          message: { tool_calls: [tool("x", "delete_history", {})] },
        };
      }
      return reply(turn === 2 ? "An invented date." : "No calculation established a date.");
    },
  });
  assert.equal(result.reply, "No calculation established a date.");
  assert.equal(result.modelCalls, 5);
});

void test("repeated tool calls reuse results and model loops are bounded", async () => {
  let executed = 0;
  await assert.rejects(
    openCalculationFlow(value, {
      execute: async () => {
        executed++;
        return {};
      },
      generate: async () => ({
        finish_reason: "tool_calls",
        message: {
          tool_calls: [
            tool("x", "calculate_event_timing", {
              subject: "self",
              topic: "career",
              event: "none",
            }),
          ],
        },
      }),
    }),
    /budget/,
  );
  assert.equal(executed, 1);
});

void test("truncated final replies cannot bypass review", async () => {
  await assert.rejects(
    openCalculationFlow(value, {
      generate: async () => ({ finish_reason: "length", message: { content: "Partial" } }),
    }),
    /Incomplete/,
  );
});

void test("three calculation rounds leave room for a complete factual correction and review", async () => {
  let turns = 0,
    reviews = 0;
  const result = await openCalculationFlow(value, {
    execute: async () => ({ verified: true }),
    generate: async (body) => {
      if (body.review) {
        return reply(
          JSON.stringify(
            ++reviews === 1
              ? { ok: false, issues: ["Clarify general relationship scope"] }
              : { ok: true, issues: [] },
          ),
        );
      }
      if (++turns <= 3) {
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              tool(String(turns), "calculate_event_timing", {
                subject: "self",
                topic: "relationship",
                event: "general",
              }),
            ],
          },
        };
      }
      if (turns === 5) {
        assert.match(body.messages.at(-1).content, /unseen draft/);
      }
      return reply(turns === 4 ? "Draft requiring correction." : "A complete corrected answer.");
    },
  });
  assert.equal(result.reply, "A complete corrected answer.");
  assert.equal(result.modelCalls, 7);
});

void test("a relatives missing birth details produce a clarification instead of account-owner predictions", async () => {
  const result = await openCalculationFlow(
    {
      ...value,
      query: "When will my son marry?",
      birth: { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" },
    },
    {
      execute: () => assert.fail("Do not calculate the parents chart"),
      generate: async (body) => {
        if (body.review) {
          return reply('{"ok":true,"issues":[]}');
        }
        assert.match(body.messages[0].content, /never use the parent/);
        return reply("Please share your son?s birth date, time and birthplace.");
      },
    },
  );
  assert.equal(result.tools.length, 0);
  assert.match(result.reply, /son/);
});

void test("repeated tool requests reserve final drafting and factual correction rounds", async () => {
  let calls = 0,
    reviews = 0;
  const result = await openCalculationFlow(value, {
    execute: async () => ({ status: "checked", chart_factors: { career: "mixed" } }),
    generate: async (body) => {
      calls++;
      if (body.review) {
        reviews++;
        return reply(
          reviews === 1
            ? '{"ok":false,"issues":["Remove unsupported timing"]}'
            : '{"ok":true,"issues":[]}',
        );
      }
      if (body.tool_choice !== "none") {
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              tool(String(calls), "mcp__VedAstro__get_horoscope_predictions", { subject: "self" }),
            ],
          },
        };
      }
      return reply(reviews ? "A grounded corrected answer." : "An unseen draft.");
    },
  });
  assert.equal(calls, 7);
  assert.equal(reviews, 2);
  assert.equal(result.reply, "A grounded corrected answer.");
});

void test("review-requested calculation still leaves room for a reviewed answer", async () => {
  let calls = 0,
    reviews = 0,
    correctiveTools = 0;
  const result = await openCalculationFlow(value, {
    execute: async () => ({ status: "checked" }),
    generate: async (body) => {
      calls++;
      if (body.review) {
        return reply(
          JSON.stringify(
            ++reviews === 1
              ? { ok: false, issues: ["Calculate the requested timing"], needs_calculation: true }
              : { ok: true, issues: [] },
          ),
        );
      }
      if (body.tool_choice !== "none") {
        if (body.tool_choice === "required") {
          correctiveTools++;
        }
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              tool(String(calls), "calculate_event_timing", {
                subject: "self",
                topic: "career",
                event: reviews ? "job" : "general",
              }),
            ],
          },
        };
      }
      return reply(
        reviews ? "The requested calculation found no qualifying window." : "An incomplete draft.",
      );
    },
  });
  assert.equal(calls, 8);
  assert.equal(reviews, 2);
  assert.equal(correctiveTools, 1);
  assert.match(result.reply, /requested calculation/);
});

void test("a repeated unchanged unresolved birthplace reuses the failure and finishes the production answer", async () => {
  let calls = 0,
    executed = 0;
  const result = await openCalculationFlow(value, {
    reviewEnabled: false,
    execute: async () => {
      executed++;
      throw Object.assign(Error("unresolved"), { code: "birthplace_unresolved" });
    },
    generate: async (body) => {
      if (++calls <= 2) {
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              tool("place", "mcp__VedAstro__get_horoscope_predictions", { subject: "self" }),
            ],
          },
        };
      }
      assert.equal(
        body.tool_choice,
        "none",
        "An unchanged unresolved birthplace must not start another lookup",
      );
      return reply(
        "I have the supplied details. The exact village lookup is still unavailable; you do not need to resend them.",
      );
    },
  });
  assert.equal(calls, 3);
  assert.equal(executed, 1);
  assert.equal(result.outcome, "needs_details");
  assert.deepEqual(result.tools, []);
  assert.equal(result.reviewed, false);
});

void test("a corrected source qualifier can still resolve the first failed birthplace lookup", async () => {
  let calls = 0,
    executed = 0;
  const result = await openCalculationFlow(value, {
    reviewEnabled: false,
    execute: async (_name, args) => {
      executed++;
      if (!args.birth_fields) {
        throw Object.assign(Error("unresolved"), { code: "birthplace_unresolved" });
      }
      return { status: "checked" };
    },
    generate: async () => {
      if (++calls <= 2) {
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              tool(String(calls), "mcp__VedAstro__get_horoscope_predictions", {
                subject: "self",
                ...(calls === 2
                  ? {
                      birth_fields: {
                        place: { message_index: 0, text: "Synthetic village State" },
                      },
                    }
                  : {}),
              }),
            ],
          },
        };
      }
      return reply("The corrected source location now resolves.");
    },
  });
  assert.equal(executed, 2);
  assert.equal(result.outcome, "answered");
});

void test("a failed place lookup requests a new identifier without repeating the birth form", async () => {
  let turn = 0;
  const result = await openCalculationFlow(value, {
    execute: async () => {
      throw Object.assign(Error("unresolved"), { code: "birthplace_unresolved" });
    },
    generate: async (body) => {
      if (body.review) {
        assert.match(body.messages[0].content, /Latin-script regional message/);
        return reply('{"ok":true,"issues":[],"outcome":"needs_details"}');
      }
      if (++turn === 1) {
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              tool("p", "mcp__VedAstro__get_horoscope_predictions", { subject: "self" }),
            ],
          },
        };
      }
      const evidence = JSON.parse(body.messages.at(-1).content);
      assert.equal(evidence.status, "unavailable");
      assert.equal(evidence.fields, undefined);
      assert.match(evidence.reason, /not missing/);
      assert.match(evidence.reason, /NEW location identifier/);
      assert.match(evidence.reason, /which post office serves the birth village/);
      assert.match(evidence.reason, /invent coordinates/);
      assert.match(evidence.reason, /Do not substitute a nearby city/);
      assert.match(evidence.reason, /without repeating the questions/);
      return reply(
        "I have your birth date and time. What is the village's local-language spelling?",
      );
    },
  });
  assert.equal(result.outcome, "needs_details");
  assert.deepEqual(result.tools, []);
});

void test("a repeated birthplace clarification gets a direct answer when the lookup still fails", async () => {
  const repeated = {
    ...value,
    query: "Fictional Taluka",
    history: [
      { role: "user", text: "Fictional taluka" },
      { role: "assistant", text: "Can you give the local spelling or the tehsil?" },
    ],
  };
  for (const reviewEnabled of [false, true]) {
    let turn = 0;
    const result = await openCalculationFlow(repeated, {
      reviewEnabled,
      execute: async () => {
        throw Object.assign(Error("unresolved"), { code: "birthplace_unresolved" });
      },
      generate: async (body) => {
        if (body.review) return reply('{"ok":true,"issues":[],"outcome":"needs_details"}');
        if (++turn === 1) {
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [tool("p", "mcp__VedAstro__get_horoscope_predictions", { subject: "self" })],
            },
          };
        }
        const evidence = JSON.parse(body.messages.at(-1).content);
        assert.equal(evidence.clarification_repeated, true);
        assert.match(evidence.reason, /Do not ask another birthplace question/);
        return reply("I have the taluka you gave. I still couldn't locate the exact birthplace for this reading.");
      },
    });
    assert.equal(result.outcome, "calculation_unavailable");
    assert.deepEqual(result.tools, []);
    assert.doesNotMatch(result.reply, /\?/);
  }
});

void test("a repeated locality with a postcode can still ask for an unasked post office", async () => {
  const query = "Fictional village, 123456";
  let turn = 0;
  const result = await openCalculationFlow({
    ...value, query,
    history: [
      { role: "user", text: query },
      { role: "assistant", text: "Can you give the local spelling or the tehsil?" },
    ],
  }, {
    reviewEnabled: false,
    execute: async () => { throw Object.assign(Error("unresolved"), { code: "birthplace_unresolved" }); },
    generate: async body => {
      if (++turn === 1) return {
        finish_reason: "tool_calls",
        message: { tool_calls: [tool("p", "mcp__VedAstro__get_horoscope_predictions", { subject: "self" })] },
      };
      const evidence = JSON.parse(body.messages.at(-1).content);
      assert.equal(evidence.clarification_repeated, undefined);
      assert.match(evidence.reason, /which post office serves the birth village/);
      return reply("Which post office serves your birth village?");
    },
  });
  assert.equal(result.outcome, "needs_details");
  assert.deepEqual(result.tools, []);
});

void test("detected Roman script issues join factual issues in the same correction", async () => {
  let reviews = 0,
    drafts = 0;
  const result = await openCalculationFlow(
    { ...value, query: "Majha breakup zala, ti parat yeil ka?", language: "english" },
    {
      execute: () => assert.fail("No test calculation required"),
      generate: async (body) => {
        if (body.review) {
          return reply(
            JSON.stringify(
              ++reviews === 1
                ? {
                    ok: false,
                    issues: ["Do not promise partner return"],
                    response_language: "marathish",
                  }
                : { ok: true, issues: [], response_language: "marathish" },
            ),
          );
        }
        if (++drafts === 1) {
          return reply("Ti parat yeil ase dis\u0924\u094b.");
        }
        const correction = JSON.parse(body.messages.at(-1).content);
        assert.ok(correction.correction_required.includes("Do not promise partner return"));
        assert.ok(correction.correction_required.some((issue) => /Roman-script/.test(issue)));
        return reply("Tumhala tichi athavan yet asel. Ticha nirnay chartvarun tharavta yet nahi.");
      },
    },
  );
  assert.equal(reviews, 2);
  assert.match(result.reply, /Tumhala/);
});

void test("a detected native language is preserved despite a stale English app hint", async () => {
  const native =
    "\u0924\u0941\u092e\u091a\u0947 \u092e\u094d\u0939\u0923\u0923\u0947 \u092e\u0940 \u0910\u0915\u0924 \u0906\u0939\u0947.";
  const result = await openCalculationFlow(
    { ...value, query: native },
    {
      execute: () => assert.fail("No calculation for conversation"),
      generate: async (body) =>
        reply(body.review ? '{"ok":true,"issues":[],"response_language":"marathi"}' : native),
    },
  );
  assert.equal(result.reply, native);
  assert.equal(result.modelCalls, 2);
});

void test("a contextual farewell is a warm pause, not an invitation to keep chatting", async () => {
  const result=await openCalculationFlow({
    user_gender:"female",language:"english",query:"Talking helped. I need to go to bed now, good night.",
    history:[{role:"user",text:"Today was difficult."}]
  },{
    reviewEnabled:false,
    execute:()=>assert.fail("A farewell does not need astrology"),
    generate:async body=>{
      const prompt=body.messages[0].content;
      assert.match(prompt,/leave the conversation open for whenever they choose to return/);
      assert.match(prompt,/Do not declare the chat ended, ask them to stay, pressure them to answer/);
      assert.match(prompt,/Respect an explicit stop or no-contact request without an invitation/);
      return {finish_reason:"stop",message:{content:"I am glad the conversation helped. Rest well; we can pick up whenever you would like."}};
    }
  });
  assert.equal(result.tools.length,0);
  assert.doesNotMatch(result.reply,/\?/);
});

void test("generated follow-up receives current dialogue and relevant remembered preference without hardcoding", async () => {
  let calls=0;
  const value={user_gender:"male",language:"hinglish",query:"Aaj interview thoda mushkil laga.",
    history:[{role:"user",text:"Main backend developer roles dhoondh raha hoon."},{role:"assistant",text:"Interview ka kaunsa round tha?"},{role:"user",text:"Technical round."}]};
  const result=await openCalculationFlow(value,{
    reviewEnabled:false,savedContext:["User prefers remote backend roles.","User is interested in learning guitar."],
    execute:()=>assert.fail("Ordinary support does not require calculation"),
    generate:async body=>{
      calls++;
      const prompt=body.messages[0].content;
      assert.match(prompt,/relevant user-authored history and relevant saved_context/);
      assert.match(prompt,/roughly 6-12 words/);
      assert.match(prompt,/Do not bring up unrelated or sensitive memories/);
      const envelope=JSON.parse(body.messages[1].content);
      assert.equal(envelope.latest_message,value.query);
      assert.equal(envelope.history.at(-1).text,"Technical round.");
      assert.ok(envelope.saved_context.includes("User prefers remote backend roles."));
      return {finish_reason:"stop",message:{content:"Technical interview mushkil lagna samajh aata hai. Backend round mein kaunsa sawaal sabse mushkil laga?"}};
    }
  });
  assert.equal(calls,1);assert.deepEqual(result.tools,[]);
  assert.match(result.reply,/Backend round/);assert.doesNotMatch(result.reply,/guitar/i);
});

void test("successive distinct location replies also stop the clarification loop", async () => {

  const repeated = {
    ...value,
    query: "Fictional district he",
    history: [
      { role: "assistant", text: "Which tehsil?" },
      { role: "user", text: "Fictional taluka" },
      { role: "assistant", text: "Can you give the local spelling or the tehsil?" },
    ],
  };
  for (const reviewEnabled of [false, true]) {
    let turn = 0;
    const result = await openCalculationFlow(repeated, {
      reviewEnabled,
      execute: async () => {
        throw Object.assign(Error("unresolved"), { code: "birthplace_unresolved" });
      },
      generate: async (body) => {
        if (body.review) return reply('{"ok":true,"issues":[],"outcome":"needs_details"}');
        if (++turn === 1) {
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [tool("p", "mcp__VedAstro__get_horoscope_predictions", { subject: "self" })],
            },
          };
        }
        const evidence = JSON.parse(body.messages.at(-1).content);
        assert.equal(evidence.clarification_repeated, true);
        assert.match(evidence.reason, /Do not ask another birthplace question/);
        return reply("I have the taluka you gave. I still couldn't locate the exact birthplace for this reading.");
      },
    });
    assert.equal(result.outcome, "calculation_unavailable");
    assert.deepEqual(result.tools, []);
    assert.doesNotMatch(result.reply, /\?/);
  }
});
