import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { focusedReadingFallback } from "../extensions/reviewed-reading/direct/focused-reading-delivery.mjs";
import {
  coherentEvidencePacket,
  writeCoherentReading,
} from "../extensions/reviewed-reading/direct/pilot-coherent-reading.mjs";
import { buildReadingPlan } from "../extensions/reviewed-reading/direct/pilot-reading-plan.mjs";

const value = {
  user_id: "919000000001",
  query: "Mere baare mai kuch batao",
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
  topic: "overview",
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
const packet = coherentEvidencePacket([raw], "overview", { focused: true });
const checked = focusedReadingFallback(buildReadingPlan(value, value.query, packet), value);
const paragraphs = checked.split("\n\n");

for (const scenario of [
  "wording",
  "clarity",
  "factual rejection",
  "incomplete verdict",
  "unsafe wording tag",
]) {
  void test(`overview ${scenario}: keep independent review and spend corrections only on required repair`, async () => {
    const requests = [];
    let writers = 0,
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
        const body = JSON.parse(options.body);
        requests.push(body);
        const prompt = body.messages[0].content;
        let output,
          finish = "stop";
        if (prompt.startsWith("You interpret the latest utterance")) {
          output = { route: "checked_reading", reply: "", intent };
        } else if (prompt.startsWith("Review this astrology reply")) {
          reviews++;
          assert.equal(body.reasoning.effort, "minimal");
          assert.equal(body.max_tokens, 400);
          assert.equal(body.response_format.type, "json_object");
          assert.match(prompt, /presentation_kind/u);
          output = {
            evidence_ok: scenario !== "factual rejection",
            reason: "",
            presentation_issue: "",
            presentation_kind: "none",
          };
          if (scenario === "factual rejection") {
            output.reason = "Synthetic unsupported claim; reject the candidate.";
          }
          if (scenario === "incomplete verdict") {
            finish = "length";
          }
          if (reviews === 1 && ["wording", "clarity", "unsafe wording tag"].includes(scenario)) {
            output.presentation_kind = scenario === "clarity" ? "clarity" : "wording";
            output.presentation_issue =
              scenario === "wording"
                ? '"Kamai ke sanket" is awkward; a different phrase would read better.'
                : "Remove the report heading.";
          }
        } else {
          writers++;
          assert.equal(body.reasoning.effort, "low", "Keep writer effort unchanged");
          assert.equal(body.max_tokens, 1000);
          output = { answer: paragraphs[0], reason: paragraphs.slice(1).join(" "), remedy: "" };
          if (writers === 1 && ["factual rejection", "incomplete verdict"].includes(scenario)) {
            output.answer += " Synthetic unverified draft marker.";
          }
        }
        return Response.json({
          choices: [{ finish_reason: finish, message: { content: JSON.stringify(output) } }],
        });
      },
    });
    assert.equal(charts, 1);
    assert.equal(requests.length, scenario === "wording" ? 3 : 5);
    assert.equal(reviews, scenario === "wording" ? 1 : 2);
    assert.doesNotMatch(result.reply, /verify nahi|bit busy|unverified draft marker/iu);
    assert.equal(result.answer_routing.topic, "overview");
    if (scenario === "wording") {
      assert.equal(writers, 1);
      assert.ok(result.answer_validation.includes("pilot_coherent_verified_minor_style_note"));
    }
    if (["factual rejection", "incomplete verdict"].includes(scenario)) {
      assert.ok(result.answer_validation.includes("pilot_coherent_fallback"));
    }
  });
}

for (const [language, label] of [
  ["english", "10th house (career)"],
  ["hinglish", "kaam se juda 10va ghar"],
  ["hindi", "काम से जुड़ा दसवाँ घर"],
]) {
  void test(`overview explains displayed house labels before independent review: ${language}`, async () => {
    const input = { ...value, language };
    const text = focusedReadingFallback(buildReadingPlan(input, input.query, packet), input);
    const source = text.replace(/House 10|10ve ghar|10वें घर/u, "10th house");
    assert.ok(source.includes("10th house"));
    const [answer, ...remaining] = source.split("\n\n");
    let reviews = 0;
    const reply = await writeCoherentReading({
      value: input,
      subject: input.query,
      packet,
      focused: true,
      generate: async (_prompt, data, stage) => {
        if (stage === "write") {
          return JSON.stringify({ answer, reason: remaining.join(" "), remedy: "" });
        }
        assert.equal(stage, "review");
        reviews++;
        const proposed = JSON.parse(data).proposed;
        assert.ok(proposed.includes(label));
        assert.equal(proposed.split(label).length, 2);
        return JSON.stringify({
          evidence_ok: true,
          reason: "",
          presentation_issue: "",
          presentation_kind: "none",
        });
      },
      validate: () => null,
      fallback: "No checked answer",
    });
    assert.equal(reviews, 1);
    assert.ok(reply.includes(label));
  });
}
