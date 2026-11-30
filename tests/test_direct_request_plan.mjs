import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { sameBirth } from "../extensions/reviewed-reading/direct/birth-evidence.mjs";
import {
  focusedReadingFallback,
  focusedReplyIssue,
  overviewAreaPlan,
} from "../extensions/reviewed-reading/direct/focused-reading-delivery.mjs";
import {
  plannedEvidence,
  writePlannedReading,
  normalizePlannedReadingLanguage,
  removeUnavailableBoilerplate,
} from "../extensions/reviewed-reading/direct/planned-reading.mjs";
import { unrelatedReadingTopic } from "../extensions/reviewed-reading/direct/reading-topic-guard.mjs";
import { requestCoverageIssue } from "../extensions/reviewed-reading/direct/request-plan.mjs";
import {
  parseSemanticDecision,
  semanticResponseFormat,
  semanticContinuationPolicy,
} from "../extensions/reviewed-reading/direct/semantic-routing.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

const value = {
  user_id: "919000000001",
  query: "When will my career settle, and when can I buy a home?",
  language: "english",
  reply_surface: "whatsapp",
  user_gender: "male",
  birth: { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" },
  history: [
    { role: "user", text: "Will I get married?" },
    { role: "assistant", text: "Earlier marriage answer mentioned March 2031." },
  ],
};
const parts = [
  {
    id: "q1",
    question: "When will my career settle?",
    topic: "career",
    subject: "self",
    capability: "event_timing",
    event: "none",
  },
  {
    id: "q2",
    question: "When can I buy my own home?",
    topic: "property",
    subject: "self",
    capability: "event_timing",
    event: "purchase",
  },
];
const intent = {
  topic: "career",
  subject: "self",
  scope: "natal",
  timing: true,
  history_index: -1,
  property_event: "none",
  profile_fields: [],
};
const rawPlan = { context_mode: "new_question", parts };
const routing = { route: "checked_reading", reply: "", intent, request_plan: rawPlan };
const env = {
  OPENROUTER_API_KEY: "fixture",
  VEDASTRO_DIRECT_FLOW: "source",
  VEDASTRO_DIRECT_ENVIRONMENT: "development",
  VEDASTRO_DIRECT_REPLY_CACHE: "0",
  ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_USERS: value.user_id,
  ASTROFRIEND_CONVERSATION_PROGRESS_V2_ENABLED: "1",
  ASTROFRIEND_PILOT_TOPIC_PROMPTS: "1",
  ASTROFRIEND_PILOT_COHERENT_REPLIES: "1",
  ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
  ASTROFRIEND_PILOT_EVENT_TIMING_ENABLED: "1",
  ASTROFRIEND_PILOT_NATURAL_CONTINUATION_ENABLED: "1",
  ASTROFRIEND_PILOT_SEMANTIC_ROUTING_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_MODEL: "fixture/router",
  ASTROFRIEND_PILOT_REQUEST_PLAN_REQUIRED: "1",
};
const raw = get_horoscope_predictions({
  birth_date: "18/10/1998",
  birth_time: "06:35",
  location_name: "Jaipur, India",
}).content[0].text;
const now = new Date("2026-11-29T07:00:00Z");
const coverage = (plan) => ({
  request_plan_ok: true,
  request_coverage: plan.parts.map(({ id }) => ({ id, addressed: true })),
});
const respond = (content) =>
  new Response(
    JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }],
    }),
  );

test('a current general relationship timing request is not blocked by an earlier girlfriend-return question',async()=>{
 const query='Sirf relationship ke liye supportive period batao, kisi ki choice ki prediction nahi.';
 const part={id:'q1',question:query,topic:'relationship',subject:'self',capability:'event_timing',event:'none'};
 let calculated=false;
 const result=await directAnswer({...value,query,language:'hinglish',history:[
  {role:'user',text:'Meri girlfriend kab tak wapas ayegi?'},
  {role:'assistant',text:'Unka faisla chart se tay nahi hota.'},
 ]},{env,now:()=>now,makeMemory:()=>({read:async()=>[],write:async()=>assert.fail('No writes')}),
 makeTools:()=>async()=>raw,
 fetchImpl:async(_,options)=>{
  const body=JSON.parse(options.body),payload=JSON.parse(body.messages.at(-1).content);
  if(body.messages[0].content.startsWith('You interpret the latest utterance'))
   return respond({route:'checked_reading',reply:'',intent:{...intent,topic:'relationship',history_index:0,response_language:'hinglish'},request_plan:{context_mode:'follow_up',response_mode:'open',parts:[part]}});
  if(payload.proposed)return respond({evidence_ok:true,reason:'',presentation_issue:'',presentation_kind:'none',request_plan_ok:true,request_coverage:[{id:'q1',addressed:true}]});
  assert.equal(payload.checked_evidence.scope,'natal_outlook');
  assert.ok(payload.checked_evidence.timing_estimate.selected);
  calculated=true;
  const reply=focusedReadingFallback(payload.reading_plan,{...value,query,language:'hinglish'});
  const [answer,...rest]=reply.split('\n\n');
  return respond({answer,reason:rest.join('\n\n'),remedy:'',follow_up:''});
 }});
 assert.equal(calculated,true);
 assert.ok(result.answer_validation.some(v=>v==='pilot_event_timing_estimated_windows'));
 assert.match(result.reply,/2026|2027/u);
});

void test("strict provider schema preserves question parts and parser binds original text without expanding trusted birth data", () => {
  assert.ok(semanticResponseFormat.json_schema.schema.required.includes("request_plan"));
  const parsed = parseSemanticDecision(routing, value);
  assert.equal(parsed.request_plan.latest_message, value.query);
  assert.deepEqual(parsed.request_plan.parts, parts);
  assert.equal(parsed.intent.history_index, -1);
  const duplicatedPropertyEvent = parseSemanticDecision(
    { ...routing, intent: { ...intent, property_event: "purchase" } },
    value,
    { requirePlan: true },
  );
  assert.equal(duplicatedPropertyEvent.intent.property_event, "none");
  assert.equal(duplicatedPropertyEvent.request_plan.parts[1].event, "purchase");
  const mixedPeople = parseSemanticDecision(
    {
      ...routing,
      request_plan: {
        ...rawPlan,
        parts: [
          parts[0],
          { ...parts[0], id: "q2", question: "My wife's career?", subject: "other" },
        ],
      },
    },
    value,
    { requirePlan: true },
  );
  assert.equal(mixedPeople.intent.subject, "self");
  assert.equal(mixedPeople.request_plan.parts[1].subject, "other");
  assert.equal(
    parseSemanticDecision({ ...routing, intent: { ...intent, property_event: "sale" } }, value),
    null,
  );
  assert.equal(
    parseSemanticDecision({ route: "checked_reading", reply: "", intent }, value, {
      requirePlan: true,
    }),
    null,
  );
  for (const change of [
    { ...routing, request_plan: { ...rawPlan, parts: [parts[0], { ...parts[1], id: "q1" }] } },
    { ...routing, request_plan: { ...rawPlan, parts: [{ ...parts[1], id: "q1", event: "sale" }] } },
    { ...routing, request_plan: { ...rawPlan, parts: [{ ...parts[0], subject: "other" }] } },
    { ...routing, intent: { ...intent, topic: "marriage" } },
    { ...routing, intent: { ...intent, history_index: 0 } },
    { ...routing, route: "conversation", reply: "Use the earlier marriage dates." },
  ]) {
    assert.equal(parseSemanticDecision(change, value), null);
  }
});

