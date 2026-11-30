import assert from "node:assert/strict";
import test from "node:test";
import { interpretTurn } from "../extensions/reviewed-reading/direct/conversation-turn.mjs";
import { parseSemanticDecision } from "../extensions/reviewed-reading/direct/semantic-routing.mjs";

const previous = "My earlier answer said a new relationship could take some time.";
const value = {
  query: "What does that mean?",
  language: "english",
  history: [
    { role: "user", text: "What about my love life?" },
    { role: "assistant", text: previous },
  ],
};
const candidate = {
  route: "conversation",
  reply: "I meant that my earlier answer described possible delays in starting a relationship.",
  intent: {
    topic: "relationship",
    subject: "self",
    scope: "explain_previous",
    timing: false,
    history_index: 1,
    property_event: "none",
    profile_fields: [],
  },
};
const env = {
  OPENROUTER_API_KEY: "fixture",
  ASTROFRIEND_CONVERSATION_MODEL: "fixture/router",
  ASTROFRIEND_CONVERSATION_REASONING_EFFORT: "low",
  ASTROFRIEND_CONVERSATION_REVIEW_ENABLED: "1",
};

for (const accepted of [true, false]) {
  void test(`a negated prediction during feedback still requires independent approval: ${accepted}`, async () => {
    let calls = 0;
    const feedback = { ...value, query: "Response Asche nahi hai tumhre" };
    const draft = {
      route: "conversation",
      reply: "Main confirm nahi kar sakti ki aapki shaadi love hogi ya arranged.",
      intent: { ...candidate.intent, topic: "general", scope: "ordinary", history_index: -1 },
    };
    const result = interpretTurn(feedback, {
      env,
      signal: new AbortController().signal,
      redact: (text) => text,
      now: () => new Date(),
      semanticRouting: true,
      naturalListening: true,
      fetchImpl: async (_, options) => {
        calls++;
        const body = JSON.parse(options.body);
        const review = body.messages[0].content.startsWith("Review a conversational draft");
        return Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify(
                  review
                    ? {
                        status: accepted ? "accept" : "reject",
                        issues: accepted ? [] : ["The feedback is not acknowledged."],
                      }
                    : draft,
                ),
              },
            },
          ],
        });
      },
    });
    if (accepted) {
      assert.equal((await result).decision.reply, draft.reply);
      assert.equal(calls, 2);
    } else {
      await assert.rejects(result, (error) => error.code === "conversation_review_failed");
      assert.equal(calls, 4);
    }
  });
}

void test("an exact assistant explanation reference is normalized without allowing an assistant forecast into a new chart handoff", () => {
  const parsed = parseSemanticDecision(candidate, value);
  assert.equal(parsed.intent.history_index, -1);
  assert.equal(candidate.intent.history_index, 1, "Do not mutate the captured model output");
  for (const intent of [
    { ...candidate.intent, scope: "natal" },
    { ...candidate.intent, timing: true },
  ]) {
    assert.equal(parseSemanticDecision({ ...candidate, intent }, value), null);
  }
  assert.equal(
    parseSemanticDecision(candidate, {
      ...value,
      reply_to: { role: "assistant", text: "A different quoted answer." },
    }).intent.history_index,
    -1,
  );
  assert.equal(
    parseSemanticDecision(candidate, {
      ...value,
      history: [...value.history, { role: "assistant", text: "An unrelated later reply." }],
    }).intent.history_index,
    -1,
  );
});

