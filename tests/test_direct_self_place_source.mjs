import assert from "node:assert/strict";
import test from "node:test";
import { selfPlaceSource } from "../extensions/reviewed-reading/direct/self-place-source.mjs";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

const address = "Buteri gav hai teh bansur jila kotputli behror rajasthan";
const history = [{ role: "user", text: "Mera gaon " + address }];
const value = {
  user_id: "synthetic_owned_place", user_gender: "male", language: "hinglish", reply_surface: "whatsapp",
  query: "Uski voice yaad aati hai. Mere chart se rishton ke baare mein batao.",
  birth: { date: "18 October 1998", time: "06:35 AM", location_name: "Buteri" }, history,
};

void test("the original self address supplies exact source arguments without another model selection", () => {
  assert.deepEqual(selfPlaceSource(value, "Buteri", geocode), { message_index: 0, text: address });
  const bare = { ...value, history: [
    { role: "assistant", text: "Aapki birth date aur time mil gaya. Buteri ka tehsil bata dijiye." },
    { role: "user", text: address },
  ] };
  assert.deepEqual(selfPlaceSource(bare, "Buteri", geocode), { message_index: 1, text: address });
});

void test("automatic address reuse never borrows assistant, relative or conflicting place evidence", () => {
  for (const turns of [
    [{ role: "assistant", text: "Mera gaon " + address }],
    [{ role: "user", text: "My son birthplace " + address }],
    [{ role: "user", text: "My birthplace is not " + address }],
    [{ role: "user", text: "For example my birthplace is " + address }],
    [{ role: "user", text: address }],
    [{ role: "assistant", text: "Your son's birthplace and tehsil?" }, { role: "user", text: address }],
    [{ role: "assistant", text: "Your birth place?" }, { role: "user", text: "Mere bete ki details hain" }, { role: "user", text: address }],
    [{ role: "user", text: "मेरे बेटे का जन्म " + address }],
    [...history, { role: "user", text: "Mera gaon Buteri Bansur Bihar" }],
  ]) {
    assert.equal(selfPlaceSource({ ...value, query: "Ab batao", history: turns }, "Buteri", geocode), null);
  }
  assert.equal(selfPlaceSource(value, "Jaipur, Rajasthan, India", geocode), null);
  assert.equal(selfPlaceSource(value, "Unknown Village", geocode), null);
});

void test("the failed live-call shape reaches a real calculation without asking for an already supplied tehsil", async () => {
  let calls = 0;
  const before = structuredClone(value);
  const result = await openCalculationAnswer(value, {
    env: { OPENROUTER_API_KEY: "test", ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      if (++calls === 1) {
        return Response.json({ choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{
          id: "source", type: "function", function: { name: "mcp__VedAstro__get_horoscope_predictions",
            arguments: JSON.stringify({ subject: "self" }) },
        }] } }] });
      }
      const tool = JSON.parse(body.messages.findLast(row => row.role === "tool").content);
      assert.ok(tool.chart_factors, JSON.stringify(tool));
      assert.ok(!tool.reason_code);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: "Aapke chart se rishton ki reading mil gayi." } }] });
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(result.answer_reading_tools, ["get_horoscope_predictions"]);
  assert.deepEqual(value, before, "No profile or source message mutation");
});
