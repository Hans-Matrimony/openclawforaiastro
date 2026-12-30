import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";

const assistant = (text) => ({ role: "assistant", text });
const user = (text) => ({ role: "user", text });
const draft = (content) => ({ finish_reason: "stop", message: { content } });
const taluka = "તમારા જન્મસ્થળનું તાલુકાનું નામ જણાવશો?";
const village = "તમે કયા ગામમાં જન્મ્યા હતા?";
const history = [
  assistant(taluka), user("કલ્પિત જિલ્લામાં"),
  assistant("Aapke gaon ka taluka kya hai?"), user("કાલ્પનિક તાલુકો"),
  assistant(village),
];
const postal = [
  ...history, user("કલ્પનાગામ"),
  assistant("જન્મસ્થળ પાસેની પોસ્ટ ઓફિસનું નામ જણાવશો?"),
  user("999991"), assistant("આ પિન કોડ માટે તમારા ગામનું નામ શું છે?"),
];

async function run(input, { review = false, output = taluka, location, subject = "self" } = {}) {
  let attempts = 0;
  let calls = 0;
  const result = await openCalculationFlow({
    language: "gujarati", reply_surface: "whatsapp", history,
    query: "કલ્પનાગામ", ...input,
  }, {
    reviewEnabled: review,
    execute: async () => {
      attempts++;
      if (location) return get_horoscope_predictions({
        birth_date: "05/06/1995", birth_time: "21:15", location_name: location,
      });
      throw Object.assign(new Error("unresolved"), { code: "birthplace_unresolved" });
    },
    generate: async (body) => {
      if (body.review) return draft(JSON.stringify({ ok: true, issues: [], outcome: location ? "answered" : "needs_details" }));
      if (++calls === 1) return { finish_reason: "tool_calls", message: { tool_calls: [{
        id: "p", type: "function", function: {
          name: "mcp__VedAstro__get_horoscope_predictions", arguments: JSON.stringify({ subject }),
        },
      }] } };
      return draft(output);
    },
  });
  assert.equal(attempts, 1);
  return result;
}

test("Gujarati and mixed-script location answers stop the repeated taluka request after a failed lookup", async () => {
  for (const review of [true, false]) {
    for (const turns of [history, postal]) {
      const result = await run({ history: turns }, { review });
      assert.equal(result.evidence.at(-1).result.clarification_repeated, true);
      assert.equal(result.outcome, "calculation_unavailable");
      assert.match(result.reply, /જન્મસ્થળ/);
      assert.doesNotMatch(result.reply, /તાલુક|જણાવશો|[?？]/);
      assert.deepEqual(result.tools, []);
    }
  }
});

test("a brief interruption does not reopen a finished series of Gujarati location questions", async () => {
  const result = await run({ history: [...postal, user("કલ્પનાગામ"), assistant("બરાબર."), user("હા"), assistant("શું જાણવું છે?")],
    query: "મને જવાબ આપો" });
  assert.equal(result.outcome, "calculation_unavailable");
  assert.doesNotMatch(result.reply, /તાલુક/);
});

test("new village details still reach the real calculator after prior unresolved requests", async () => {
  const output = "તમારી કુંડળી તૈયાર છે.";
  const location = "Kheriya Dausa Rajasthan";
  const result = await run({ query: location }, { location, output });
  assert.equal(result.outcome, "answered");
  assert.equal(result.tools.length, 1);
  assert.equal(result.reply, output);
});