void test("coverage needs explicit independent confirmation of every goal and the original question", () => {
  const plan = parseSemanticDecision(routing, value).request_plan;
  assert.equal(requestCoverageIssue(coverage(plan), plan), null);
  for (const bad of [
    {},
    { ...coverage(plan), request_plan_ok: false },
    { ...coverage(plan), request_coverage: [{ id: "q1", addressed: true }] },
    {
      ...coverage(plan),
      request_coverage: [
        { id: "q1", addressed: true },
        { id: "q2", addressed: false },
      ],
    },
  ]) {
    assert.ok(requestCoverageIssue(bad, plan));
  }
});

void test("one confirmed chart gets independent local timing for each actual topic; a failure never borrows an old window", async () => {
  const plan = parseSemanticDecision(routing, value).request_plan;
  const calls = [];
  const entries = await plannedEvidence(value, plan, [raw], {
    timingEnabled: true,
    now,
    calculate: (_, options) => {
      calls.push([options.topic, options.propertyEvent]);
      return { schema: "fixture", status: "unavailable", windows: [] };
    },
  });
  assert.deepEqual(calls, [
    ["career", "none"],
    ["property", "purchase"],
  ]);
  assert.deepEqual(
    entries.map((entry) => entry.checked_evidence.topic),
    ["career", "property"],
  );
  assert.ok(entries.every((entry) => entry.checked_evidence.event_windows.length === 0));
  assert.doesNotMatch(JSON.stringify(entries), /March 2031/);
});

for (const rejectMissingCoverage of [false, true]) {
  void test(`real reading flow answers both topics from one chart and one shared write/review pass; repair=${rejectMissingCoverage}`, async () => {
    let chartCalls = 0,
      writes = 0,
      reviews = 0,
      models = 0;
    const result = await directAnswer(value, {
      env,
      now: () => now,
      makeMemory: () => ({
        read: async () => [],
        write: async () => assert.fail("No memory writes"),
      }),
      makeTools: () => async (name) => {
        chartCalls++;
        assert.match(name, /get_horoscope_predictions$/u);
        return raw;
      },
      fetchImpl: async (_, options) => {
        models++;
        const request = JSON.parse(options.body),
          prompt = request.messages[0].content;
        if (prompt.startsWith("You interpret the latest utterance")) {
          return respond(routing);
        }
        const data = JSON.parse(request.messages.at(-1).content);
        assert.equal(data.request_plan.latest_message, value.query);
        assert.deepEqual(
          data.parts.map((part) => part.topic),
          ["career", "property"],
        );
        if (prompt.startsWith("Write the complete reply to this multi-part question")) {
          writes++;
          return respond({
            answers: data.parts.map((entry) => ({
              id: entry.id,
              answer: focusedReadingFallback(entry.reading_plan, {
                ...value,
                query: entry.question,
              }),
              reason: "",
            })),
            follow_up: "",
          });
        }
        assert.match(prompt, /^Review this multi-part reply/u);
        assert.equal(request.response_format.type, "json_schema");
        const reviewSchema = request.response_format.json_schema.schema;
        assert.ok(reviewSchema.required.includes("request_coverage"));
        assert.ok(reviewSchema.required.includes("evidence_ok"));
        assert.equal(reviewSchema.properties.status, undefined);
        reviews++;
        return respond({
          evidence_ok: true,
          reason: "",
          presentation_issue: "",
          ...coverage(data.request_plan),
          ...(rejectMissingCoverage && reviews === 1
            ? { request_coverage: [{ id: "q1", addressed: true }] }
            : {}),
        });
      },
    });
    assert.equal(result.answer_response_flow, "pilot_planned_reading");
    assert.equal(chartCalls, 1);
    assert.equal(models, rejectMissingCoverage ? 5 : 3);
    assert.equal(writes, rejectMissingCoverage ? 2 : 1);
    assert.equal(reviews, writes);
    assert.ok(result.answer_validation.includes("pilot_request_plan_verified"));
    assert.doesNotMatch(result.reply, /March 2031|busy|verify later/u);
    assert.match(result.reply, /career/iu);
    assert.match(result.reply, /property|home|buy/iu);
  });
}

for (const scenario of [
  "disabled",
  "accepted",
  "coverage rejected",
  "fact rejected",
  "plan rejected",
  "overview accepted",
  "answer-only continuation",
  "coverage with actionable reason rejected",
  "positive evidence explanation",
]) {
  const preferCheckedDraft = !["disabled", "answer-only continuation"].includes(scenario);
  const rejected = scenario.endsWith("rejected");
  const overview = scenario === "overview accepted";
  void test(`natural single-goal reading retains coverage despite legacy checked-draft setting ${scenario}`, async () => {
    const input = {
      ...value,
      query: overview
        ? "Tell me a little about myself from my chart. No questions."
        : scenario === "answer-only continuation"
          ? "Please give a short career outlook."
          : "What does my chart say about my career? No closing question.",
      history: [],
    };
    const decision = {
      route: "checked_reading",
      reply: "",
      intent: { ...intent, topic: overview ? "overview" : "career", timing: false },
      request_plan: {
        context_mode: "new_question",
        response_mode: "answer_only",
        parts: [
          {
            ...parts[0],
            topic: overview ? "overview" : "career",
            question: input.query,
            capability: "natal_outlook",
          },
        ],
      },
    };
    let calls = 0;
    let reviews = 0;
    const result = await directAnswer(input, {
      env: {
        ...env,
        ASTROFRIEND_PILOT_NATURAL_CONTINUATION_ENABLED:
          scenario === "answer-only continuation" ? "1" : "0",
        ASTROFRIEND_PILOT_CHECKED_DRAFT_ENABLED: preferCheckedDraft ? "1" : "0",
      },
      now: () => now,
      makeMemory: () => ({
        read: async () => [],
        write: async () => assert.fail("No memory writes"),
      }),
      makeTools: () => async () => raw,
      fetchImpl: async (_url, options) => {
        calls++;
        const request = JSON.parse(options.body),
          prompt = request.messages[0].content;
        if (prompt.startsWith("You interpret the latest utterance")) {
          return respond(decision);
        }
        const data = JSON.parse(request.messages.at(-1).content);
        if (scenario === "answer-only continuation") {
          assert.equal(data.continuation_policy.mode, "format");
        }
        if (prompt.startsWith("Write the complete astrology reply")) {
          if (scenario === "coverage with actionable reason rejected" && reviews === 1) {
            assert.match(
              JSON.stringify(data),
              /Do not substitute marriage discussions for the marriage event/,
            );
          }
          const rendered = overview
            ? data.reading_plan.overview_outlooks
                .filter((area) => ["career", "money", "finance"].includes(area.topic))
                .slice(0, 2)
                .map((area) =>
                  focusedReadingFallback(overviewAreaPlan(data.reading_plan, area), input, {
                    requireCompleteReasons: true,
                  }).replace(/\n\n/g, " "),
                )
                .join("\n\n")
            : focusedReadingFallback(data.reading_plan, input);
          if (overview)
            return respond({
              answer: rendered.split("\n\n")[0],
              reason: rendered.split("\n\n").slice(1).join("\n\n"),
              remedy: "",
            });
          const paragraphs = rendered.split(/(?<=[.!?])\s+/u);
          return respond({
            answer: paragraphs[0],
            reason: paragraphs.slice(1).join("\n\n"),
            remedy: "",
            ...(scenario === "answer-only continuation" ? { follow_up: "" } : {}),
          });
        }
        reviews++;
        assert.equal(request.response_format.type, "json_schema");
        const schema = request.response_format.json_schema.schema;
        assert.ok(schema.required.includes("request_coverage"));
        assert.ok(schema.required.includes("request_plan_ok"));
        assert.equal(schema.properties.status, undefined);
        assert.match(prompt, /complete evidence review schema|Extend the evidence verdict/u);
        if (overview) {
          assert.equal(
            request.max_tokens,
            800,
            "Structured coverage and reasoning must fit the verdict budget",
          );
          assert.equal(data.proposed.split("\n\n").length, 2);
          assert.match(data.proposed, /career|work/iu);
          assert.match(data.proposed, /financial|income|money|savings/iu);
          assert.match(data.proposed, /Rahu/u);
          assert.match(data.proposed, /retrograde/iu);
        }
        if (rejected && reviews === 1) {
          return respond({
            evidence_ok: scenario !== "fact rejected",
            reason:
              scenario === "coverage with actionable reason rejected"
                ? "Do not substitute marriage discussions for the marriage event."
                : scenario === "fact rejected"
                  ? "Synthetic unsupported fact"
                  : "",
            presentation_issue: "",
            presentation_kind: "none",
            request_plan_ok: scenario !== "plan rejected",
            request_coverage: [
              {
                id: "q1",
                addressed: ![
                  "coverage rejected",
                  "coverage with actionable reason rejected",
                ].includes(scenario),
              },
            ],
          });
        }
        return respond({
          evidence_ok: true,
          reason:
            scenario === "positive evidence explanation"
              ? "The supplied chart supports the answer and both date boundaries."
              : "",
          presentation_issue: "",
          presentation_kind: "none",
          ...coverage(data.request_plan),
        });
      },
    });
    assert.equal(calls, rejected ? 5 : 3, JSON.stringify(result.answer_validation));
    assert.equal(reviews, rejected ? 2 : 1, JSON.stringify(result.answer_validation));
    assert.ok(result.answer_validation.includes("pilot_coherent_verified"));
    assert.ok(!result.answer_validation.includes("pilot_coherent_fallback"));
  });
}

