import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

const response = (content) => ({ finish_reason: "stop", message: { content } });

void test("latest user turn remains distinct from historical assistant text and keeps source indices redacted", async () => {
  const privateId = "+919000000001";
  const query = `Now my confidence is shaken, ${privateId}. No advice, please.`;
  const history = [
    { role: "user", text: "14 March 1995, 10:30 AM, Delhi" },
    { role: "assistant", text: "I am listening. Nothing needs fixing right now." },
  ];
  let calls = 0;
  const result = await openCalculationFlow(
    { query, history, reply_surface: "web", user_gender: "male" },
    {
      reviewEnabled: false,
      redact: (text) => text.replaceAll(privateId, "[account]"),
      execute: () => assert.fail("Listening must not require a calculation"),
      generate: async ({ messages }) => {
        calls++;
        const context = JSON.parse(messages[1].content);
        assert.equal(context.latest_message_index, history.length);
        assert.deepEqual(
          context.history,
          history.map((turn, index) => ({ ...turn, index })),
        );
        assert.equal(messages.at(-1).role, "user");
        assert.equal(messages.at(-1).content, query.replace(privateId, "[account]"));
        assert.ok(!JSON.stringify(messages).includes(privateId));
        return response("Repeated rejection can wear down confidence.");
      },
    },
  );
  assert.equal(calls, 1);
  assert.deepEqual(result.tools, []);
});

for (const surface of ["app", "web", "whatsapp"]) {
  void test(`${surface} carries emotion and listening preference through the ordinary reply without another route`, async () => {
    const history = [
      {
        role: "user",
        text: "The interview rejection hurt. Please listen without advice or questions.",
      },
      { role: "assistant", text: "That rejection sounds painful after all that preparation." },
    ];
    const reply =
      "It hurts to have hoped for this and hear no. You don't have to turn it into a lesson right now.";
    let calls = 0;
    const result = await openCalculationFlow(
      {
        query: "Exactly. I just wanted it to work out.",
        history,
        reply_surface: surface,
        user_gender: "female",
      },
      {
        execute: () => assert.fail("Listening must not require a chart"),
        generate: async (body) => {
          calls++;
          const packet = JSON.parse(body.messages[1].content);
          if (body.review) {
            assert.deepEqual(packet.evidence, []);
            assert.equal(packet.reply, reply);
            assert.deepEqual(
              packet.context.history.map(({ role, text }) => ({ role, text })),
              history,
            );
            return response('{"ok":true,"issues":[]}');
          }
          assert.equal(packet.latest_message, "Exactly. I just wanted it to work out.");
          assert.deepEqual(
            packet.history.map(({ role, text }) => ({ role, text })),
            history,
          );
          return response(reply);
        },
      },
    );
    assert.equal(result.reply, reply);
    assert.equal(calls, 2);
    assert.deepEqual(result.tools, []);
  });
}

void test("comfort does not replace the requested calculation or alter its reviewed timing", async () => {
  let calls = 0;
  const timing = { status: "estimated_windows", selected: { from: "2027-09", to: "2027-11" } };
  const reply =
    "Waiting for work has been weighing on you. The calculated career outlook is more supportive from September to November 2027.";
  const query = "I feel anxious after months of job hunting. What period does my chart show?";
  const result = await openCalculationFlow(
    { query, history: [], reply_surface: "web", user_gender: "male" },
    {
      execute: async (name) => {
        assert.equal(name, "calculate_event_timing");
        return { event_timing: timing, subject: "self", calculation_scope: "career" };
      },
      generate: async (body) => {
        calls++;
        if (body.review) {
          const packet = JSON.parse(body.messages[1].content);
          assert.equal(packet.context.latest_message, query);
          assert.equal(packet.reply, reply);
          assert.deepEqual(packet.evidence[0].result.event_timing, timing);
          return response('{"ok":true,"issues":[]}');
        }
        if (calls === 1) {
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                {
                  id: "timing",
                  type: "function",
                  function: {
                    name: "calculate_event_timing",
                    arguments: '{"topic":"career","event":"job","subject":"self"}',
                  },
                },
              ],
            },
          };
        }
        assert.deepEqual(JSON.parse(body.messages.at(-1).content).event_timing, timing);
        return response(reply);
      },
    },
  );
  assert.equal(result.reply, reply);
  assert.equal(calls, 3);
  assert.deepEqual(result.tools, ["calculate_event_timing"]);
});
