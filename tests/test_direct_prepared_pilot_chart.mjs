import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { get_horoscope_predictions } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { focusedReadingFallback } from "../extensions/reviewed-reading/direct/focused-reading-delivery.mjs";
import { coherentEvidencePacket } from "../extensions/reviewed-reading/direct/pilot-coherent-reading.mjs";
import { buildReadingPlan } from "../extensions/reviewed-reading/direct/pilot-reading-plan.mjs";
import { preparePilotChart } from "../extensions/reviewed-reading/direct/prepared-pilot-chart.mjs";
import { birthKey } from "../extensions/reviewed-reading/direct/birth-evidence.mjs";

const value = {
  user_id: "919000000001",
  query: "Mera career kaisa rahega?",
  language: "hinglish",
  reply_surface: "whatsapp",
  user_name: "Neel",
  user_gender: "male",
  history: [],
  birth: { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" },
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

void test('stored named-month dates have the same identity and fast path as numeric dates without locale guessing', async () => {
  const key = birthKey(value.birth);
  for (const date of ['18 October 1998', 'October 18, 1998', '18-Oct-1998', '18th October 1998']) {
    const input = {...value, birth: {...value.birth, date, time:'06:35 AM'}};
    assert.deepEqual(birthKey(input.birth), key);
    let calls = 0;
    const result = await preparePilotChart({value:input, intent, enabled:true, ready:true,
      signal:AbortSignal.timeout(5000), accepts:content=>content===raw,
      execute:async (name,args)=>{calls++;assert.match(name,/get_horoscope_predictions$/u);assert.equal(args.birth_date,date);return raw;}});
    assert.equal(result,raw);assert.equal(calls,1);
  }
  for (const date of ['31 February 2000','October 1998','18 October','18 unknown 1998']) {
    const input={...value,birth:{...value.birth,date}};
    assert.equal(birthKey(input.birth),null);
    assert.equal(await preparePilotChart({value:input,intent,enabled:true,ready:true,signal:AbortSignal.timeout(5000),
      accepts:()=>true,execute:async()=>assert.fail('Invalid saved date must not calculate')}),null);
  }
});

void test("preparation uses exactly one selected-profile read and never a save, memory or person-selection tool", async () => {
  const calls = [];
  const content = await preparePilotChart({
    value,
    intent,
    enabled: true,
    ready: true,
    signal: AbortSignal.timeout(5000),
    execute: async (name, args) => {
      calls.push({ name, args });
      return raw;
    },
    accepts: (content) => content === raw,
  });
  assert.equal(content, raw);
  assert.deepEqual(calls, [
    {
      name: "mcp__VedAstro__get_horoscope_predictions",
      args: { birth_date: "1998-10-18", birth_time: "06:35", location_name: "Jaipur, India" },
    },
  ]);
});

void test("other people, specialists, unconfirmed corrections and disabled pilots keep their existing path", async () => {
  const defaults = {
    value,
    intent,
    enabled: true,
    ready: true,
    signal: AbortSignal.timeout(5000),
    accepts: () => true,
    execute: async () =>
      assert.fail("Do not calculate or write before ownership and profile confirmation"),
  };
  for (const patch of [
    { enabled: false },
    { ready: false },
    ...["other", "multiple", "unspecified"].map((subject) => ({ intent: { ...intent, subject } })),
    ...["profile_update", "medical_recovery", "person_choice", "explain_previous"].map((scope) => ({
      intent: { ...intent, scope },
    })),
    ...["needs_confirmation", "unavailable"].map((profile_update_status) => ({
      value: { ...value, profile_update_status },
    })),
    { value: { ...value, query: "My DOB is 03/01/2001, career?" } },
    { value: { ...value, birth: { ...value.birth, time: "unknown" } } },
  ]) {
    assert.equal(await preparePilotChart({ ...defaults, ...patch }), null, JSON.stringify(patch));
  }
});

void test("invalid or failed calculations cannot become checked evidence and cancellation propagates", async () => {
  const defaults = {
    value,
    intent,
    enabled: true,
    ready: true,
    signal: AbortSignal.timeout(5000),
    accepts: () => false,
  };
  assert.equal(
    await preparePilotChart({ ...defaults, execute: async () => "unverified prose" }),
    null,
  );
  assert.equal(
    await preparePilotChart({
      ...defaults,
      execute: async () => {
        throw Error("outage");
      },
    }),
    null,
  );
  const controller = new AbortController();
  controller.abort(new Error("client disconnected"));
  await assert.rejects(
    preparePilotChart({
      ...defaults,
      signal: controller.signal,
      execute: async () => assert.fail("No obsolete calculation"),
    }),
    /client disconnected/u,
  );
  const during = new AbortController();
  await assert.rejects(
    preparePilotChart({
      ...defaults,
      signal: during.signal,
      execute: async () => {
        during.abort(new Error("cancel during calculation"));
        return raw;
      },
    }),
    /cancel during/u,
  );
});

for (const [topic, query] of [
  ["career", value.query],
  ["property", "Main apna ghar kab kharid paunga?"],
  ["relationship", "Meri love life kaisi rahegi?"],
  ["overview", "Mere baare mai kuch batao"],
  ["education", "Meri padhai kaisi rahegi?"],
  ["abroad", "Mere videsh jaane ke yog kaise hain?"],
  ["money", "Meri aamdani kaisi rahegi?"],
]) {
  void test(`${topic}: LLM intent and factual review remain, without a redundant tool-selection model request`, async () => {
    const input = { ...value, query };
    const packet = coherentEvidencePacket([raw], topic, { focused: true, question: query });
    assert.ok(packet);
    const text = focusedReadingFallback(buildReadingPlan(input, query, packet), input);
    assert.ok(text);
    const bubbles = text.split("\n\n");
    let charts = 0,
      requests = 0;
    const result = await directAnswer(input, {
      env,
      makeMemory: () => ({ read: async () => [], write: async () => assert.fail("No writes") }),
      makeTools: () => async (name) => {
        assert.match(name, /get_horoscope_predictions$/u);
        charts++;
        return raw;
      },
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body),
          prompt = body.messages[0].content;
        requests++;
        let content;
        if (prompt.startsWith("You interpret the latest utterance")) {
          content = { route: "checked_reading", reply: "", intent: { ...intent, topic } };
        } else if (prompt.startsWith("Write the complete astrology reply")) {
          content = { answer: bubbles[0], reason: bubbles.slice(1).join(" "), remedy: "" };
        } else if (prompt.startsWith("Review this astrology reply")) {
          content = { evidence_ok: true, reason: "", presentation_issue: "" };
        } else {
          assert.fail("Unexpected extra model round: " + prompt.slice(0, 55));
        }
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }],
        });
      },
    });
    assert.equal(charts, 1);
    assert.equal(requests, 3);
    assert.equal(result.answer_model_calls, 3);
    assert.equal(result.answer_routing.topic, topic);
    assert.equal(result.answer_response_flow, "pilot_coherent_reading");
    assert.ok(result.answer_validation.includes("pilot_selected_self_chart_prepared"));
    assert.doesNotMatch(result.reply, /busy|verify nahi|try again/iu);
  });
}

