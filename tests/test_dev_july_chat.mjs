import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

for (const [surface, stage, expected] of [
  ["whatsapp", "staging", true], ["app", "staging", true], ["web", "staging", true],
  ["voice", "staging", false], ["web", "production", false], ["app", "unknown", false],
]) {
  test(`July replies for ${surface} in ${stage}: ${expected}`, async () => {
    const result = await openCalculationAnswer({
      user_id: "synthetic-july", user_gender: "male", history: [],
      reply_surface: surface, query: "Aaj din kharab tha", language: "hinglish",
    }, {
      env: {
        ASTROFRIEND_DEV_CHAT_STYLE: "july", ASTROFRIEND_DIRECT_ENVIRONMENT: stage,
        VEDASTRO_DIRECT_ENVIRONMENT: "development", ASTROFRIEND_READING_WRITER_MODEL: "existing",
        ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0", OPENROUTER_API_KEY: "fixture",
        ASTROFRIEND_DECISION_ROUTING_ENABLED: expected ? "1" : "0",
      },
      fetchImpl: async (_, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.model, expected ? "deepseek/deepseek-v4-flash" : "existing");
        const system = body.messages[0].content;
        assert.equal(system.includes("ENDING CONVERSATIONS GENTLY"), expected);
        assert.equal(system.includes("Event-reading bubble format"), !expected);
        assert.match(system, /calculate_event_timing/);
        assert.match(system, /never restart the form/);
        return Response.json({ choices: [{finish_reason: "stop", message: {content: "Aaj kya hua?"}}] });
      },
    });
    assert.equal(result.answer_model_calls, 1);
    assert.equal(result.reply, "Aaj kya hua?");
  });
}

test("July timing guidance only follows a successful selected window", async () => {
  const {openCalculationFlow} = await import("../extensions/reviewed-reading/direct/open-calculation-flow.mjs");
  let calls = 0;
  await openCalculationFlow({
    user_id: "fictional", query: "Please explain my marriage timing in detail.", history: [], language: "english",
    reply_surface: "web", birth: {date:"1998-10-18",time:"06:35",location_name:"Jaipur"},
  }, {
    julyChat: true, reviewEnabled: false,
    execute: async () => ({event_timing:{selected:{from:"2027-02",to:"2027-04"}}}),
    generate: async ({messages}) => {
      assert.match(messages[0].content, /English throughout/);
      if (++calls === 1) {
        assert.doesNotMatch(messages[0].content, /July chat format/);
        return {finish_reason:"tool_calls",message:{tool_calls:[{
          id:"one",type:"function",function:{name:"calculate_event_timing",arguments:'{"subject":"self","topic":"marriage"}'}
        }]}};
      }
      assert.equal(messages.at(-1).role,"tool");
      assert.match(messages[0].content,/July chat format/);
      return {finish_reason:"stop",message:{content:"February to April 2027 looks promising."}};
    }
  });
  assert.equal(calls,2);
});

for (const [query, history, expected] of [
  ["Meri shaadi kab hogi?", [], "marriage"],
  ["Shaadi kb hogi", [], "marriage"],
  ["When will I get a job?", [], "career"],
  ["Meri beti ki shaadi kab hogi?", [], null],
  ["Shaadi kb hogi", [{ role:"user",text:"Meri beti ke baare mein batao" }], null],
]) {
  test("Checked self timing before July draft " + query + history.length, async () => {
    const {openCalculationFlow} = await import("../extensions/reviewed-reading/direct/open-calculation-flow.mjs");
    const tools = [];
    const result = await openCalculationFlow({
      user_id:"fictional", language:"hinglish", query, history, reply_surface:"whatsapp",
      birth:{date:"1998-10-18",time:"06:35",location_name:"Jaipur"},
    }, {
      julyChat:true,reviewEnabled:false,
      execute: async (name,args) => {
        tools.push([name,args.subject,args.topic]);
        return {event_timing:{selected:{from:"2027-03",to:"2027-05"}}};
      },
      generate: async ({messages}) => {
        assert.deepEqual(tools,expected ? [["calculate_event_timing","self",expected]] : []);
        if (expected) assert.equal(messages.at(-1).role,"tool");
        return {finish_reason:"stop",message:{content:"Test reply."}};
      },
    });
    assert.equal(result.modelCalls,1);
  });
}