void test("an unavailable marriage type or other person's reading cannot erase a supported career part or use the self profile", async () => {
  const plan = {
    ...rawPlan,
    latest_message: "How is my career, will it be love or arranged, and what about my wife's work?",
    parts: [
      { ...parts[0], capability: "natal_outlook" },
      {
        id: "q2",
        question: "Will it be love or arranged marriage?",
        topic: "marriage",
        subject: "self",
        capability: "unavailable",
        event: "none",
      },
      {
        id: "q3",
        question: "My wife's career?",
        topic: "career",
        subject: "other",
        capability: "natal_outlook",
        event: "none",
      },
    ],
  };
  const entries = await plannedEvidence(value, plan, [raw], { timingEnabled: true, now });
  assert.deepEqual(
    entries.map((entry) => entry.status),
    ["checked", "unavailable", "unavailable"],
  );
  assert.equal(entries[2].checked_evidence, undefined);
});

void test("a single detailed reading keeps the exact goal in its writer and independent coverage review", async () => {
  const input = { ...value, query: "How does my professional path look?" };
  const one = {
    context_mode: "new_question",
    parts: [{ ...parts[0], question: input.query, capability: "natal_outlook" }],
  };
  const packet = (
    await plannedEvidence(input, { ...one, latest_message: input.query }, [raw], { now })
  )[0];
  const text = focusedReadingFallback(packet.reading_plan, input);
  let reviews = 0;
  const result = await directAnswer(input, {
    env,
    now: () => now,
    makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
    makeTools: () => async () => raw,
    fetchImpl: async (_, options) => {
      const request = JSON.parse(options.body),
        prompt = request.messages[0].content;
      if (prompt.startsWith("You interpret the latest utterance")) {
        return respond({ ...routing, intent: { ...intent, timing: false }, request_plan: one });
      }
      const data = JSON.parse(request.messages.at(-1).content);
      assert.equal(data.request_plan.latest_message, input.query);
      assert.equal(data.request_plan.parts[0].question, input.query);
      if (prompt.startsWith("Write the complete astrology reply")) {
        const [answer, ...reason] = text.split("\n\n");
        return respond({
          answer,
          reason: reason.join(" "),
          remedy: "",
          follow_up: "Which part of your career matters most to you now?",
        });
      }
      reviews++;
      assert.match(prompt, /request_coverage/u);
      return respond({
        evidence_ok: true,
        reason: "",
        presentation_issue: "",
        ...coverage(data.request_plan),
      });
    },
  });
  assert.ok(result.answer_validation.includes("pilot_coherent_verified"), JSON.stringify(result));
  assert.equal(reviews, 1);
  assert.equal(result.answer_model_calls, 3);
});

void test("ordinary multi-part companionship uses context and complete review without chart or profile requests", async () => {
  const input = {
    ...value,
    query:
      "Compare staying in my stable job versus joining a startup. Then ask one question to help me decide.",
  };
  const plan = {
    context_mode: "new_question",
    parts: [
      {
        id: "q1",
        question: "Compare a stable job with a startup using conditional tradeoffs.",
        topic: "career",
        subject: "self",
        capability: "conversation",
        event: "none",
      },
      {
        id: "q2",
        question: "Ask one useful decision question.",
        topic: "career",
        subject: "self",
        capability: "conversation",
        event: "none",
      },
    ],
  };
  const reply =
    "Staying may suit you if predictable income and routine matter most. A startup may suit you if you can accept uncertainty for a broader role; compare the actual offer and your savings buffer.\n\nHow much income uncertainty could you comfortably manage?";
  let calls = 0;
  const result = await directAnswer(input, {
    env,
    now: () => now,
    makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
    makeTools: () => async () => assert.fail("No astrology for practical advice"),
    fetchImpl: async (_, options) => {
      calls++;
      const request = JSON.parse(options.body);
      if (request.messages[0].content.startsWith("You interpret the latest utterance")) {
        return respond({
          route: "advice",
          reply,
          intent: { ...intent, scope: "ordinary", timing: false },
          request_plan: plan,
        });
      }
      const data = JSON.parse(request.messages.at(-1).content);
      assert.equal(data.candidate.request_plan.latest_message, input.query);
      assert.match(request.messages[0].content, /request_coverage/u);
      assert.equal(request.response_format.type, "json_schema");
      assert.ok(request.response_format.json_schema.schema.required.includes("request_coverage"));
      return respond({ status: "accept", issues: [], ...coverage(data.candidate.request_plan) });
    },
  });
  assert.equal(result.reply, reply);
  assert.equal(calls, 2);
  assert.deepEqual(result.answer_reading_tools, []);
});