test("a Gujarati post office answer survives a longer exchange and a stale language hint", async () => {
  for (const office of ["પોસ્ટ ઑફિસ", "પોસ્ટ-ઓફિસ", "પોસ્ટઓફિસ"]) {
    for (const code of ["999991", "૯૯૯૯૯૧"]) {
      const turns = [
        assistant(village), user("કલ્પનાગામ"), assistant(`કયા ${office} હેઠળ આવે છે?`), user(code),
        assistant("આ પિન કોડ માટે તમારા ગામનું નામ શું છે?"), user("કલ્પનાગામ"),
        assistant("જન્મસ્થળ કયા શહેરમાં છે?"), user("કલ્પનાનગર"),
        assistant("Janam kis gaon mein hua?"), user("કલ્પનાગામ"),
        assistant("તમારું નજીકનું શહેર કયું છે?"), user("કલ્પનાનગર"),
        assistant("બરાબર."), user("જન્મસ્થળ કલ્પનાગામ"),
        assistant("જન્મસ્થળ માટે આ જ નામ છે?"), user("કલ્પનાગામ"),
        assistant("આભાર."), user("હા"), assistant("શું જાણવું છે?"),
      ];
      const result = await run({ history: turns, language: "hinglish", query: "હવે મારો જવાબ આપો" });
      assert.equal(result.outcome, "calculation_unavailable");
      assert.match(result.reply, /જન્મસ્થળ/);
      assert.doesNotMatch(result.reply, /તાલુક|[?？]/);
    }
  }
});

test("preserve a truthful limitation followed by an unrelated question", async () => {
  const output = "જન્મસ્થળ મળ્યું નથી. તમને કયા વિષયમાં મદદ જોઈએ?";
  const result = await run({}, { output });
  assert.equal(result.reply, output);
});

test("a stale PIN cannot keep reopening the loop, and a new PIN permits an office clarification", async () => {
  const office = "તમારી પોસ્ટ ઑફિસનું નામ જણાવશો?";
  const result = await run({ query: "999991" }, { output: office });
  assert.equal(result.outcome, "needs_details");
  assert.equal(result.reply, office);
  const stale = await run({ history: [user("999991"), ...history] });
  assert.equal(stale.outcome, "calculation_unavailable");
  assert.doesNotMatch(stale.reply, /તાલુક/);
});

test("an unresolvable location cannot trigger the blank form again", async () => {
  const output = "તમારી વિગતો જણાવો:\nજન્મ તારીખ:\nસમય:\nજન્મસ્થળ:";
  const result = await run({}, { output });
  assert.doesNotMatch(result.reply, /જન્મ તારીખ:|સમય:/);
  assert.equal(result.outcome, "calculation_unavailable");
});

test("a direct language preference takes priority over the script in earlier messages", async () => {
  const result = await run({ query: "Please reply in English." }, { output: "Which district is your village in?" });
  assert.match(result.reply, /exact birthplace/);
});

test("do not count initial forms, acknowledgments or a relative's details as answered prompts", async () => {
  for (const turns of [
    [assistant("કૃપા કરીને વિગતો જણાવો:\nજન્મસ્થળ:\nસમય:"), user("કલ્પનાગામ"), assistant(taluka)],
    [assistant(village), user("બરાબર"), assistant(taluka)],
    [assistant(village), user("શું કહેવા માંગો છો?"), assistant(taluka)],
    [assistant("તમારા ગામમાં નોકરી મળે છે?"), user("હજુ સુધી નથી મળી"), assistant(taluka)],
    [assistant(village), user(""), assistant(taluka)],
    [...history, user("મારા પુત્રનો જન્મ કલ્પનાગામમાં થયો"), assistant(taluka)],
    [...history, user("મારી દીકરીનો જન્મ કલ્પનાગામમાં થયો"), assistant(taluka)],
  ]) {
    const result = await run({ history: turns });
    assert.equal(result.outcome, "needs_details");
    assert.equal(result.reply, taluka);
  }
});

test("keep the first clarification, a genuinely new post office question and other owners separate", async () => {
  for (const [input,subject] of [
    [{history:[assistant(taluka)]}, "self"],
    [{history,query:"999991"}, "self"],
    [{history,query:"મારી દીકરીનું જન્મસ્થળ કાલ્પનિક નગર છે"}, "other"],
    [{history,profile_owner_conflict:true}, "self"],
    [{history,reply_surface:"pwa"}, "self"],
    [{history}, "other"],
    [{history:[assistant("તમે કયા શહેરમાં કામ કરો છો?"),user("કલ્પનાનગર"),assistant("શહેરમાં નોકરી ગમે છે?")]}, "self"],
  ]) {
    const result = await run(input, { subject });
    assert.equal(result.outcome, "needs_details");
    assert.equal(result.reply, taluka);
  }
});
