import test from "node:test";
import assert from "node:assert/strict";
import { ordinaryReply } from "../extensions/reviewed-reading/direct/ordinary-reply.mjs";
import { asksKnownDetail } from "../extensions/reviewed-reading/direct/companion-context.mjs";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";

void test("dev source flow keeps interview anxiety conversational without invented chart claims", async () => {
  const result = await directAnswer({
    user_id: "synthetic-anxiety", language: "hinglish", history: [],
    query: "Software developer ki job dhoond raha hoon, interview mein ghabrahat hoti hai.",
    birth: {date: "1994-04-12", time: "10:20", location_name: "Delhi"},
  }, {
    env: {OPENROUTER_API_KEY: "fake", VEDASTRO_DIRECT_ENVIRONMENT: "development", VEDASTRO_DIRECT_FLOW: "source", VEDASTRO_DIRECT_REPLY_CACHE: "0"},
    makeMemory: () => ({read: async () => []}),
    fetchImpl: async (_url, request) => {
      const body = JSON.parse(request.body);
      assert.match(body.messages[0].content, /everyday concern, not a request for astrology/);
      assert.ok(body.tools.every(tool => !/get_horoscope|get_current_transits|get_horary|get_match_report/.test(tool.function.name)));
      return new Response(JSON.stringify({choices: [{finish_reason: "stop", message: {content: "Saturn ka yoga hai. 2027 mein offer aayega."}}]}));
    },
  });
  assert.deepEqual(result.answer_reading_tools, []);
  assert.doesNotMatch(result.reply, /Saturn|2027|offer aayega/);
});

void test("Hindi ordinary concern recovery preserves readable script", () => {
  const result = ordinaryReply("Saturn dasha", {query: "Fees ki tension hai", language: "hindi"});
  assert.match(result, /फीस/);
  assert.doesNotMatch(result, /\?\?\?/);
});

void test("ordinary fee concerns cannot carry copied chart predictions", () => {
  const value = { query: "Fees ki tension hai", language: "hinglish", history: [] };
  for (const reply of [
    "Jupiter ki dasha hai.",
    "2027 ke baad fees arrange hongi.",
    "House 11 strong hai.",
  ]) {
    assert.equal(
      ordinaryReply(reply, value),
      "Abhi fees ki chinta zyada hai. Pehle usi baat par dhyaan dete hain.",
    );
  }
  const plain = "Installments ka option dekha hai?";
  assert.equal(ordinaryReply(plain, value), plain);
  assert.equal(asksKnownDetail("Paise ko lekar sabse zaroori kya hai?", value, []), true);
  assert.equal(asksKnownDetail("Payment kab due hai?", value, []), false);
});
