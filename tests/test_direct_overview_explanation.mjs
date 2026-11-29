import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { parseSemanticDecision } from "../extensions/reviewed-reading/direct/semantic-routing.mjs";

const source =
  "Career ke chart sanket kuch rukavatein dikhaate hain. Paise ke chart mein bachhat ka paksh mazboot hai, lekin aamdani ke paksh mein dabav ke sanket hain.";
const value = {
  user_id: "919000000001",
  query: "Mtlv? Aasaan shabdon mein samjhao.",
  language: "hinglish",
  reply_surface: "whatsapp",
  user_gender: "male",
  birth: { date: "18 October 1998", time: "06:35 AM", location_name: "Jaipur, India" },
  history: [
    { role: "user", text: "Mere baare mai kuch batao" },
    { role: "assistant", text: source },
  ],
};
const intent = {
  topic: "overview",
  subject: "self",
  scope: "explain_previous",
  timing: false,
  history_index: 1,
  property_event: "none",
  profile_fields: [],
};
const reply =
  "Mera matlab tha ki pichhle chart interpretation mein career mein rukavat aur paise ke mamle mein bachhat ke saath aamdani par dabav ke sanket bataye the.";
const env = {
  OPENROUTER_API_KEY: "fixture",
  VEDASTRO_DIRECT_FLOW: "source",
  VEDASTRO_DIRECT_ENVIRONMENT: "development",
  ASTROFRIEND_PILOT_TOPIC_PROMPTS: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_USERS: value.user_id,
  ASTROFRIEND_CONVERSATION_PROGRESS_V2_ENABLED: "1",
  ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
  ASTROFRIEND_PILOT_COHERENT_REPLIES: "1",
  ASTROFRIEND_PILOT_SEMANTIC_ROUTING_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_MODEL: "fixture/router",
  ASTROFRIEND_CONVERSATION_REVIEW_ENABLED: "1",
  VEDASTRO_DIRECT_REPLY_CACHE: "0",
};

void test("an overview meaning follow-up is a conversation, while invalid new readings remain rejected", () => {
  const draft = { route: "conversation", reply, intent };
  assert.equal(parseSemanticDecision(draft, value).intent.history_index, -1);
  for (const change of [
    { route: "checked_reading", intent },
    { route: "conversation", intent: { ...intent, timing: true } },
    { route: "conversation", intent: { ...intent, scope: "natal" } },
    { route: "advice", intent },
    { route: "conversation", intent: { ...intent, history_index: 99 } },
  ]) {
    assert.equal(parseSemanticDecision({ ...draft, ...change }, value), null);
  }
  assert.equal(parseSemanticDecision(draft, { ...value, history: [] }), null);
});

for (const rejectedFirst of [false, true]) {
  void test(`overview explanation keeps attribution and independent review; rejected lived-event draft=${rejectedFirst}`, async () => {
    const requests = [];
    let writers = 0,
      reviews = 0;
    const result = await directAnswer(value, {
      env,
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: () => async () => assert.fail("An explanation must not calculate a fresh chart"),
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        requests.push(body);
        const prompt = body.messages[0].content;
        let output;
        if (prompt.startsWith("Review a conversational draft")) {
          reviews++;
          assert.match(prompt, /Never convert a chart indication/u);
          output =
            rejectedFirst && reviews === 1
              ? {
                  status: "reject",
                  issues: [
                    "The user did not report working hard or saving money; attribute these indications to the previous interpretation.",
                  ],
                }
              : { status: "accept", issues: [] };
        } else {
          writers++;
          assert.match(prompt, /Never convert a chart indication/u);
          output = {
            route: "conversation",
            reply:
              rejectedFirst && writers === 1
                ? "Aap kaam mein mehnat kar rahe hain aur paise bacha rahe hain."
                : reply,
            intent,
          };
        }
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }],
        });
      },
    });
    assert.equal(result.reply, reply);
    assert.equal(requests.length, rejectedFirst ? 4 : 2);
    assert.equal(reviews, rejectedFirst ? 2 : 1);
    assert.equal(result.answer_routing.scope, "explain_previous");
    assert.equal(result.answer_routing.topic, "overview");
    assert.doesNotMatch(result.reply, /kar rahe hain|bacha rahe hain|busy|verify nahi/u);
  });
}
