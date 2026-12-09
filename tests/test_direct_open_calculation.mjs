import assert from "node:assert/strict";
import test from "node:test";
import {
  openCalculationFlow,
  removeRedundantTimingDisclaimer,
} from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

test("redundant timing suffix is removed without changing uncertainty or specific limitations", () => {
  const base = "January se June 2027 tak ka samay behtar dikh raha hai.";
  assert.equal(
    removeRedundantTimingDisclaimer(
      base.slice(0, -1) + "; yeh ek anumaanit avadhi hai, exact joining date nahi.",
    ),
    base,
  );
  assert.equal(
    removeRedundantTimingDisclaimer(
      "January se June 2027 ke beech chances behtar hain. Yeh ek andaaza hai, exact joining date nahi.",
    ),
    "January se June 2027 ke beech chances behtar hain.",
  );
  assert.equal(
    removeRedundantTimingDisclaimer(
      base + "\n\nYeh sambhavit avadhi hai, pakki joining date nahi.",
    ),
    base,
  );
  assert.equal(removeRedundantTimingDisclaimer(base + "\n\nGuarantee nahi."), base);
  const marriage = "December 2026 se January 2027 tak ka samay anukool dikh raha hai.";
  assert.equal(
    removeRedundantTimingDisclaimer(
      marriage + " Ise sambhavit samay samjhein, pakki shaadi ki tareekh nahi.",
    ),
    marriage,
  );
  const specificReturn = marriage + " Yeh aapki girlfriend ke lautne ki tareekh nahi batati.";
  assert.equal(removeRedundantTimingDisclaimer(specificReturn), specificReturn);
  const unsupportedCertainty =
    "December 2026 mein shaadi hogi. Ise sambhavit samay samjhein, pakki shaadi ki tareekh nahi.";
  assert.equal(removeRedundantTimingDisclaimer(unsupportedCertainty), unsupportedCertainty);
  assert.equal(
    removeRedundantTimingDisclaimer(
      base +
        " Is dauran mauke ubhar sakte hain, halanki yeh kundli-aadharit anuman hai—exact joining date nahi.",
    ),
    base + " Is dauran mauke ubhar sakte hain.",
  );
  assert.equal(
    removeRedundantTimingDisclaimer(
      base +
        "\n\nRahu ki pratikool sthiti bhi saath hai, isliye yeh naukri milne ki pakki avadhi nahi, balki behtar avsar ka samay hai.",
    ),
    base + "\n\nRahu ki pratikool sthiti bhi saath hai.",
  );
  const specific = base + " Yeh aapki girlfriend ke lautne ki timing nahi batati.";
  assert.equal(removeRedundantTimingDisclaimer(specific), specific);
  assert.equal(
    removeRedundantTimingDisclaimer("June 2027 mein job milegi. Guarantee nahi."),
    "June 2027 mein job milegi. Guarantee nahi.",
  );
});

void test("repeated date disclaimers leave the estimate and useful explanation intact", () => {
  for (const warning of [
    "Yeh pakki tareekh nahi hai.",
    "Pakki tareek nahi hai.",
    "Yeh pakki shaadi ki tareekh nahi.",
  ]) {
    const forecast = "Shaadi ke liye January se April 2027 ka samay behtar dikh raha hai.";
    const reason = "Guru ka sahara hai, lekin Shani ka dabav bhi saath hai.";
    const result = removeRedundantTimingDisclaimer(`${forecast}\n\n${warning}\n\n${reason}`);
    assert.equal(result.replace(/\s+/gu, " "), `${forecast} ${reason}`);
  }
  const english =
    "January to April 2027 may be favourable. This is not a guaranteed date. Some obstacles remain.";
  assert.equal(
    removeRedundantTimingDisclaimer(english),
    "January to April 2027 may be favourable. Some obstacles remain.",
  );
  const hindi = "जनवरी से अप्रैल 2027 तक का समय बेहतर दिख रहा है। यह पक्की तारीख नहीं है। कुछ रुकावटें भी हैं।";
  assert.equal(
    removeRedundantTimingDisclaimer(hindi),
    "जनवरी से अप्रैल 2027 तक का समय बेहतर दिख रहा है। कुछ रुकावटें भी हैं।",
  );
});

void test("wording cleanup preserves quotations, definite claims and specific limits", () => {
  for (const replyText of [
    'January 2027 may be favourable. She wrote: "Yeh pakki tareekh nahi hai."',
    "January 2027 may be favourable. `This is not a guaranteed date.`",
    "January 2027 mein shaadi hogi. Yeh pakki tareekh nahi hai.",
    "January 2027 ka samay behtar dikh raha hai. Yeh aapki girlfriend ke lautne ki tareekh nahi batati.",
    "January 2027 may be favourable. This does not establish when the court will finish your case.",
  ]) {
    assert.equal(removeRedundantTimingDisclaimer(replyText), replyText);
  }
});
const value = {
  query: "Could moving my workshop closer to home affect my plans?",
  history: [],
  language: "english",
  user_gender: "male",
};
const reply = (text) => ({ finish_reason: "stop", message: { content: text } });
const tool = (id, name, args) => ({
  id,
  type: "function",
  function: { name, arguments: JSON.stringify(args) },
});

