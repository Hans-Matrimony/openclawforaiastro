import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { calculateEventTiming } from "../extensions/reviewed-reading/direct/assets/dev-v2/event-timing.mjs";
import {
  shodasamsaSign,
  vehicleDivisionalChart,
} from "../extensions/reviewed-reading/direct/assets/dev-v2/vehicle-timing.mjs";
import { projectedTiming } from "../extensions/reviewed-reading/direct/event-window-evidence.mjs";
import { focusedReadingFallback } from "../extensions/reviewed-reading/direct/focused-reading-delivery.mjs";
import { unrelatedReadingTopic } from "../extensions/reviewed-reading/direct/reading-topic-guard.mjs";
import { parseSemanticDecision } from "../extensions/reviewed-reading/direct/semantic-routing.mjs";

test("fourth-house vehicle evidence is not mistaken for a home purchase", () => {
  for (const reply of [
    "Gaadi se juda chautha ghar strong hai.",
    "Gaadi se jude chauthe ghar ki sthiti mazboot hai.",
    "गाड़ी से जुड़ा चौथा घर मजबूत है।",
  ])
    assert.equal(unrelatedReadingTopic(reply, { topic: "vehicle" }), null);
  assert.match(
    unrelatedReadingTopic("Your home purchase will happen in 2027.", { topic: "vehicle" }),
    /unrelated property/,
  );
});

const now = new Date("2026-11-30T06:00:00Z");
const chart = () =>
  JSON.parse(
    get_horoscope_predictions({
      birth_date: "15/8/1990",
      birth_time: "09:20",
      location_name: "Delhi, India",
    }).content[0].text,
  );
