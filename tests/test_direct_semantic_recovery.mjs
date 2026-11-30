import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";

const value = {
  user_id: "919000000001",
  query: "Mtlv? Isko aasaan bhaasha mein samjhao.",
  language: "hinglish",
  reply_surface: "whatsapp",
  user_gender: "male",
  birth: { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" },
  history: [
    { role: "user", text: "Mere baare mein kundli se thoda sa batao." },
    {
      role: "assistant",
      text: "Career mein pragati ke saath rukawat ke sanket hain. Paise ke chart mein bachat ka sahara hai, lekin laabh mein deri ke sanket hain.",
    },
  ],
};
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
  ASTROFRIEND_PILOT_SEMANTIC_ROUTING_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_MODEL: "fixture/router",
  ASTROFRIEND_CONVERSATION_REVIEW_ENABLED: "1",
  ASTROFRIEND_PILOT_REQUEST_PLAN_REQUIRED: "1",
};
const valid = {
  route: "conversation",
  reply:
    "Mera matlab tha ki pichhle jawab mein kaam aur aamdani mein dheemi pragati ke sanket bataye the; yeh aapki abhi ki sthiti ka pakka daava nahi tha.",
  intent: {
    topic: "overview",
    subject: "self",
    scope: "explain_previous",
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
        question: "Explain the previous overview simply",
        topic: "overview",
        subject: "self",
        capability: "previous_reply",
        event: "none",
      },
    ],
  },
};
const invalid = { ...valid, request_plan: undefined };
const response = (content) =>
  Response.json({
    choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }],
  });
const noWrites = () => ({
  read: async () => [],
  write: async () => assert.fail("No memory writes"),
});

void test("specific-person scope repair receives its actual defect and preserves the useful reply", async () => {
  const input = {
    ...value,
    query:
      "Meri shaadi love hogi ya arranged? Kisi specific crush se pakki shaadi bol sakte ho kya?",
    history: [],
  };
  const draft = {
    route: "conversation",
    reply:
      "Abhi yeh saaf nahi hai ki shaadi love hogi ya arranged. Kisi specific crush se pakki shaadi bhi nahi keh sakti; yeh aap dono ki choice par depend karta hai.",
    intent: { ...valid.intent, topic: "marriage", subject: "multiple", scope: "ordinary" },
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
          question: "Will the specific crush marry me?",
          topic: "marriage",
          subject: "multiple",
          capability: "unavailable",
          event: "none",
        },
      ],
    },
  };
  let calls = 0;
  const result = await directAnswer(input, {
    env,
    makeMemory: noWrites,
    makeTools: () => async () => assert.fail("No chart for consent"),
    fetchImpl: async (_url, options) => {
      calls++;
      const request = JSON.parse(options.body);
      if (calls === 1) {
        return response(draft);
      }
      if (calls === 2) {
        assert.match(request.messages.at(-1).content, /Concrete defect:.*person_choice/u);
        return response({ ...draft, intent: { ...draft.intent, scope: "person_choice" } });
      }
      assert.equal(calls, 3);
      assert.match(request.messages[0].content, /^Review a conversational draft/u);
      return response({
        status: "accept",
        issues: [],
        request_plan_ok: true,
        request_coverage: [
          { id: "q1", addressed: true },
          { id: "q2", addressed: true },
        ],
      });
    },
  });
  assert.equal(result.reply, draft.reply);
  assert.equal(result.answer_routing.scope, "person_choice");
  assert.equal(calls, 3);
});

void test("strict semantic failures cannot escape to an unreviewed legacy answer", async () => {
  let calls = 0;
  await assert.rejects(
    directAnswer(value, {
      env,
      makeMemory: noWrites,
      makeTools: () => async () => assert.fail("No chart on a meaning request"),
      fetchImpl: async () => {
        calls++;
        assert.ok(calls <= 2, "No legacy writer after invalid routing");
        return response(invalid);
      },
    }),
    (error) => error.code === "conversation_review_failed",
  );
  assert.equal(calls, 2);
});

void test("a malformed routing draft is repaired in context then independently reviewed", async () => {
  let calls = 0;
  const result = await directAnswer(value, {
    env,
    makeMemory: noWrites,
    makeTools: () => async () => assert.fail("No new chart"),
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      calls++;
      if (calls === 1) {
        return response(invalid);
      }
      if (calls === 2) {
        assert.deepEqual(
          JSON.parse(body.messages.at(-2).content),
          JSON.parse(JSON.stringify(invalid)),
        );
        assert.match(body.messages.at(-1).content, /all four required fields/u);
        return response(valid);
      }
      assert.equal(calls, 3);
      assert.match(body.messages[0].content, /^Review a conversational draft/u);
      return response({
        status: "accept",
        issues: [],
        request_plan_ok: true,
        request_coverage: [{ id: "q1", addressed: true }],
      });
    },
  });
  assert.equal(result.reply, valid.reply);
  assert.equal(result.answer_routing.scope, "explain_previous");
  assert.equal(result.answer_model_calls, 3);
});

void test("valid strict interpretations keep the existing two-call path", async () => {
  let calls = 0;
  const result = await directAnswer(value, {
    env,
    makeMemory: noWrites,
    fetchImpl: async () => {
      calls++;
      return response(
        calls === 1
          ? valid
          : {
              status: "accept",
              issues: [],
              request_plan_ok: true,
              request_coverage: [{ id: "q1", addressed: true }],
            },
      );
    },
  });
  assert.equal(result.reply, valid.reply);
  assert.equal(calls, 2);
});

for (const surface of ["app", "web"]) {
  void test(`${surface} receives selected profile, ordered history and account memory without writes`, async () => {
    let calls = 0;
    let reads = 0;
    const result = await directAnswer(
      { ...value, reply_surface: surface },
      {
        env: { ...env, ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "1" },
        makeMemory: (userId) => {
          assert.equal(userId, value.user_id);
          return {
            read: async () => {
              reads++;
              return ["User prefers concise explanations."];
            },
            write: async () => assert.fail("Ordinary replies must not change memory"),
          };
        },
        makeTools: () => async () => assert.fail("Explanation must reuse context"),
        fetchImpl: async (_url, options) => {
          calls++;
          const body = JSON.parse(options.body);
          if (calls === 1) {
            const context = body.messages.map((row) => row.content).join("\n");
            assert.ok(context.includes("User prefers concise explanations."));
            assert.ok(context.includes(value.birth.date));
            assert.ok(context.includes(value.history[1].text));
          }
          return response(
            calls === 1
              ? valid
              : {
                  status: "accept",
                  issues: [],
                  request_plan_ok: true,
                  request_coverage: [{ id: "q1", addressed: true }],
                },
          );
        },
      },
    );
    assert.equal(result.reply, valid.reply);
    assert.equal(reads, 1);
    assert.equal(calls, 2);
  });
}