void test("reviewed Roman language repairs mixed-script words without changing names or facts", async () => {
  let drafts = 0;
  const result = await openCalculationFlow(
    {
      ...value,
      query: "Mane interview pahela ghabrahat thay chhe.",
      language: "hinglish",
      user_name: "નીલ",
    },
    {
      execute: () => assert.fail("Emotional support needs no chart"),
      generate: async (body) => {
        assert.match(
          body.messages[0].content,
          /A Latin-script regional message must use its LATIN code/iu,
        );
        assert.match(body.messages[0].content, /Internal correction_required messages/iu);
        if (body.review) {
          return reply('{"ok":true,"issues":[],"response_language":"gujjarish"}');
        }
        if (++drafts === 1) {
          return reply(
            "નીલ, interview pahela gunchવણ ane ghabrahat thavi samajay chhe, hu tamari vaat sambhalu chhu.",
          );
        }
        assert.match(body.messages.at(-1).content, /Roman-script language consistently/u);
        return reply(
          "નીલ, interview pahela gunchvan ane ghabrahat thavi samajay chhe, hu tamari vaat sambhalu chhu.",
        );
      },
    },
  );
  assert.equal(drafts, 2);
  assert.match(result.reply, /gunchvan/u);
  assert.ok(result.reply.startsWith("નીલ"));
  assert.equal(result.modelCalls, 4);
});

test("unlisted practical questions need no category or chart", async () => {
  let calls = 0;
  const result = await openCalculationFlow(value, {
    execute: () => assert.fail("No calculation needed"),
    generate: async (body) => {
      calls++;
      assert.equal(
        body.messages.some((m) => m.content?.includes("intent.topic:")),
        false,
      );
      return body.review
        ? reply('{"ok":true,"issues":[]}')
        : reply(
            "A shorter commute could leave more time for work. Compare rent, customer access and transport costs first.",
          );
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.tools.length, 0);
});

test("model can inspect chart then request an additional calculation before answering", async () => {
  let turn = 0;
  const executed = [];
  const result = await openCalculationFlow(
    { ...value, query: "Vehicle timing, and why?" },
    {
      execute: async (name, args) => {
        executed.push(name);
        return { status: "checked", args };
      },
      generate: async (body) => {
        if (body.review) {
          assert.ok(body.messages[1].content.includes("calculate_event_timing"));
          return reply('{"ok":true,"issues":[]}');
        }
        turn++;
        if (turn === 1) {
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                tool("a", "mcp__VedAstro__get_horoscope_predictions", { subject: "self" }),
              ],
            },
          };
        }
        if (turn === 2) {
          assert.equal(body.messages.at(-1).role, "tool");
          return {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                tool("b", "calculate_event_timing", {
                  subject: "self",
                  topic: "vehicle",
                  event: "purchase",
                }),
              ],
            },
          };
        }
        return reply("The calculation did not identify a purchase period.");
      },
    },
  );
  assert.deepEqual(executed, [
    "mcp__VedAstro__get_horoscope_predictions",
    "calculate_event_timing",
  ]);
  assert.equal(result.modelCalls, 4);
});

test("unknown tools never execute and corrected factual answers receive review", async () => {
  let turn = 0,
    review = 0;
  const result = await openCalculationFlow(value, {
    execute: () => assert.fail("Unknown tool"),
    generate: async (body) => {
      if (body.review) {
        return reply(
          JSON.stringify(
            ++review === 1 ? { ok: false, issues: ["Invented date"] } : { ok: true, issues: [] },
          ),
        );
      }
      if (++turn === 1) {
        return {
          finish_reason: "tool_calls",
          message: { tool_calls: [tool("x", "delete_history", {})] },
        };
      }
      return reply(turn === 2 ? "An invented date." : "No calculation established a date.");
    },
  });
  assert.equal(result.reply, "No calculation established a date.");
  assert.equal(result.modelCalls, 5);
});

test("repeated tool calls reuse results and model loops are bounded", async () => {
  let executed = 0;
  await assert.rejects(
    openCalculationFlow(value, {
      execute: async () => {
        executed++;
        return {};
      },
      generate: async () => ({
        finish_reason: "tool_calls",
        message: {
          tool_calls: [
            tool("x", "calculate_event_timing", {
              subject: "self",
              topic: "career",
              event: "none",
            }),
          ],
        },
      }),
    }),
    /budget/,
  );
  assert.equal(executed, 1);
});

test("truncated final replies cannot bypass review", async () => {
  await assert.rejects(
    openCalculationFlow(value, {
      generate: async () => ({ finish_reason: "length", message: { content: "Partial" } }),
    }),
    /Incomplete/,
  );
});