void test("an unsupported fresh marriage-type question gets a complete structured review without another chart handoff", async () => {
  const input = {
    ...value,
    query: "Ab sirf yeh batao: meri shaadi love hogi ya arranged?",
    language: "hinglish",
  };
  const plan = {
    context_mode: "new_question",
    parts: [
      {
        id: "q1",
        question: input.query,
        topic: "marriage",
        subject: "self",
        capability: "unavailable",
        event: "none",
      },
    ],
  };
  let calls = 0;
  const reply = "Abhi yeh saaf nahi hai ki aapki shaadi love hogi ya arranged.";
  const result = await directAnswer(input, {
    env,
    now: () => now,
    makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
    makeTools: () => async () => assert.fail("No marriage-type calculation exists"),
    fetchImpl: async (_, options) => {
      calls++;
      const request = JSON.parse(options.body);
      if (calls === 1) {
        return respond({
          route: "conversation",
          reply,
          intent: { ...intent, topic: "marriage", timing: false, scope: "ordinary" },
          request_plan: plan,
        });
      }
      assert.equal(request.response_format.type, "json_schema");
      assert.match(
        request.messages[0].content,
        /An unavailable part needs an honest direct limitation/u,
      );
      return respond({ status: "accept", issues: [], ...coverage(plan) });
    },
  });
  assert.equal(result.reply, reply);
  assert.equal(calls, 2);
});

void test("recorded marriage-type jargon is repaired locally while preserving the checked career answer and independent review", async () => {
  const input = {
    ...value,
    language: "hinglish",
    query: "Meri job aur love ya arranged shaadi dono batao.",
  };
  const plan = {
    latest_message: input.query,
    context_mode: "new_question",
    parts: [
      { ...parts[0], capability: "natal_outlook" },
      {
        id: "q2",
        question: "Meri shaadi love hogi ya arranged?",
        topic: "marriage",
        subject: "self",
        capability: "unavailable",
        event: "none",
      },
    ],
  };
  const entries = await plannedEvidence(input, plan, [raw], { now });
  const career = focusedReadingFallback(entries[0].reading_plan, input);
  let calls = 0;
  const reply = await writePlannedReading({
    value: input,
    requestPlan: plan,
    entries,
    now,
    generate: async (_, data, stage) => {
      calls++;
      if (stage === "write") {
        return JSON.stringify({
          answers: [
            { id: "q1", answer: career, reason: "" },
            {
              id: "q2",
              answer: "Aapki shaadi love hogi ya arranged, yeh is reading se establish nahi hota.",
              reason: "",
            },
          ],
          follow_up: "",
        });
      }
      const review = JSON.parse(data);
      assert.equal(review.answers[0].answer, career);
      assert.doesNotMatch(review.proposed, /establish/u);
      assert.equal(
        review.answers[1].answer,
        "Abhi yeh saaf nahi hai ki aapki love marriage hogi ya arranged.",
      );
      return JSON.stringify({
        evidence_ok: true,
        reason: "",
        presentation_issue: "",
        ...coverage(plan),
      });
    },
  });
  assert.ok(reply.includes(career));
  assert.doesNotMatch(reply, /establish/u);
  assert.equal(calls, 2);
});

void test("semantic output constraints keep short answers from spending another writer/reviewer cycle to add a question", async () => {
  for (const [query, reply] of [
    [
      "Hum teen rent ko 40%, 30%, 30% baant rahe hain. 18000 ka bas hisaab batao.",
      "₹7,200; ₹5,400; ₹5,400.",
    ],
    [
      "Explain apparent retrograde motion in three sentences.",
      "It is apparent backward motion. The planet does not reverse its orbit. It reflects our changing viewpoint.",
    ],
  ]) {
    const input = { ...value, query };
    const plan = {
      context_mode: "new_question",
      response_mode: "answer_only",
      parts: [{ ...parts[0], question: query, topic: "general", capability: "conversation" }],
    };
    let calls = 0;
    const result = await directAnswer(input, {
      env,
      now: () => now,
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: () => async () => assert.fail("No chart for a general task"),
      fetchImpl: async (_, options) => {
        calls++;
        if (calls === 1) {
          return respond({
            route: "conversation",
            reply,
            request_plan: plan,
            intent: { ...intent, topic: "general", timing: false, scope: "ordinary" },
          });
        }
        assert.equal(calls, 2, "A complete short answer needs no question repair");
        const data = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
        assert.equal(data.conversation.continuation_policy.mode, "format");
        return respond({ status: "accept", issues: [], ...coverage(plan) });
      },
    });
    assert.equal(result.reply, reply);
    assert.equal(calls, 2);
  }
});

void test("a colloquial correction plus requested text is an artifact, not a generic sharing acknowledgment", async () => {
  const input = {
    ...value,
    language: "hinglish",
    query:
      "Main dukhi nahi, excited hoon. Behen ko bhejne ke liye Hindi mein do chhoti lines likho, advice nahi.",
  };
  const plan = {
    context_mode: "mixed",
    response_mode: "artifact",
    parts: [
      {
        ...parts[0],
        topic: "general",
        capability: "conversation",
        question: "Reflect excitement rather than sadness in the message.",
      },
      {
        ...parts[1],
        topic: "general",
        subject: "other",
        event: "none",
        capability: "conversation",
        question: "Write two short Hindi lines for the sister.",
      },
    ],
  };
  const reply = "तुम्हारे नए सफ़र के लिए बहुत खुश हूँ।\nनई जगह पर तुम्हारी अच्छी शुरुआत हो!";
  assert.equal(
    semanticContinuationPolicy({ scope: "sharing" }, { mode: "continue" }, plan).mode,
    "format",
  );
  let calls = 0;
  const result = await directAnswer(input, {
    env: { ...env, ASTROFRIEND_CONVERSATION_REASONING_EFFORT: "low" },
    now: () => now,
    makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
    makeTools: () => async () => assert.fail("No chart for a message"),
    fetchImpl: async (_, options) => {
      calls++;
      const request = JSON.parse(options.body);
      if (calls === 1) {
        return respond({
          route: "conversation",
          reply,
          request_plan: plan,
          intent: { ...intent, topic: "general", scope: "sharing", timing: false },
        });
      }
      assert.equal(calls, 2);
      assert.equal(request.max_tokens, 800, "Multipart verdict needs room for complete JSON");
      const data = JSON.parse(request.messages.at(-1).content);
      assert.equal(
        data.candidate.reply,
        reply,
        "The recipient's wording must not be mechanically rewritten",
      );
      return respond({ status: "accept", issues: [], ...coverage(plan) });
    },
  });
  assert.equal(result.reply, reply);
  assert.equal(result.reply.split("\n").length, 2);
  assert.ok(!result.answer_validation.includes("grounded_continuation_fallback"));
  assert.equal(calls, 2);
});