void test("a mixed save-and-answer uses the completed application receipt without selecting another write tool", async () => {
  const input = {
    ...value,
    profile_update_status: "saved",
    query: "Save my actual DOB 18 October 1998, time 06:35 AM, Jaipur. Mera career?",
  };
  const packet = coherentEvidencePacket([raw], "career", { focused: true });
  const parts = focusedReadingFallback(buildReadingPlan(input, input.query, packet), input).split(
    "\n\n",
  );
  let requests = 0,
    charts = 0;
  const result = await directAnswer(input, {
    env,
    makeMemory: () => ({
      read: async () => [],
      write: async () => assert.fail("Do not repeat completed writes"),
    }),
    makeTools: () => async (name) => {
      charts++;
      assert.match(name, /get_horoscope_predictions$/u);
      return raw;
    },
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body),
        prompt = body.messages[0].content;
      requests++;
      let content;
      if (prompt.startsWith("You interpret the latest utterance")) {
        content = { route: "checked_reading", reply: "", intent };
      } else {
        assert.equal(JSON.parse(body.messages[1].content).profile_update_receipt.status, "saved");
        content = prompt.startsWith("Write the complete astrology reply")
          ? {
              answer: "Aapki details profile mein save ho gayi hain. " + parts[0],
              reason: parts.slice(1).join(" "),
              remedy: "",
            }
          : { evidence_ok: true, reason: "", presentation_issue: "" };
      }
      return Response.json({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }],
      });
    },
  });
  assert.equal(requests, 3);
  assert.equal(charts, 1);
  assert.match(result.reply, /profile mein save ho gayi/iu);
});