test("three calculation rounds leave room for a complete factual correction and review", async () => {
  let turns = 0,
    reviews = 0;
  const result = await openCalculationFlow(value, {
    execute: async () => ({ verified: true }),
    generate: async (body) => {
      if (body.review) {
        return reply(
          JSON.stringify(
            ++reviews === 1
              ? { ok: false, issues: ["Clarify general relationship scope"] }
              : { ok: true, issues: [] },
          ),
        );
      }
      if (++turns <= 3) {
        return {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              tool(String(turns), "calculate_event_timing", {
                subject: "self",
                topic: "relationship",
                event: "general",
              }),
            ],
          },
        };
      }
      if (turns === 5) {
        assert.match(body.messages.at(-1).content, /unseen draft/);
      }
      return reply(turns === 4 ? "Draft requiring correction." : "A complete corrected answer.");
    },
  });
  assert.equal(result.reply, "A complete corrected answer.");
  assert.equal(result.modelCalls, 7);
});

test("a relatives missing birth details produce a clarification instead of account-owner predictions", async () => {
  const result = await openCalculationFlow(
    {
      ...value,
      query: "When will my son marry?",
      birth: { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" },
    },
    {
      execute: () => assert.fail("Do not calculate the parents chart"),
      generate: async (body) => {
        if (body.review) {
          return reply('{"ok":true,"issues":[]}');
        }
        assert.match(body.messages[0].content, /never use the parent/);
        return reply("Please share your son?s birth date, time and birthplace.");
      },
    },
  );
  assert.equal(result.tools.length, 0);
  assert.match(result.reply, /son/);
});

void test("event conclusion is its own bubble and retains the companion follow-up", async () => {
  for (const conclusion of [
    "Yes, the indications are favorable.",
    "No, the indications are weak for now.",
    "Yes, there is potential, but obstacles remain.",
  ]) {
    const first =
      "January to April 2027 is the relevant period. The chart factors explain the outlook.";
    const followUp = "What matters most to you about this change?";
    const draft = [first, conclusion, followUp].join("\n\n");
    let turn = 0;
    const result = await openCalculationFlow(
      { ...value, query: "Will I get married?" },
      {
        execute: async () => ({ status: "checked" }),
        generate: async (body) => {
          if (body.review) {
            return reply('{"ok":true,"issues":[]}');
          }
          const prompt = body.messages[0].content;
          assert.match(prompt, /one short separate paragraph with the bottom-line outlook/);
          assert.match(prompt, /SAME paragraph, without a blank line/);
          assert.match(prompt, /ideally 5-12 words/);
          assert.match(prompt, /explicitly begin paragraph 2 with the equivalent of Yes or No/);
          assert.match(prompt, /Mixed with genuine supporting factors: Haan,/);
          assert.match(
            prompt,
            /That No answers favorability only, NOT whether the event can ever happen/,
          );
          assert.match(prompt, /Nahi, filhaal kharidari ke yog anukool nahi hain/);
          assert.match(
            prompt,
            /Mixed with predominantly opposing factors for the requested period: Nahi,/,
          );
          assert.match(prompt, /If no directional outlook is supported, do not force yes\/no/);
          assert.match(
            prompt,
            /before any existing useful personalized follow-up or companion response/,
          );
          assert.match(prompt, /explanation-only follow-ups unchanged/);
          assert.match(prompt, /never turn a missing window into impossibility/i);
          if (++turn === 1) {
            return {
              finish_reason: "tool_calls",
              message: {
                tool_calls: [
                  tool("event", "calculate_event_timing", {
                    subject: "self",
                    topic: "marriage",
                    event: "marriage",
                  }),
                ],
              },
            };
          }
          return reply(draft);
        },
      },
    );
    const { splitReadingBubbles } =
      await import("../extensions/reviewed-reading/direct/pilot-bubbles.mjs");
    assert.deepEqual(splitReadingBubbles(result.reply, 25, 180).split("\n\n"), [
      first,
      conclusion,
      followUp,
    ]);
  }
});
void test("follow-up instructions distinguish ordinary support from listening-only requests", async () => {
  const reply = await openCalculationFlow(
    {
      query: "I feel sad after work.",
      language: "english",
      history: [{ role: "user", text: "My boss criticized me." }],
    },
    {
      reviewEnabled: false,
      execute: () => assert.fail("Ordinary support must not calculate"),
      generate: async ({ messages }) => {
        const prompt = messages[0].content;
        assert.match(
          prompt,
          /Only a clear request to listen without questions or advice disables them/,
        );
        assert.match(
          prompt,
          /ask ONE natural question when it would help the user share something new/,
        );
        assert.match(prompt, /Do not repeat earlier reassurance/);
        assert.match(prompt, /The verdict is one concise bottom line in paragraph 2/);
        assert.match(prompt, /curiosity-driven question/);
        return {
          finish_reason: "stop",
          message: {
            content: "That sounds upsetting. What happened after your boss criticized you?",
          },
        };
      },
    },
  );
  assert.equal(reply.tools.length, 0);
  assert.match(reply.reply, /What happened after/);
});