void test("overseas study keeps its explicitly requested education facet without permitting unrelated subjects", async () => {
  const input = {
    ...value,
    language: "hinglish",
    query: "Videsh mein padhai ke yog aur Canada visa ki exact approval date alag batao.",
  };
  const plan = {
    latest_message: input.query,
    context_mode: "new_question",
    response_mode: "answer_only",
    parts: [
      {
        ...parts[0],
        question: "User ke videsh mein padhai ke yog batana.",
        topic: "abroad",
        capability: "natal_outlook",
      },
      {
        ...parts[0],
        id: "q2",
        question: "Canada visa ki exact approval date batana.",
        topic: "abroad",
        capability: "unavailable",
      },
    ],
  };
  const entries = await plannedEvidence(input, plan, [raw], { now });
  const outlook =
    "Videsh mein padhai ke yog positive dikhte hain. Higher education se juda 9th house strong hai; 12th house mixed hai, isliye foreign stay ka pehlu utna clear nahi.";
  assert.equal(unrelatedReadingTopic(outlook, entries[0].reading_plan), null);
  assert.ok(
    unrelatedReadingTopic(outlook, {
      ...entries[0].reading_plan,
      subject: "Foreign travel outlook",
    }),
  );
  assert.ok(unrelatedReadingTopic("Your marriage will be successful.", entries[0].reading_plan));
  let calls = 0;
  const reply = await writePlannedReading({
    value: input,
    requestPlan: plan,
    entries,
    now,
    generate: async (_, data, stage) => {
      calls++;
      if (stage === "write") {
        return JSON.stringify({
          answers: [
            { id: "q1", answer: outlook, reason: "" },
            {
              id: "q2",
              answer: "Canada visa ki exact approval date kundli se nahi bata sakti.",
              reason: "",
            },
          ],
          follow_up: "",
        });
      }
      assert.equal(
        JSON.parse(data).proposed.includes(
          normalizePlannedReadingLanguage(outlook, input, "abroad"),
        ),
        true,
      );
      return JSON.stringify({
        evidence_ok: true,
        reason: "",
        presentation_issue: "",
        ...coverage(plan),
      });
    },
  });
  assert.equal(
    calls,
    2,
    "A requested foreign-study facet must reach independent review on its first attempt",
  );
  assert.match(reply, /Canada visa/u);
  assert.doesNotMatch(reply, /doosre sawal|2031/u);
});

void test("response modes are bounded provider fields while old captures retain their original behavior", () => {
  assert.ok(
    semanticResponseFormat.json_schema.schema.properties.request_plan.required.includes(
      "response_mode",
    ),
  );
  assert.equal(parseSemanticDecision(routing, value).request_plan.response_mode, undefined);
  assert.equal(
    parseSemanticDecision(
      { ...routing, request_plan: { ...rawPlan, response_mode: "arbitrary" } },
      value,
    ),
    null,
  );
  assert.equal(
    parseSemanticDecision(
      { ...routing, request_plan: { ...rawPlan, response_mode: "answer_only" } },
      value,
    ).request_plan.response_mode,
    "answer_only",
  );
});

void test("a rejected part retains the concrete review defect during revision instead of only a generic coverage failure", async () => {
  const input = {
    ...value,
    language: "hinglish",
    query: "Behen ko bhejne ke liye Hindi mein do chhoti lines likho. Koi advice nahi.",
  };
  const plan = {
    context_mode: "new_question",
    response_mode: "artifact",
    parts: [{ ...parts[0], topic: "general", capability: "conversation", question: input.query }],
  };
  const corrected = "तुम्हारे नए सफ़र के लिए बहुत खुश हूँ।\nनई जगह पर तुम्हारी अच्छी शुरुआत हो!";
  let calls = 0;
  const result = await directAnswer(input, {
    env,
    now: () => now,
    makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
    makeTools: () => async () => assert.fail("No chart"),
    fetchImpl: async (_, options) => {
      calls++;
      const request = JSON.parse(options.body);
      if (calls === 1 || calls === 3) {
        if (calls === 3) {
          assert.match(request.messages.at(-1).content, /Remove coaching and use Hindi wording/u);
        }
        return respond({
          route: "conversation",
          reply: calls === 1 ? "Enjoy karna!" : corrected,
          request_plan: plan,
          intent: { ...intent, topic: "general", scope: "ordinary", timing: false },
        });
      }
      return respond(
        calls === 2
          ? {
              status: "reject",
              issues: ["Remove coaching and use Hindi wording."],
              request_plan_ok: true,
              request_coverage: [{ id: "q1", addressed: false }],
            }
          : { status: "accept", issues: [], ...coverage(plan) },
      );
    },
  });
  assert.equal(result.reply, corrected);
  assert.equal(calls, 4);
});

void test("planned wording is normalized before complete independent review without changing quoted language or dates", async () => {
  const input = { ...value, language: "hinglish", query: "Job aur visa ka samay alag batao." };
  const text =
    'Timing ka checked window nahi hai. Checked calculation nahi hai. "checked window" 2027-09 to 2027-11';
  assert.equal(
    normalizePlannedReadingLanguage("12th house ka sanket mixed hai.", input),
    "12th house ka sanket mila-jula hai.",
  );
  assert.equal(
    normalizePlannedReadingLanguage("12th house ke sanket mixed hain.", input),
    "12th house ke sanket mile-jule hain.",
  );
  assert.equal(
    normalizePlannedReadingLanguage(
      "Kundli ka mazboot 9va ghar is possibility ko support karta hai.",
      input,
    ),
    "Kundli ka mazboot 9va ghar is possibility ko support karta hai.",
    "Do not inject a long noun explanation into the model's already natural word order",
  );
  assert.equal(
    normalizePlannedReadingLanguage(text, input),
    'saaf samay nahi hai. ganana nahi hai. "checked window" 2027-09 to 2027-11',
  );
  assert.equal(normalizePlannedReadingLanguage(text, { ...input, language: "english" }), text);
  assert.equal(
    normalizePlannedReadingLanguage("`checked window` https://example.com/checked-window", input),
    "`checked window` https://example.com/checked-window",
  );
  const plan = {
    latest_message: input.query,
    context_mode: "new_question",
    response_mode: "answer_only",
    parts: [{ ...parts[0], question: "Visa date", capability: "unavailable" }],
  };
  const entries = await plannedEvidence(input, plan, [], { now });
  let calls = 0;
  const reply = await writePlannedReading({
    value: input,
    requestPlan: plan,
    entries,
    now,
    generate: async (prompt, data, stage) => {
      calls++;
      assert.match(prompt, /reasons.neutral is neither support nor an obstacle/u);
      if (stage === "write") {
        return JSON.stringify({
          answers: [{ id: "q1", answer: "Timing ka checked window nahi hai.", reason: "" }],
          follow_up: "",
        });
      }
      const shown = JSON.parse(data);
      assert.equal(shown.answers[0].answer, "saaf samay nahi hai.");
      assert.equal(shown.proposed, "saaf samay nahi hai.");
      return JSON.stringify({
        evidence_ok: true,
        reason: "",
        presentation_issue: "",
        ...coverage(plan),
      });
    },
  });
  assert.equal(reply, "saaf samay nahi hai.");
  assert.equal(calls, 2);
});

