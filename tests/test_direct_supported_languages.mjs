import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { savedBirthContext } from "../extensions/reviewed-reading/direct/context.mjs";
import { focusedReadingFallback } from "../extensions/reviewed-reading/direct/focused-reading-delivery.mjs";
import { focusedReplyIssue } from "../extensions/reviewed-reading/direct/focused-reading-delivery.mjs";
import { profileCollectionFormat } from "../extensions/reviewed-reading/direct/profile-collection-format.mjs";
import {
  profileLanguageCopy,
  profileLanguages,
} from "../extensions/reviewed-reading/direct/profile-language.mjs";
import { selectedProfileRecall } from "../extensions/reviewed-reading/direct/profile-recall.mjs";
import {
  currentResponseLanguage,
  responseScriptIssue,
  automaticLanguageInstruction,
} from "../extensions/reviewed-reading/direct/response-language.mjs";
import { parseSemanticDecision } from "../extensions/reviewed-reading/direct/semantic-routing.mjs";

const nativeScripts = {
  hindi: /\p{Script=Devanagari}/u,
  marathi: /\p{Script=Devanagari}/u,
  bengali: /\p{Script=Bengali}/u,
  tamil: /\p{Script=Tamil}/u,
  telugu: /\p{Script=Telugu}/u,
  gujarati: /\p{Script=Gujarati}/u,
  kannada: /\p{Script=Kannada}/u,
  malayalam: /\p{Script=Malayalam}/u,
};
const collection = {
  route: "conversation",
  reply: "Only time and place are needed.",
  intent: {
    topic: "general",
    subject: "self",
    scope: "profile_collection",
    timing: false,
    history_index: -1,
    property_event: "none",
    profile_fields: [],
  },
  request_plan: {
    context_mode: "follow_up",
    response_mode: "answer_only",
    parts: [
      {
        id: "q1",
        question: "Which own profile details are missing?",
        topic: "general",
        subject: "self",
        capability: "conversation",
        event: "none",
      },
    ],
  },
};
const env = {
  OPENROUTER_API_KEY: "fixture",
  VEDASTRO_DIRECT_FLOW: "source",
  VEDASTRO_DIRECT_ENVIRONMENT: "development",
  VEDASTRO_DIRECT_REPLY_CACHE: "0",
  ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_V2_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_USERS: "919000000001",
  ASTROFRIEND_PILOT_TOPIC_PROMPTS: "1",
  ASTROFRIEND_PILOT_COHERENT_REPLIES: "1",
  ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
  ASTROFRIEND_PILOT_SEMANTIC_ROUTING_ENABLED: "1",
  ASTROFRIEND_PILOT_REQUEST_PLAN_REQUIRED: "1",
};

void test("Roman Gujarati advice repairs native script before independent acceptance", async () => {
  let calls = 0;
  const correct =
    "Kharch ane visa sambhali shako to videshno course vicharo; nahi to ahino manya course pasand karo.";
  const decision = {
    ...collection,
    intent: { ...collection.intent, scope: "ordinary", response_language: "gujjarish" },
  };
  const result = await directAnswer(
    {
      user_id: "919000000001",
      reply_surface: "whatsapp",
      language: "english",
      birth: {},
      history: [],
      query: "Videsh bhanva jaavu ke ahi course karvo? Tunkma samjavo.",
    },
    {
      env,
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: () => assert.fail("No chart for practical advice"),
      fetchImpl: async () => {
        calls++;
        assert.ok(calls <= 3);
        const output =
          calls === 3
            ? {
                status: "accept",
                issues: [],
                request_plan_ok: true,
                request_coverage: [{ id: "q1", addressed: true }],
              }
            : { ...decision, reply: calls === 1 ? "વિદેશમાં ભણવાનું પસંદ કરો." : correct };
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }],
        });
      },
    },
  );
  assert.equal(result.reply, correct);
  assert.equal(calls, 3);
});

void test("supported profile language modes include native and Roman variants", () => {
  assert.equal(profileLanguages.length, 17);
  assert.equal(new Set(profileLanguages).size, 17);
});

