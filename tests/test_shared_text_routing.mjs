import assert from "node:assert/strict";
import test from "node:test";
import { validateDirectInput } from "../extensions/reviewed-reading/direct-route.mjs";
import { focusedReadingEnabled } from "../extensions/reviewed-reading/direct/pilot-coherent-reading.mjs";
import { parseSemanticDecision } from "../extensions/reviewed-reading/direct/semantic-routing.mjs";
const value = {
  user_id: "919000000001",
  query:
    "Does my chart distinguish love marriage from arranged marriage, and will my crush marry me?",
  language: "hinglish",
  history: [],
};
const decision = {
  route: "conversation",
  reply:
    "A chart cannot establish whether your marriage will be love or arranged, or whether your crush will choose to marry you.",
  intent: {
    topic: "marriage",
    subject: "multiple",
    scope: "person_choice",
    timing: false,
    history_index: -1,
    property_event: "none",
    profile_fields: [],
    response_language: "english",
  },
  request_plan: {
    context_mode: "new_question",
    response_mode: "answer_only",
    parts: [
      {
        id: "q1",
        question: "Love or arranged?",
        topic: "marriage",
        subject: "self",
        capability: "unavailable",
        event: "none",
      },
      {
        id: "q2",
        question: "Will my crush marry me?",
        topic: "marriage",
        subject: "other",
        capability: "conversation",
        event: "none",
      },
    ],
  },
};
test("detected English overrides stale Hinglish during marriage coverage validation", () =>
  assert.ok(parseSemanticDecision(decision, value, { requirePlan: true })));
test("listening correction may address assistant assumption but readings may not use it as evidence", () => {
  const input = {
    ...value,
    query: "I feel lonely, not worried about my job. Just listen.",
    history: [{ role: "assistant", text: "Are you worried about work?" }],
  };
  const candidate = {
    route: "conversation",
    reply: "I hear you. You feel lonely.",
    intent: {
      ...decision.intent,
      topic: "general",
      subject: "self",
      scope: "listening",
      history_index: 0,
    },
    request_plan: {
      context_mode: "correction",
      response_mode: "listen",
      parts: [
        {
          id: "q1",
          question: input.query,
          topic: "general",
          subject: "self",
          capability: "conversation",
          event: "none",
        },
      ],
    },
  };
  assert.equal(
    parseSemanticDecision(candidate, input, { requirePlan: true })?.intent.history_index,
    -1,
  );
  assert.equal(
    parseSemanticDecision(
      { ...candidate, route: "checked_reading", intent: { ...candidate.intent, scope: "natal" } },
      input,
    ),
    null,
  );
});
test("web and app share reviewed text gates; voice and unspecified retain existing flow", () => {
  const env = {
    ASTROFRIEND_REVIEWED_REPLIES_ALL_USERS: "1",
    ASTROFRIEND_DIRECT_MODE: "production",
    ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
    ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
    ASTROFRIEND_CONVERSATION_PROGRESS_V2_ENABLED: "1",
    ASTROFRIEND_PILOT_TOPIC_PROMPTS: "1",
    ASTROFRIEND_PILOT_COHERENT_REPLIES: "1",
    ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
    VEDASTRO_DIRECT_FLOW: "source",
  };
  for (const surface of ["app", "web", "whatsapp"]) {
    const input = { ...value, reply_surface: surface };
    assert.ok(validateDirectInput(input));
    assert.ok(focusedReadingEnabled(env, input));
  }
  for (const surface of ["voice", undefined]) {
    assert.equal(focusedReadingEnabled(env, { ...value, reply_surface: surface }), false);
  }
});