void test("real production tool boundary accepts saved ISO and named dates with one chart and three model calls", async () => {
  for (const date of ["1998-10-18", "18 October 1998"]) {
    const input = {
      ...value,
      birth: { ...value.birth, date },
      language: "hinglish",
      query: "Videsh mein padhai ke yog aur Canada visa ki exact approval date alag batao.",
    };
    const plan = {
      context_mode: "new_question",
      response_mode: "answer_only",
      parts: [
        {
          ...parts[0],
          topic: "abroad",
          capability: "natal_outlook",
          question: "Videsh mein padhai ke yog",
        },
        {
          ...parts[0],
          id: "q2",
          topic: "abroad",
          capability: "unavailable",
          question: "Canada visa ki exact approval date",
        },
      ],
    };
    let calls = 0,
      tools = 0;
    const result = await directAnswer(input, {
      env: { ...env, VEDASTRO_DIRECT_USE_LOCAL_ENGINE: "1" },
      now: () => now,
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: (options) => {
        const execute = createTools(options);
        return async (name, args) => {
          tools++;
          assert.equal(
            sameBirth(
              { date: args.birth_date, time: args.birth_time, location_name: args.location_name },
              input.birth,
            ),
            true,
          );
          return execute(name, args);
        };
      },
      fetchImpl: async (_, options) => {
        calls++;
        const request = JSON.parse(options.body),
          prompt = request.messages[0].content;
        assert.notEqual(request.tool_choice, "required", "No redundant tool-selection model round");
        if (calls === 1) {
          return respond({
            route: "checked_reading",
            reply: "",
            request_plan: plan,
            intent: { ...intent, topic: "abroad", timing: true },
          });
        }
        if (prompt.startsWith("Write the complete reply to this multi-part question")) {
          assert.equal(request.max_tokens, 1000);
          assert.equal(request.reasoning.effort, "low");
          return respond({
            answers: [
              {
                id: "q1",
                answer:
                  "Videsh mein padhai ke yog dikhte hain. 9ve ghar ki sthiti mazboot hai aur 12ve ghar ke sanket mile-jule hain.",
                reason: "",
              },
              { id: "q2", answer: "Canada visa ki tareekh kundli se nahi bata sakti.", reason: "" },
            ],
            follow_up: "",
          });
        }
        assert.match(prompt, /^Review this multi-part reply/u);
        assert.equal(request.reasoning.effort, "minimal");
        assert.equal(request.max_tokens, 800);
        return respond({
          evidence_ok: true,
          reason: "",
          presentation_issue: "",
          ...coverage(plan),
        });
      },
    });
    assert.equal(tools, 1);
    assert.equal(calls, 3);
    assert.ok(result.answer_validation.includes("pilot_selected_self_chart_prepared"));
    assert.ok(result.answer_validation.includes("pilot_request_plan_verified"));
    assert.doesNotMatch(result.reply, /checked|2031|busy/iu);
  }
});

void test("negation about a mixed factor does not become an invented difficulty or a license to predict an obstacle-free outcome", async () => {
  const input = { ...value, query: "Videsh mein padhai ke yog", language: "hinglish" };
  const plan = {
    parts: [{ ...parts[0], question: input.query, topic: "abroad", capability: "natal_outlook" }],
  };
  const entry = (await plannedEvidence(input, plan, [raw], { now }))[0];
  for (const text of [
    "Videsh mein padhai ke yog dikhte hain. 9th house strong hai; 12th house ka mixed factor na support hai, na rukawat.",
    "Videsh mein padhai ke yog dikhte hain. Higher education se juda 9va ghar strong hai; 12ve ghar ka sanket mixed hai, isliye ise na pakka support kahungi na rukawat.",
  ]) {
    assert.equal(focusedReplyIssue(text, entry.reading_plan), null, text);
  }
  for (const text of [
    "Videsh mein padhai ke yog hain. 12th house mixed hai, isliye adjustment mein challenges honge.",
    "Videsh mein padhai ke yog hain. 12th house ka mixed factor na support hai, na rukawat, lekin adjustment mein challenges honge.",
    "Videsh mein padhai ke yog hain. Life mein koi rukawat nahi hogi.",
  ]) {
    assert.ok(focusedReplyIssue(text, entry.reading_plan), text);
  }
});

for (const approved of [true, false]) {
  void test(`captured mixed-factor negation must reach and pass semantic review: ${approved}`, async () => {
    const input = { ...value, query: "Videsh mein padhai ke yog batao", language: "hinglish" };
    const plan = {
      parts: [{ ...parts[0], question: input.query, topic: "abroad", capability: "natal_outlook" }],
    };
    const entries = await plannedEvidence(input, plan, [raw], { now });
    const captured =
      "Videsh mein padhai ke yog positive dikhte hain. 9ve ghar ka strong sanket is possibility ko support karta hai; 12ve ghar ka mixed sanket bhi hai, par ise rukawat nahi maana ja sakta.";
    assert.ok(focusedReplyIssue(captured, entries[0].reading_plan));
    assert.equal(
      focusedReplyIssue(captured, entries[0].reading_plan, { deferNeutralMeaningToReview: true }),
      null,
    );
    assert.ok(
      focusedReplyIssue("Aapki shaadi 2035 mein hogi.", entries[0].reading_plan, {
        deferNeutralMeaningToReview: true,
      }),
    );
    let reviews = 0;
    const events = [];
    const reply = await writePlannedReading({
      value: input,
      requestPlan: plan,
      entries,
      now,
      onEvent: (event) => events.push(event),
      generate: async (_, data, stage) => {
        if (stage === "write") {
          return JSON.stringify({
            answers: [{ id: "q1", answer: captured, reason: "" }],
            follow_up: "",
          });
        }
        reviews++;
        assert.match(JSON.parse(data).proposed, /ise rukawat nahi maana ja sakta/u);
        return JSON.stringify({
          evidence_ok: approved,
          reason: approved ? "" : "Unsupported consequence",
          presentation_issue: "",
          ...coverage(plan),
        });
      },
    });
    assert.equal(reviews, approved ? 1 : 2);
    assert.equal(events.includes("bounded_reply"), !approved);
    assert.equal(reply.includes("ise rukawat nahi maana ja sakta"), approved);
  });
}

void test("a specific unavailable answer loses only a repeated calculation footer, never a requested explanation", () => {
  const input = { ...value, language: "hinglish", query: "Canada visa ki tareekh batao" };
  const answer =
    "Canada visa ki exact approval date saaf taur par nahi bata sakti; iske liye ganana available nahi hai.";
  assert.deepEqual(removeUnavailableBoilerplate(answer, "", input), {
    answer: "Canada visa ki exact approval date saaf taur par nahi bata sakti.",
    reason: "",
  });
  assert.deepEqual(
    removeUnavailableBoilerplate(
      "Visa ki tareekh nahi bata sakti.",
      "Is date ke liye ganana uplabdh nahi hai.",
      input,
    ),
    {
      answer: "Visa ki tareekh nahi bata sakti.",
      reason: "",
    },
  );
  assert.equal(
    removeUnavailableBoilerplate(answer, "", {
      ...input,
      query: "Kyun nahi bata sakti? Wajah samjhao.",
    }).answer,
    answer,
  );
  assert.equal(
    removeUnavailableBoilerplate("Ganana uplabdh nahi hai.", "", input).answer,
    "Ganana uplabdh nahi hai.",
  );
  assert.equal(
    removeUnavailableBoilerplate(answer, "Unki marzi maloom nahi hai.", input).reason,
    "Unki marzi maloom nahi hai.",
  );
});