for (const language of profileLanguages) {
  void test(`${language}: profile forms omit every already-confirmed field and keep their script`, () => {
    const copy = profileLanguageCopy(language);
    const definitions = [
      ["name", "Neel"],
      ["gender", "male"],
      ["date", "1998-10-18"],
      ["time", "06:35"],
      ["location_name", "Jaipur"],
    ];
    for (let mask = 0; mask < 32; mask++) {
      const known = Object.fromEntries(definitions.filter((_, i) => mask & (1 << i)));
      const form = profileCollectionFormat(savedBirthContext(known), language, known) ?? "";
      const labels = form.split("\n\n")[1]?.split("\n") ?? [];
      for (const [i, [key]] of definitions.entries()) {
        assert.equal(
          labels.includes(copy[key] + ":"),
          !(mask & (1 << i)),
          `${language} mask=${mask} ${key}`,
        );
      }
      assert.equal(labels.includes(copy.religion + ":"), mask === 0);
    }
    const form = profileCollectionFormat(savedBirthContext({}), language);
    if (!["english", "hindi", "hinglish"].includes(language)) {
      assert.equal(focusedReadingFallback({}, { language }), null);
    }
    if (nativeScripts[language]) {
      assert.match(form, nativeScripts[language]);
    } else {
      assert.doesNotMatch(form, /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u);
    }
    assert.equal(
      currentResponseLanguage({ language: "english", query: `Please reply in ${language}.` }),
      language,
    );
    assert.equal(
      currentResponseLanguage({ language: "english", query: `Do not reply in ${language}.` }),
      "english",
    );
    assert.equal(
      currentResponseLanguage({
        language: "english",
        query: `Explain the phrase "Reply in ${language}".`,
      }),
      "english",
    );
  });
  void test(`${language}: LLM-selected intake uses the missing-field form without losing name or gender`, async () => {
    let calls = 0;
    const result = await directAnswer(
      {
        user_id: "919000000001",
        query: "DOB de diya hai, ab aur kya chahiye?",
        birth: { date: "1998-10-18" },
        user_gender: "unknown",
        language: "english",
        history: [],
        reply_surface: "whatsapp",
      },
      {
        env,
        makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
        makeTools: () => assert.fail("No calculation with missing fields"),
        fetchImpl: async (_url, options) => {
          calls++;
          assert.equal(calls, 1);
          const system = JSON.parse(options.body).messages[0].content;
          assert.ok(system.includes(automaticLanguageInstruction));
          assert.ok(!system.includes("Use this app preference for every user-facing part"));
          return Response.json({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    ...collection,
                    intent: { ...collection.intent, response_language: language },
                  }),
                },
              },
            ],
          });
        },
      },
    );
    const copy = profileLanguageCopy(language);
    assert.deepEqual(
      result.reply.split("\n\n")[1].split("\n"),
      [copy.name, copy.time, copy.location_name, copy.gender].map((label) => label + ":"),
    );
    assert.equal(calls, 1);
    assert.deepEqual(result.answer_reading_tools, []);
    const recall = selectedProfileRecall(
      { language, user_name: "Neel", birth: { date: "1998-10-18" } },
      {
        scope: "profile_recall",
        subject: "self",
        profile_fields: ["name", "birth_date", "birth_time"],
      },
    );
    assert.ok(recall.startsWith(copy.recall));
    assert.match(recall, /Neel/u);
    assert.match(recall, /1998-10-18/u);
    assert.ok(recall.includes(copy.missing));
  });
}

void test("collection intent cannot bypass another person's chart or a mixed request", () => {
  const value = { history: [], query: "Which details?" };
  assert.ok(parseSemanticDecision(collection, value, { requirePlan: true }));
  for (const field of [{ subject: "other" }, { timing: true }, { topic: "career" }]) {
    assert.equal(
      parseSemanticDecision({ ...collection, intent: { ...collection.intent, ...field } }, value, {
        requirePlan: true,
      }),
      null,
    );
  }
  assert.equal(
    parseSemanticDecision(
      {
        ...collection,
        request_plan: {
          ...collection.request_plan,
          parts: [
            ...collection.request_plan.parts,
            { ...collection.request_plan.parts[0], id: "q2" },
          ],
        },
      },
      value,
      { requirePlan: true },
    ),
    null,
  );
});

void test("regional topic meaning reaches independent review instead of matching Hindi substrings", () => {
  const text =
    "Ungal jathagathil career amaiya ippo konjam siramam therigiradhu. Shaniyum Sooriyanum balaveenamaaga iruppadhudan munnetram thadaipadalam.";
  assert.ok(focusedReplyIssue(text, { topic: "career" }));
  assert.equal(focusedReplyIssue(text, { topic: "career" }, { language: "tamilish" }), null);
  assert.equal(responseScriptIssue(text, { language: "tamilish" }), null);
  assert.ok(responseScriptIssue("Shani balahೀನanga unnaru.", { language: "telugish" }));
  assert.ok(responseScriptIssue("Career mein rukawat dikh rahi hai.", { language: "gujarati" }));
  assert.equal(
    responseScriptIssue("உங்கள் தொழில் முன்னேற்றத்தில் தடைகள் உள்ளன.", { language: "tamil" }),
    null,
  );
});
