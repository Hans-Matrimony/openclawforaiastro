import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import {
  marriageQuestion,
  marriageQuestionIssue,
  marriageQuestionFallback,
} from "../extensions/reviewed-reading/direct/marriage-question.mjs";
import {
  coherentEvidencePacket,
  writeCoherentReading,
} from "../extensions/reviewed-reading/direct/pilot-coherent-reading.mjs";
import { buildReadingPlan } from "../extensions/reviewed-reading/direct/pilot-reading-plan.mjs";
import { parseSemanticDecision } from "../extensions/reviewed-reading/direct/semantic-routing.mjs";

const question = "Meri shadi kise hogi crush se hi hogi ya kise love marrige ya fir arrange";
const raw = get_horoscope_predictions({
  birth_date: "3/1/2001",
  birth_time: "05:00",
  location_name: "Delhi",
}).content[0].text;

void test("compound and multilingual marriage questions preserve the requested aspects without changing unrelated readings", () => {
  for (const text of [
    question,
    "Will I marry my crush, or have an arranged marriage?",
    "मेरी क्रश से शादी होगी या अरेंज मैरिज?",
  ]) {
    assert.deepEqual(marriageQuestion(text, "marriage"), {
      pathway: true,
      specific_person: true,
      pathway_evidence: "not_established",
    });
  }
  assert.equal(marriageQuestion("Meri shaadi kab hogi", "marriage"), null);
  assert.equal(marriageQuestion("Arrange the property documents", "property"), null);
  assert.equal(marriageQuestion('Meri shaadi kab hogi? "love marriage"', "marriage"), null);
});

void test("specific crush question cannot borrow the general marriage assessment or timing", () => {
  const packet = coherentEvidencePacket([raw], "marriage", { focused: true, question });
  assert.equal(packet.scope, "person_choice");
  assert.equal(packet.assessment, null);
  assert.deepEqual(packet.event_windows, []);
  assert.equal(packet.timing_estimate, undefined);
  const value = { query: question, language: "hinglish", history: [] };
  const plan = buildReadingPlan(value, question, packet);
  assert.ok(
    marriageQuestionIssue(
      "Kundli mein shaadi ke yog hain. Guru ka sahara hai.",
      plan.marriage_question,
    ),
  );
  const reply = marriageQuestionFallback(plan.marriage_question, value.language);
  assert.equal(marriageQuestionIssue(reply, plan.marriage_question), null);
  assert.doesNotMatch(reply, /lautne|2027|2028|Shani|Guru/u);
  for (const language of ["english", "hindi", "hinglish"]) {
    assert.equal(
      marriageQuestionIssue(
        marriageQuestionFallback(plan.marriage_question, language),
        plan.marriage_question,
      ),
      null,
    );
  }
});

void test("LLM routing must address both requested aspects and cannot hand unsupported type or choice to the marriage calculator", () => {
  const intent = {
    topic: "marriage",
    subject: "self",
    scope: "person_choice",
    timing: false,
    history_index: -1,
    property_event: "none",
    profile_fields: [],
  };
  const value = { query: question, history: [] };
  const reply = marriageQuestionFallback(marriageQuestion(question, "marriage"), "hinglish");
  assert.ok(parseSemanticDecision({ route: "conversation", intent, reply }, value));
  assert.equal(
    parseSemanticDecision(
      { route: "conversation", intent, reply: "Shaadi ke yog dikhte hain." },
      value,
    ),
    null,
  );
  assert.equal(parseSemanticDecision({ route: "checked_reading", intent, reply: "" }, value), null);
  assert.equal(
    parseSemanticDecision(
      { route: "conversation", intent: { ...intent, scope: "natal" }, reply },
      value,
    ),
    null,
  );
  const followup = { query: "Love ya arrange?", history: [] };
  assert.equal(marriageQuestion(followup.query, "marriage").pathway, true);
  assert.ok(
    parseSemanticDecision(
      {
        route: "conversation",
        intent: { ...intent, scope: "ordinary" },
        reply: "Abhi ke sanketon se love ya arranged marriage ka fark tay nahi hota.",
      },
      followup,
    ),
  );
});

void test("generic marriage draft is rejected and the complete compound answer is independently reviewed", async () => {
  const packet = coherentEvidencePacket([raw], "marriage", { focused: true, question });
  const good = marriageQuestionFallback(marriageQuestion(question, "marriage"), "hinglish");
  let writes = 0,
    reviews = 0;
  const result = await writeCoherentReading({
    value: { query: question, language: "hinglish", history: [] },
    subject: question,
    packet,
    focused: true,
    fallback: good,
    validate: () => null,
    generate: async (prompt, data, stage) => {
      assert.match(prompt, /answer every requested part FIRST/u);
      if (stage === "write") {
        writes++;
        return JSON.stringify({
          answer: writes === 1 ? "Kundli mein shaadi ke yog hain." : good.replace(/\n\n/u, " "),
          reason: "",
          remedy: "",
        });
      }
      reviews++;
      assert.equal(
        marriageQuestionIssue(JSON.parse(data).proposed, marriageQuestion(question, "marriage")),
        null,
      );
      return JSON.stringify({ evidence_ok: true, reason: "", presentation_issue: "" });
    },
  });
  assert.equal(writes, 2);
  assert.equal(reviews, 1);
  assert.equal(result, good.replace(/\n\n/u, " "));
});