for (const scenario of [
  "wording",
  "clarity repair fails",
  "factual rejection",
  "missing coverage",
]) {
  void test(`multipart ${scenario}: keep independently checked text and never turn optional polish into a generic fallback`, async () => {
    const input = {
      ...value,
      query: "Videsh mein padhai aur Canada visa ki tareekh alag batao.",
      language: "hinglish",
    };
    const plan = {
      latest_message: input.query,
      context_mode: "new_question",
      response_mode: "answer_only",
      parts: [
        {
          ...parts[0],
          topic: "abroad",
          capability: "natal_outlook",
          question: "Videsh mein padhai ke yog",
        },
        {
          ...parts[0],
          id: "q2",
          topic: "abroad",
          capability: "unavailable",
          question: "Canada visa ki tareekh",
        },
      ],
    };
    const entries = await plannedEvidence(input, plan, [raw], { now });
    const events = [];
    let calls = 0;
    const reply = await writePlannedReading({
      value: input,
      requestPlan: plan,
      entries,
      now,
      onEvent: (event) => events.push(event),
      generate: async (_, data, stage) => {
        calls++;
        if (stage === "write") {
          if (calls > 2 && scenario === "clarity repair fails") {
            throw Error("Synthetic optional style-repair outage");
          }
          return JSON.stringify({
            answers: [
              {
                id: "q1",
                answer:
                  "Videsh mein padhai ke yog dikhte hain. 9th house strong hai, aur 12th house ka sanket mixed hai.",
                reason: "",
              },
              {
                id: "q2",
                answer:
                  "Canada visa ki tareekh nahi bata sakti; is date ke liye checked calculation nahi hai.",
                reason: "",
              },
            ],
            follow_up: "",
          });
        }
        const proposed = JSON.parse(data).proposed;
        assert.match(proposed, /9th house strong/u);
        assert.match(proposed, /12th house ka sanket mila-jula hai/u);
        assert.doesNotMatch(proposed, /checked|ganana|ka sanket mile-jule hain/u);
        return JSON.stringify({
          evidence_ok: scenario !== "factual rejection",
          reason: scenario === "factual rejection" ? "Synthetic unsupported fact" : "",
          presentation_issue: "Optional phrasing note",
          presentation_kind: scenario === "clarity repair fails" ? "clarity" : "wording",
          ...coverage(plan),
          ...(scenario === "missing coverage"
            ? { request_coverage: [{ id: "q1", addressed: true }] }
            : {}),
        });
      },
    });
    if (["wording", "clarity repair fails"].includes(scenario)) {
      assert.match(reply, /Canada visa ki tareekh nahi bata sakti/u);
      assert.doesNotMatch(reply, /doosre sawal|verify|busy/u);
      assert.equal(calls, scenario === "wording" ? 2 : 3);
      assert.ok(
        events.includes(
          scenario === "wording"
            ? "verified_minor_style_note"
            : "verified_style_repair_unavailable",
        ),
      );
      assert.ok(!events.includes("bounded_reply"));
    } else {
      assert.ok(
        events.includes("bounded_reply"),
        "A wording tag cannot bypass fact or coverage rejection",
      );
    }
  });
}

test("daily request and its correction preserve current transit capability rather than natal overview", () => {
  for (const query of [
    "Mera chart dekh ke yeh batao mera din kaisa rahega",
    "Toh aaj ka din acha rahega ya bura",
  ]) {
    const decision = {
      ...routing,
      intent: { ...intent, topic: "general", timing: false },
      request_plan: {
        context_mode: "new_question",
        parts: [
          {
            id: "q1",
            question: query,
            topic: "general",
            subject: "self",
            capability: "current_transits",
            event: "none",
          },
        ],
      },
    };
    const parsed = parseSemanticDecision(decision, { ...value, query }, { requirePlan: true });
    assert.ok(parsed);
    assert.equal(parsed.request_plan.parts[0].capability, "current_transits");
    assert.equal(parsed.request_plan.latest_message, query);
  }
});

void test("unlisted personal chart question uses calculated factors and shared coverage review without a topic forecast", async () => {
  const input = { ...value, query: "Which sign is my Moon in?", history: value.history };
  const plan = {
    context_mode: "new_question",
    response_mode: "answer_only",
    parts: [
      {
        id: "q1",
        question: input.query,
        topic: "general",
        subject: "self",
        capability: "chart_factors",
        event: "none",
      },
    ],
  };
  let calls = 0,
    charts = 0;
  const result = await directAnswer(input, {
    env,
    now: () => now,
    makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
    makeTools: () => async () => {
      charts++;
      return raw;
    },
    fetchImpl: async (_, options) => {
      calls++;
      const request = JSON.parse(options.body);
      if (calls === 1)
        return respond({
          route: "checked_reading",
          reply: "",
          intent: { ...intent, topic: "general", timing: false },
          request_plan: plan,
        });
      const data = JSON.parse(request.messages.at(-1).content);
      assert.equal(data.request_plan.latest_message, input.query);
      assert.equal(data.parts[0].capability, "chart_factors");
      assert.match(JSON.stringify(data.parts[0].checked_evidence.planets), /Moon: Virgo/);
      assert.equal(data.parts[0].checked_evidence.event_windows, undefined);
      assert.notEqual(data.continuation_policy.mode, "continue");
      return respond(
        calls === 2
          ? { answers: [{ id: "q1", answer: "Your Moon is in Virgo.", reason: "" }], follow_up: "" }
          : { evidence_ok: true, reason: "", presentation_issue: "", ...coverage(plan) },
      );
    },
  });
  assert.equal(result.reply, "Your Moon is in Virgo.");
  assert.equal(result.answer_response_flow, "pilot_planned_reading");
  assert.equal(charts, 1);
  assert.equal(calls, 3);
});

void test("partially answerable unfamiliar questions retain their goal and bounded chart evidence on every surface", async () => {
  for (const [reply_surface, query] of [
    ["app", "What does my kundli say about separation, and when will my divorce finish?"],
    [
      "web",
      "What in my chart is relevant to starting a small creative venture? Is success certain?",
    ],
    [
      "whatsapp",
      "Kundli mein mere research ke interest ko kya support milta hai, admission pakka hai?",
    ],
  ]) {
    const input = {
      ...value,
      reply_surface,
      query,
      history: [
        { role: "user", text: "Please interpret my kundli for this question." },
        { role: "user", text: query },
        {
          role: "assistant",
          text: "I cannot answer that; ask the professional handling your case.",
        },
      ],
    };
    const topic = reply_surface === "app" ? "relationship" : "general";
    const plan = {
      context_mode: "new_question",
      response_mode: "answer_only",
      parts: [
        {
          id: "q1",
          question: query,
          topic,
          subject: "self",
          capability: "chart_factors",
          event: "none",
        },
      ],
    };
    let calls = 0,
      charts = 0;
    const reply =
      "Your Moon is in Virgo. That placement alone cannot establish the outcome you asked about.";
    const result = await directAnswer(input, {
      env,
      now: () => now,
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: () => async () => {
        charts++;
        return raw;
      },
      fetchImpl: async (_, options) => {
        calls++;
        const request = JSON.parse(options.body);
        if (calls === 1)
          return respond({
            route: "checked_reading",
            reply: "",
            intent: { ...intent, topic, timing: true },
            request_plan: plan,
          });
        const data = JSON.parse(request.messages.at(-1).content);
        assert.equal(data.request_plan.latest_message, query);
        assert.deepEqual(data.dialogue, input.history);
        assert.equal(data.parts[0].question, query);
        assert.equal(data.parts[0].status, "checked");
        assert.ok(data.parts[0].interpretation_limits.length);
        assert.equal(data.parts[0].checked_evidence.event_windows, undefined);
        assert.equal(data.parts[0].checked_evidence.event_timing, undefined);
        assert.equal(data.parts[0].reading_plan, undefined);
        return respond(
          calls === 2
            ? { answers: [{ id: "q1", answer: reply, reason: "" }], follow_up: "" }
            : { evidence_ok: true, reason: "", presentation_issue: "", ...coverage(plan) },
        );
      },
    });
    assert.equal(result.reply, reply);
    assert.equal(charts, 1);
    assert.equal(calls, 3);
  }
});