for (const effort of ["low", "medium", "none"]) {
  void test(`${effort}: use one interpretation and one checked verdict without a redundant index repair`, async () => {
    const requests = [],
      diagnostics = [];
    const result = await interpretTurn(value, {
      env: { ...env, ASTROFRIEND_CONVERSATION_REASONING_EFFORT: effort },
      signal: new AbortController().signal,
      redact: (text) => text,
      now: () => new Date("2026-11-29T05:00:00Z"),
      semanticRouting: true,
      naturalListening: true,
      onDiagnostic: (row) => diagnostics.push(row),
      fetchImpl: async (_, options) => {
        const body = JSON.parse(options.body);
        requests.push(body);
        return Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify(
                  requests.length === 1 ? candidate : { status: "accept", issues: [] },
                ),
              },
            },
          ],
        });
      },
    });
    assert.equal(result.decision.reply, candidate.reply);
    assert.equal(result.decision.intent.history_index, -1);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].reasoning.effort, effort);
    assert.equal(requests[1].reasoning.effort, effort === "low" ? "minimal" : effort);
    assert.equal(requests[1].max_tokens, effort === "low" ? 400 : 1200);
    assert.deepEqual(requests[1].provider.max_price, requests[0].provider.max_price);
    assert.deepEqual(
      diagnostics.map((row) => row.stage),
      ["interpret", "review"],
    );
    for (const diagnostic of diagnostics) {
      assert.deepEqual(Object.keys(diagnostic), [
        "stage",
        "milliseconds",
        "attempts",
        "status",
        "valid",
      ]);
      assert.equal(diagnostic.valid, true);
      assert.equal(diagnostic.attempts, 1);
    }
  });
}

void test("an incomplete fast verdict never releases the draft as an approved reply", async () => {
  let count = 0;
  await assert.rejects(
    interpretTurn(value, {
      env,
      signal: new AbortController().signal,
      redact: (text) => text,
      now: () => new Date(),
      naturalListening: true,
      semanticRouting: true,
      onDiagnostic: () => {
        throw Error("Logging is unavailable");
      },
      fetchImpl: async () =>
        Response.json({
          choices: [
            {
              finish_reason: ++count === 1 ? "stop" : "length",
              message: {
                content: JSON.stringify(count === 1 ? candidate : { status: "accept", issues: [] }),
              },
            },
          ],
        }),
    }),
    (error) => error.code === "conversation_review_failed",
  );
  assert.equal(count, 2);
});

void test("the source model does not inherit reasoning parameters from an absent dedicated conversation model", async () => {
  const requests = [];
  const result = await interpretTurn(value, {
    env: { ...env, ASTROFRIEND_CONVERSATION_MODEL: "", VEDASTRO_DIRECT_GENERATION_MODE: "source" },
    signal: new AbortController().signal,
    redact: (text) => text,
    now: () => new Date(),
    naturalListening: true,
    semanticRouting: true,
    fetchImpl: async (_, options) => {
      const body = JSON.parse(options.body);
      requests.push(body);
      return Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify(
                requests.length === 1 ? candidate : { status: "accept", issues: [] },
              ),
            },
          },
        ],
      });
    },
  });
  assert.equal(result.decision.reply, candidate.reply);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((body) => body.reasoning === undefined));
});

void test("a reviewed request keeps its interpretation while only reply wording is repaired", async () => {
  const plan = {
    context_mode: "follow_up",
    response_mode: "answer_only",
    parts: [
      {
        id: "q1",
        question: "Explain the previous answer",
        topic: "relationship",
        subject: "self",
        capability: "previous_reply",
        event: "none",
      },
    ],
  };
  const replies = [
    { ...candidate, request_plan: plan },
    {
      status: "reject",
      issues: ["Explain more plainly."],
      request_plan_ok: true,
      request_coverage: [{ id: "q1", addressed: true }],
    },
    {
      reply: "I meant that the earlier reading suggested a relationship may take time to develop.",
    },
    {
      status: "accept",
      issues: [],
      request_plan_ok: true,
      request_coverage: [{ id: "q1", addressed: true }],
    },
  ];
  const requests = [];
  const result = await interpretTurn(value, {
    env,
    signal: new AbortController().signal,
    redact: (text) => text,
    now: () => new Date("2026-11-29T05:00:00Z"),
    semanticRouting: true,
    fetchImpl: async (_, options) => {
      const body = JSON.parse(options.body);
      requests.push(body);
      return Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify(replies[requests.length - 1]) },
          },
        ],
      });
    },
  });
  assert.equal(requests.length, 4);
  assert.deepEqual(requests[2].response_format.json_schema.schema.required, ["reply"]);
  assert.equal(result.decision.route, "conversation");
  assert.equal(result.decision.intent.scope, "explain_previous");
  assert.equal(result.decision.request_plan.parts[0].capability, "previous_reply");
  assert.equal(result.decision.reply, replies[2].reply);
});