const decision = (query) => ({
  route: "checked_reading",
  reply: "",
  intent: {
    topic: "vehicle",
    subject: "self",
    scope: "natal",
    timing: true,
    history_index: -1,
    property_event: "none",
    profile_fields: [],
    response_language: "english",
  },
  request_plan: {
    context_mode: "new_question",
    response_mode: "open",
    parts: [
      {
        id: "q1",
        question: query,
        topic: "vehicle",
        subject: "self",
        capability: "event_timing",
        event: "purchase",
      },
    ],
  },
});
test("D16 matches published examples and sign/division boundaries", () => {
  assert.equal(shodasamsaSign(71), 1); // Mercury 11 Gemini -> Taurus, example 20
  assert.equal(shodasamsaSign(229), 2); // Jupiter 19 Scorpio -> Gemini
  assert.equal(shodasamsaSign(0), 0);
  assert.equal(shodasamsaSign(1.875), 1);
  assert.equal(shodasamsaSign(30), 4);
  assert.equal(shodasamsaSign(60), 8);
  for (const n of [-1, 360, NaN]) assert.throws(() => shodasamsaSign(n));
  assert.throws(
    () =>
      vehicleDivisionalChart({ chart: { ascendant: { longitude: 30 } }, ascendant: 1 }, () => 0),
    /boundary/,
  );
});
test("vehicle windows require their own D16 evidence and never accept a relabeled property window", () => {
  const row = chart(),
    timing = calculateEventTiming(row, { topic: "vehicle", asOf: now });
  assert.equal(timing.status, "estimated_windows");
  assert.equal(timing.windows[0].basis.vehicle.d16.method, "parasara-shodasamsa-v1");
  assert.equal(timing.windows[0].basis.property, undefined);
  assert.ok(projectedTiming({ event_timing: timing }, "vehicle").selected);
  const bad = structuredClone(timing);
  bad.windows[0].basis.property = bad.windows[0].basis.vehicle;
  for (const w of bad.windows) delete w.basis.vehicle;
  assert.equal(projectedTiming({ event_timing: bad }, "vehicle").selected, undefined);
  assert.equal(
    calculateEventTiming(row, { topic: "vehicle", vehicleEvent: "sale", asOf: now }).status,
    "unsupported_event",
  );
});
test("vehicle sale is not admitted as a purchase reading", () => {
  const value = { query: "When can I sell my car?", history: [] };
  const d = decision(value.query);
  d.request_plan.parts[0].event = "sale";
  assert.equal(parseSemanticDecision(JSON.stringify(d), value), null);
});
test("no vehicle window stays unknown rather than borrowing a different event or inventing a date", () => {
  const row = JSON.parse(
    get_horoscope_predictions({
      birth_date: "18/10/1998",
      birth_time: "06:35",
      location_name: "Jaipur, India",
    }).content[0].text,
  );
  const timing = calculateEventTiming(row, { topic: "vehicle", asOf: now });
  assert.equal(timing.status, "no_qualifying_window");
  assert.deepEqual(timing.windows, []);
  assert.equal(projectedTiming({ event_timing: timing }, "vehicle").selected, undefined);
  const wrong = calculateEventTiming(chart(), { topic: "marriage", asOf: now });
  assert.equal(projectedTiming({ event_timing: wrong }, "vehicle"), null);
  const conflicting = chart();
  conflicting.birth_chart.ascendant.longitude = 30;
  assert.equal(
    calculateEventTiming(conflicting, { topic: "vehicle", asOf: now }).status,
    "unavailable",
  );
});
for (const reply_surface of ["app", "web", "whatsapp"])
  test(`vehicle topic switch and year follow-up use checked evidence on ${reply_surface}`, async () => {
    const env = {
      OPENROUTER_API_KEY: "fixture",
      VEDASTRO_DIRECT_FLOW: "source",
      VEDASTRO_DIRECT_ENVIRONMENT: "development",
      VEDASTRO_DIRECT_REPLY_CACHE: "0",
      ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
      ASTROFRIEND_CONVERSATION_PROGRESS_USERS: "919000009997",
      ASTROFRIEND_CONVERSATION_PROGRESS_V2_ENABLED: "1",
      ASTROFRIEND_PILOT_TOPIC_PROMPTS: "1",
      ASTROFRIEND_PILOT_COHERENT_REPLIES: "1",
      ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
      ASTROFRIEND_PILOT_EVENT_TIMING_ENABLED: "1",
      ASTROFRIEND_PILOT_NATURAL_CONTINUATION_ENABLED: "1",
      ASTROFRIEND_PILOT_SEMANTIC_ROUTING_ENABLED: "1",
      ASTROFRIEND_CONVERSATION_MODEL: "fixture/router",
      ASTROFRIEND_PILOT_REQUEST_PLAN_REQUIRED: "1",
      ASTROFRIEND_REVIEWED_REPLIES_ALL_USERS: "1",
      ASTROFRIEND_DIRECT_MODE: "production",
      ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
    };
    for (const query of ["When can I buy my next car?", "Which year can I buy it?"]) {
      const input = {
        user_id: "919000009997",
        language: "english",
        user_gender: "male",
        reply_surface,
        birth: { date: "1990-08-15", time: "09:20", location_name: "Delhi, India" },
        query,
        history: [
          { role: "user", text: "When will I marry?" },
          { role: "assistant", text: "Earlier marriage discussion mentioned March 2031." },
          { role: "user", text: "When can I buy my next car?" },
        ],
      };
      let calls = 0;
      const result = await directAnswer(input, {
        env,
        now: () => now,
        makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
        makeTools: () => async () => JSON.stringify(chart()),
        fetchImpl: async (_, options) => {
          calls++;
          const req = JSON.parse(options.body);
          const prompt = req.messages[0].content;
          const respond = (data) =>
            Response.json({
              choices: [{ finish_reason: "stop", message: { content: JSON.stringify(data) } }],
            });
          if (prompt.startsWith("You interpret the latest utterance"))
            return respond(decision(query));
          const data = JSON.parse(req.messages.at(-1).content);
          assert.equal(data.reading_plan.topic, "vehicle");
          assert.equal(data.reading_plan.reasons.vehicle_basis.event, "vehicle_purchase");
          if (prompt.startsWith("Write the complete astrology reply")) {
            const body = focusedReadingFallback(data.reading_plan, input, {
              requireCompleteReasons: true,
            });
            assert.ok(body);
            return respond({
              answer: body.split("\n\n")[0],
              reason: body.split("\n\n").slice(1).join(" "),
              remedy: "",
              follow_up: "Are you considering a new or used car?",
            });
          }
          return respond({
            evidence_ok: true,
            reason: "",
            presentation_issue: "",
            presentation_kind: "none",
            request_plan_ok: true,
            request_coverage: [{ id: "q1", addressed: true }],
          });
        },
      });
      assert.match(result.reply, /vehicle/);
      assert.doesNotMatch(result.reply, /2031|marriage|home ownership/);
      assert.equal(result.answer_routing.topic, "vehicle");
      assert.equal(calls, 3);
    }
  });
