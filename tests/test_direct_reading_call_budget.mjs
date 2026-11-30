import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { focusedReadingFallback } from "../extensions/reviewed-reading/direct/focused-reading-delivery.mjs";
import { coherentEvidencePacket } from "../extensions/reviewed-reading/direct/pilot-coherent-reading.mjs";
import { buildReadingPlan } from "../extensions/reviewed-reading/direct/pilot-reading-plan.mjs";

const value = {
  user_id: "919000000001",
  query: "Mera career kaisa rahega?",
  language: "hinglish",
  reply_surface: "whatsapp",
  user_name: "Neel",
  user_gender: "male",
  history: [],
  birth: { date: "18 October 1998", time: "06:35 AM", location_name: "Jaipur, India" },
};
const env = {
  OPENROUTER_API_KEY: "fixture",
  VEDASTRO_DIRECT_FLOW: "source",
  VEDASTRO_DIRECT_ENVIRONMENT: "development",
  VEDASTRO_DIRECT_REPLY_CACHE: "0",
  ASTROFRIEND_PILOT_TOPIC_PROMPTS: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_USERS: value.user_id,
  ASTROFRIEND_CONVERSATION_PROGRESS_V2_ENABLED: "1",
  ASTROFRIEND_PILOT_COHERENT_REPLIES: "1",
  ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
  ASTROFRIEND_PILOT_SEMANTIC_ROUTING_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_MODEL: "fixture/router",
};
const intent = {
  topic: "career",
  subject: "self",
  scope: "natal",
  timing: false,
  history_index: -1,
  property_event: "none",
  profile_fields: [],
};
const raw = get_horoscope_predictions({
  birth_date: "18/10/1998",
  birth_time: "06:35",
  location_name: "Jaipur, India",
}).content[0].text;
const packet = coherentEvidencePacket([raw], "career", { focused: true });
const checked = focusedReadingFallback(buildReadingPlan(value, value.query, packet), value);
const parts = checked.split("\n\n");

for (const scenario of [
  "optional wording",
  "factual rejection",
  "report heading",
  "ambiguous house sign",
]) {
  void test(`${scenario}: preserve checked content with three normal requests and at most five including corrections`, async () => {
    let calls = 0,
      writers = 0,
      reviews = 0,
      charts = 0;
    const result = await directAnswer(value, {
      env,
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: () => async (name) => {
        charts++;
        assert.match(name, /get_horoscope_predictions$/u);
        return raw;
      },
      fetchImpl: async (_, options) => {
        calls++;
        assert.ok(calls <= 5, "No sixth request for the same reading");
        const body = JSON.parse(options.body),
          prompt = body.messages[0].content;
        let output;
        if (prompt.startsWith("You interpret the latest utterance")) {
          output = { route: "checked_reading", reply: "", intent };
        } else if (prompt.startsWith("Review this astrology reply")) {
          reviews++;
          output =
            scenario === "factual rejection"
              ? {
                  evidence_ok: false,
                  reason: "Synthetic unsupported factor in draft; do not deliver it.",
                  presentation_issue: "",
                }
              : {
                  evidence_ok: true,
                  reason: "",
                  presentation_issue:
                    reviews === 1
                      ? scenario === "optional wording"
                        ? "Minor wording could be a little more conversational."
                        : scenario === "ambiguous house sign"
                          ? "Clarify that Capricorn is the fourth-house sign, not the user's own zodiac sign."
                          : "Remove the report heading."
                      : "",
                };
        } else {
          writers++;
          assert.match(prompt, /Write the complete astrology reply/u);
          output = {
            answer: (scenario === "report heading" && writers === 1 ? "Career: " : "") + parts[0],
            reason: parts.slice(1).join(" "),
            remedy: "",
          };
        }
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }],
        });
      },
    });
    assert.equal(charts, 1);
    assert.equal(calls, ["factual rejection", "report heading"].includes(scenario) ? 5 : 3);
    assert.equal(result.answer_model_calls, calls);
    assert.ok(result.answer_validation.includes("pilot_model_call_budget_5"));
    assert.doesNotMatch(
      result.reply,
      /bit busy|verify nahi|try again|unsupported factor|Career:/iu,
    );
    if (scenario === "optional wording") {
      assert.ok(result.answer_validation.includes("pilot_coherent_verified_minor_style_note"));
    }
    if (scenario === "factual rejection") {
      assert.ok(result.answer_validation.includes("pilot_coherent_fallback"));
    }
    if (scenario === "ambiguous house sign") {
      assert.ok(result.answer_validation.includes("pilot_coherent_checked_presentation"));
      assert.equal(writers, 1);
      assert.equal(reviews, 1);
    }
  });
}