void test("reported fresh type question rejects stale explanation and machine wording without inventing a marriage type", () => {
  const value = {
    query: "Meri shadi Love Hogi ya Arrange marrige ?",
    language: "hinglish",
    history: [
      { role: "user", text: question },
      { role: "assistant", text: "Kundli mein shaadi ke yog hain." },
    ],
  };
  const intent = {
    topic: "marriage",
    subject: "self",
    scope: "ordinary",
    timing: false,
    history_index: -1,
    property_event: "none",
    profile_fields: [],
  };
  const reported =
    "Is jawab se yeh tay nahi hota ki shaadi love hogi ya arranged. Pehle bataye gaye kundli indicators bhi shaadi ka type ya kisi particular crush se shaadi hona establish nahi karte.";
  assert.equal(
    parseSemanticDecision({ route: "conversation", intent, reply: reported }, value),
    null,
  );
  const request = marriageQuestion(value.query, "marriage");
  const reply = marriageQuestionFallback(request, value.language);
  assert.ok(parseSemanticDecision({ route: "conversation", intent, reply }, value));
  assert.equal(
    parseSemanticDecision(
      { route: "conversation", intent: { ...intent, scope: "explain_previous" }, reply },
      value,
    ),
    null,
  );
  for (const bad of [
    "Love ya arranged ka pathway establish nahi hai.",
    "Aapki crush se shaadi hogi ya arranged, abhi saaf nahi hai.",
    "Is jawab se love ya arranged tay nahi hota.",
  ]) {
    assert.ok(marriageQuestionIssue(bad, request, { language: "hinglish" }));
  }
  assert.ok(reply.split(/\s+/u).length <= 20);
  assert.doesNotMatch(reply, /crush|pehle|jawab|indicators|establish/u);
  // A genuine request to explain earlier wording retains its explanation route.
  assert.ok(
    parseSemanticDecision(
      { route: "conversation", intent: { ...intent, scope: "explain_previous" }, reply },
      { ...value, query: "Love ya arranged ka matlab samjhao" },
    ),
  );
  // Technical English remains valid when English was requested.
  assert.equal(
    marriageQuestionIssue(
      "The indicators do not establish love versus arranged marriage.",
      request,
      { language: "english" },
    ),
    null,
  );
});

void test("property to compound marriage question uses LLM interpretation and review without a new chart or earlier dates", async () => {
  const userId = "919000000001";
  const reply =
    marriageQuestionFallback(marriageQuestion(question, "marriage"), "hinglish") +
    "\n\nKya aapki unse is baare mein baat hui hai?";
  let calls = 0;
  const result = await directAnswer(
    {
      user_id: userId,
      query: question,
      reply_surface: "whatsapp",
      language: "hinglish",
      user_gender: "male",
      birth: { date: "2001-01-03", time: "05:00", location_name: "Delhi" },
      history: [
        { role: "user", text: "Mai apna next ghar kab kharidunga" },
        {
          role: "assistant",
          text: "Property ke liye September 2027 se November 2027 ke beech yog hain.",
        },
      ],
    },
    {
      env: {
        OPENROUTER_API_KEY: "fixture",
        VEDASTRO_DIRECT_FLOW: "source",
        VEDASTRO_DIRECT_ENVIRONMENT: "development",
        VEDASTRO_DIRECT_REPLY_CACHE: "0",
        ASTROFRIEND_PILOT_TOPIC_PROMPTS: "1",
        ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
        ASTROFRIEND_CONVERSATION_PROGRESS_USERS: userId,
        ASTROFRIEND_CONVERSATION_PROGRESS_V2_ENABLED: "1",
        ASTROFRIEND_PILOT_COHERENT_REPLIES: "1",
        ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
        ASTROFRIEND_PILOT_SEMANTIC_ROUTING_ENABLED: "1",
        ASTROFRIEND_CONVERSATION_MODEL: "fixture/router",
        ASTROFRIEND_CONVERSATION_REVIEW_ENABLED: "1",
      },
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: () => async () => assert.fail("No new chart for another person's decision"),
      fetchImpl: async (_, options) => {
        calls++;
        const prompt = JSON.parse(options.body).messages[0].content;
        const output = prompt.startsWith("You interpret the latest utterance")
          ? {
              route: "conversation",
              reply,
              intent: {
                topic: "marriage",
                subject: "self",
                scope: "person_choice",
                timing: false,
                history_index: -1,
                property_event: "none",
                profile_fields: [],
              },
            }
          : { status: "accept", issues: [] };
        return new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }],
          }),
        );
      },
    },
  );
  assert.equal(calls, 2);
  assert.equal(result.reply, reply);
  assert.doesNotMatch(result.reply, /2027|property|Guru|Shani/u);
});
