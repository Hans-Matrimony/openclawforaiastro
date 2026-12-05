import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

void test("unknown-time acknowledgments retain original context and skip the optional reviewer", async () => {
  let calls = 0;
  const result = await openCalculationFlow(
    {
      query: "Okay",
      language: "hinglish",
      history: [
        { role: "user", text: "Janam subah lagbhag 11 baje hua tha." },
        { role: "user", text: "Sirf andaza hai" },
        { role: "assistant", text: "Exact time maloom ho toh bata dijiyega." },
        { role: "user", text: "Ghar par pooch kar bataungi." },
      ],
      user_gender: "female",
    },
    {
      reviewEnabled: false,
      execute: () => assert.fail("A closing acknowledgment needs no chart"),
      generate: async (body) => {
        calls++;
        assert.ok(!body.review);
        assert.equal(body.tool_choice, "none");
        assert.match(body.messages.at(-1).content, /one short sentence/);
        assert.match(body.messages.at(-1).content, /recap the unavailable time/);
        assert.match(body.messages[0].content, /Do not ask whether a stated estimate is exact/);
        assert.match(body.messages[0].content, /do not repeat the exact-time request/);
        const context = JSON.parse(body.messages[1].content);
        assert.equal(context.latest_message, "Okay");
        assert.equal(context.history[1].text, "Sirf andaza hai");
        return { finish_reason: "stop", message: { content: "Theek hai, apna khayal rakhiye." } };
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.reply, "Theek hai, apna khayal rakhiye.");
});

void test("yes after a pending question or supplied field still permits calculation", async () => {
  for (const history of [
    [{ role: "assistant", text: "Ab shaadi ka samay dekhoon?" }],
    [
      { role: "user", text: "Ghar par pooch kar bataungi." },
      { role: "assistant", text: "Filhaal career par baat karein?" },
    ],
    [
      { role: "user", text: "Ghar par pooch kar bataungi." },
      { role: "user", text: "Subah 11 baje hi hua tha, hospital record mil gaya." },
    ],
    [{ role: "user", text: "Ghar par pooch kar bataungi. Par abhi career batao." }],
  ]) {
    await openCalculationFlow(
      { query: "Haan", history },
      {
        reviewEnabled: false,
        generate: async (body) => {
          assert.equal(body.tool_choice, "auto");
          return { finish_reason: "stop", message: { content: "Synthetic routing check." } };
        },
      },
    );
  }
});

void test("a requested long personality answer cannot invent the user's biography", async () => {
  await openCalculationFlow(
    { query: "Bachpan se meri achhai aur burai sab batao, lamba jawab do.", history: [] },
    {
      reviewEnabled: false,
      generate: async (body) => {
        assert.match(body.messages[0].content, /does not establish a personal biography/);
        assert.match(body.messages[0].content, /not facts about childhood behaviour/);
        return {
          finish_reason: "stop",
          message: {
            content: "Aapke bataye anubhav se hi aapki purani aadaton par baat kar sakte hain.",
          },
        };
      },
    },
  );
});
