import assert from "node:assert/strict";
import test from "node:test";
import {
  openCalculationFlow,
  plainChatFormatting,
} from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";
const response = (content) => ({ finish_reason: "stop", message: { content } });

test("plain chat removes emphasis while preserving dates, scripts and literal syntax", () => {
  assert.equal(
    plainChatFormatting("Shaadi ke liye **November 2027 se February 2028** behtar hai."),
    "Shaadi ke liye November 2027 se February 2028 behtar hai.",
  );
  assert.equal(plainChatFormatting("**आपकी बात समझ रही हूँ।**"), "आपकी बात समझ रही हूँ।");
  for (const text of [
    "2 ** 3 = 8",
    "Use **/file/*.js",
    "`**literal**`",
    "```js\nconst s = '**literal**';\n```",
    "https://example.invalid/**path**",
    "**unfinished",
  ]) {
    assert.equal(plainChatFormatting(text), text);
  }
});
test("factual review rejects missing personal evidence and receives the repair", async () => {
  let generations = 0,
    reviews = 0;
  const result = await openCalculationFlow(
    {
      query: "Software developer ki job dhoond raha hoon, interview mein ghabrahat hoti hai.",
      history: [],
      language: "hinglish",
    },
    {
      execute: () => assert.fail("Emotional reply needs no calculation"),
      generate: async (body) => {
        if (body.review) {
          reviews++;
          const packet = JSON.parse(body.messages[1].content);
          assert.deepEqual(packet.evidence, []);
          return response(
            JSON.stringify(
              generations === 1
                ? {
                    ok: false,
                    issues: ["Personal chart claim without a successful chart calculation."],
                  }
                : { ok: true, issues: [] },
            ),
          );
        }
        generations++;
        if (generations === 1) {
          return response("Saturn aur Jupiter aapke career ko support kar rahe hain.");
        }
        assert.match(body.messages.at(-1).content, /without a successful chart/);
        return response(
          "Interview ki ghabrahat samajh aati hai. Kaunsa hissa sabse mushkil lagta hai?",
        );
      },
    },
  );
  assert.equal(generations, 2);
  assert.equal(reviews, 2);
  assert.doesNotMatch(result.reply, /Saturn|Jupiter/);
});
test("unsupported event dates still reach factual review and must be corrected", async () => {
  let drafts = 0,
    reviews = 0;
  const result = await openCalculationFlow(
    { query: "Explain my career factors, not timing.", history: [] },
    {
      execute: () => assert.fail(),
      generate: async (body) => {
        if (body.review) {
          reviews++;
          const packet = JSON.parse(body.messages[1].content);
          assert.deepEqual(packet.evidence, []);
          return response(
            JSON.stringify(
              drafts === 1
                ? {
                    ok: false,
                    issues: [
                      "No calculated event window supports January 2027. Remove the invented forecast.",
                    ],
                  }
                : { ok: true, issues: [] },
            ),
          );
        }
        drafts++;
        return response(
          drafts === 1
            ? "January 2027 will bring a job opportunity."
            : "I need the chart calculation to discuss your personal career factors.",
        );
      },
    },
  );
  assert.equal(reviews, 2);
  assert.doesNotMatch(result.reply, /2027/);
});

test("simplifying an older answer after a topic switch reaches the contextual reviewer", async () => {
  let calls = 0,
    reviews = 0;
  const history = [
    { role: "user", text: "Meri shaadi kab hogi?" },
    { role: "assistant", text: "November 2027 se February 2028 tak samay behtar dikh raha hai." },
    { role: "user", text: "Car kab khareed paunga?" },
    { role: "assistant", text: "Car ke liye budget dekhein." },
  ];
  const query = "Shaadi wala jawab aasaan shabdon mein samjhao, car wala nahi.";
  const draft =
    "Pehle shaadi ke jawab mein November 2027 se February 2028 ko behtar samay bataya tha. Uska matlab us dauran sambhavana thi, koi tay din nahi.";
  const result = await openCalculationFlow(
    { query, history },
    {
      execute: async () => ({ chart_factors: {}, dasha_schedule: {} }),
      generate: async (body) => {
        if (body.review) {
          reviews++;
          const packet = JSON.parse(body.messages[1].content);
          assert.equal(packet.context.latest_message, query);
          assert.deepEqual(
            packet.context.history.map(({ role, text }) => ({ role, text })),
            history,
          );
          assert.equal(packet.reply, draft);
          return response('{"ok":true,"issues":[]}');
        }
        if (++calls === 1) {
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                {
                  id: "chart",
                  type: "function",
                  function: {
                    name: "mcp__VedAstro__get_horoscope_predictions",
                    arguments: '{"subject":"self"}',
                  },
                },
              ],
            },
          };
        }
        return response(draft);
      },
    },
  );
  assert.equal(result.reply, draft);
  assert.equal(calls, 2);
  assert.equal(reviews, 1);
});