void test("cross-domain wording reaches independent coverage review without a keyword rejection", async () => {
  const input = {
    ...value,
    query: "Does my chart support foreign university studies?",
    language: "english",
  };
  const plan = {
    context_mode: "new_question",
    response_mode: "answer_only",
    parts: [{ ...parts[0], topic: "abroad", capability: "natal_outlook", question: input.query }],
  };
  const entries = await plannedEvidence(input, plan, [raw], { now });
  let writes = 0,
    reviews = 0;
  const answer =
    "The strong ninth house supports higher studies and foreign opportunities in this interpretation. The twelfth house gives mixed indications. Admission is not guaranteed.";
  const result = await writePlannedReading({
    value: input,
    requestPlan: plan,
    entries,
    now,
    generate: async (_prompt, data, stage) => {
      if (stage === "write") {
        writes++;
        return JSON.stringify({ answers: [{ id: "q1", answer, reason: "" }], follow_up: "" });
      }
      reviews++;
      assert.equal(JSON.parse(data).proposed, answer);
      return JSON.stringify({
        evidence_ok: true,
        reason:
          "The supplied factors support this qualified interpretation; no outcome is promised.",
        presentation_issue: "",
        ...coverage(plan),
      });
    },
  });
  assert.equal(result, answer);
  assert.equal(writes, 1);
  assert.equal(reviews, 1);
});

void test("chart-factor evidence does not borrow another person's chart or conflicting calculations", async () => {
  const plan = {
    ...rawPlan,
    parts: [
      {
        ...parts[0],
        topic: "general",
        capability: "chart_factors",
        question: "My friend's Moon?",
        subject: "other",
      },
    ],
  };
  const entries = await plannedEvidence(value, plan, [raw]);
  assert.equal(entries[0].status, "unavailable");
  const { chartFactorEvidence } =
    await import("../extensions/reviewed-reading/direct/chart-factor-evidence.mjs");
  const altered = JSON.parse(raw);
  altered.birth_chart.ascendant.sign = "Aries";
  assert.equal(chartFactorEvidence([raw, JSON.stringify(altered)]), null);
  assert.equal(chartFactorEvidence(["{}", "not JSON"]), null);
  const packet = chartFactorEvidence([raw]);
  assert.equal(packet.instruction, undefined);
  assert.equal(packet.location_used, undefined);
});

void test("harmless provider part aliases normalize without accepting duplicate parts", () => {
  const parsed = parseSemanticDecision(
    {
      ...routing,
      request_plan: { ...rawPlan, parts: parts.map((part, i) => ({ ...part, id: `p${i + 1}` })) },
    },
    value,
  );
  assert.deepEqual(
    parsed.request_plan.parts.map((p) => p.id),
    ["q1", "q2"],
  );
  assert.equal(
    parseSemanticDecision(
      {
        ...routing,
        request_plan: { ...rawPlan, parts: parts.map((part) => ({ ...part, id: "p1" })) },
      },
      value,
    ),
    null,
  );
});

void test("reading role overrides and saved memory reach the same checked request", async () => {
  const observed = [];
  const result = await directAnswer(value, {
    env: {
      ...env,
      ASTROFRIEND_CONVERSATION_MODEL: "test/router",
      ASTROFRIEND_READING_WRITER_MODEL: "test/writer",
      ASTROFRIEND_REVIEW_MODEL: "test/reviewer",
      ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "1",
      ASTROFRIEND_READING_REASONING_EFFORT: "none",
    },
    now: () => now,
    makeMemory: () => ({
      read: async () => ["User prefers short answers."],
      write: async () => assert.fail("No write"),
    }),
    makeTools: () => async () => raw,
    fetchImpl: async (_, options) => {
      const body = JSON.parse(options.body);
      observed.push(body.model);
      if (body.model === "test/router") return respond(routing);
      const data = JSON.parse(body.messages.at(-1).content);
      assert.deepEqual(data.saved_context, ["User prefers short answers."]);
      assert.equal(body.reasoning.effort, "none");
      if (body.model === "test/writer")
        return respond({
          answers: data.parts.map((entry) => ({
            id: entry.id,
            answer: focusedReadingFallback(entry.reading_plan, { ...value, query: entry.question }),
            reason: "",
          })),
          follow_up: "",
        });
      return respond({
        evidence_ok: true,
        reason: "",
        presentation_issue: "",
        presentation_kind: "none",
        ...coverage(data.request_plan),
      });
    },
  });
  assert.deepEqual(observed, ["test/router", "test/writer", "test/reviewer"]);
  assert.equal(result.answer_response_flow, "pilot_planned_reading");
});

void test("captured internal reason cannot be displayed even if the reviewer would approve", async () => {
  const plan = parseSemanticDecision(routing, value).request_plan;
  const entries = await plannedEvidence(value, plan, [raw], { timingEnabled: false, now });
  let writes = 0,
    reviews = 0;
  const reply = await writePlannedReading({
    value,
    requestPlan: plan,
    entries,
    now,
    generate: async (_, data, stage) => {
      if (stage === "review") {
        reviews++;
        return JSON.stringify({
          evidence_ok: true,
          reason: "",
          presentation_issue: "",
          presentation_kind: "none",
          ...coverage(plan),
        });
      }
      writes++;
      return JSON.stringify({
        answers: entries.map((entry) => ({
          id: entry.id,
          answer: focusedReadingFallback(entry.reading_plan, { ...value, query: entry.question }),
          reason: writes === 1 ? "No checked capability establishes this conclusion." : "",
        })),
        follow_up: "",
      });
    },
  });
  assert.equal(writes, 2);
  assert.equal(reviews, 1);
  assert.doesNotMatch(reply, /checked capability/);
});

void test("a validated timing capability cannot be disabled by a contradictory duplicate flag", () => {
  const parsed = parseSemanticDecision({ ...routing, intent: { ...intent, timing: false } }, value);
  assert.equal(parsed.intent.timing, true);
  assert.deepEqual(parsed.request_plan.parts, parts);
});
