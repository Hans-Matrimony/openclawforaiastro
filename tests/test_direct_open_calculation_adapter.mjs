import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import {
  openCalculationAnswer,
  openCalculationFailureStage,
} from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { sourceReading, sourceTime, sourceDate } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";
import { confirmedSavedPlace, confirmedUserPlace } from "../extensions/reviewed-reading/direct/self-place-source.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

const env = {
  OPENROUTER_API_KEY: "test",
  ASTROFRIEND_DIRECT_MODE: "production",
  ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
  VEDASTRO_DIRECT_FLOW: "source",
  ASTROFRIEND_OPEN_CALCULATION_FLOW: "1",
  ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "1",
  ASTROFRIEND_READING_WRITER_MODEL: "openai/gpt-6-luna",
  ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "1",
};
const birth = { date: "1998-10-18", time: "06:35", location_name: "Jaipur, Rajasthan, India" };
const value = {
  user_id: "919000009997",
  user_gender: "male",
  query: "How should I plan the workshop?",
  language: "english",
  birth,
  history: [],
  reply_surface: "app",
};
const choice = (content) => ({ finish_reason: "stop", message: { content } });

void test("a separate comma clock repairs only missing self time from the user's source", async () => {
  let calls = 0, readings = 0;
  const result = await openCalculationAnswer({
    ...value, birth: { ...birth, time: "" },
    history: [{ role: "user", text: "9 ,15am" }], query: "Use the time I supplied for my chart.",
  }, {
    env: { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
    makeTools: options => createTools({ ...options, reading: async (name, args) => {
      readings++;
      assert.equal(sourceTime(args.birth_time), "09:15");
      assert.equal(sourceDate(args.birth_date), "18/10/1998");
      return sourceReading(name, args, null, { rawSource: true });
    } }),
    fetchImpl: async () => response(++calls === 1
      ? selected("self", { birth_fields: { time: { message_index: 0, text: "9 ,15am" } } })
      : choice("Here is the calculated chart.")),
  });
  assert.equal(readings, 1);
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
});
const selected = (subject, extra = {}) => ({
  finish_reason: "tool_calls",
  message: {
    tool_calls: [
      {
        id: "c1",
        type: "function",
        function: {
          name: "mcp__VedAstro__get_horoscope_predictions",
          arguments: JSON.stringify({ subject, ...extra }),
        },
      },
    ],
  },
});
const response = (c) => new Response(JSON.stringify({ choices: [c], usage: { cost: 0 } }));

void test("a short voice marriage question uses the real checked calculator before requesting a draft", async () => {
  let modelCalls = 0;
  const result = await directAnswer({ ...value, query: "Shaadi kab hogi?", language: "hinglish", reply_surface: "voice" }, {
    env: {
      ...env,
      ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "0",
      ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
    },
    now: () => new Date("2026-12-22T00:00:00Z"),
    fetchImpl: async (_url, { body }) => {
      modelCalls++;
      const { messages } = JSON.parse(body);
      const calculation = messages.find(({ role, tool_call_id }) =>
        role === "tool" && tool_call_id === "self-event-timing");
      assert.ok(calculation, "The first draft receives timing evidence");
      const { subject, calculation_scope, event_timing } = JSON.parse(calculation.content);
      assert.equal(subject, "self");
      assert.equal(calculation_scope, "marriage");
      const selected = event_timing.selected;
      assert.ok(selected || event_timing.status === "no_qualifying_window");
      const month = (iso) => new Intl.DateTimeFormat("en-IN", {
        month: "long", year: "numeric", timeZone: "UTC",
      }).format(new Date(iso + "-01T00:00:00Z"));
      return response(choice(selected
        ? `${month(selected.from)} se ${month(selected.to)} ke beech shaadi ke sanket hain.`
        : "Abhi shaadi ke samay ka saaf sanket nahi dikh raha."));
    },
  });
  assert.equal(modelCalls, 1);
  assert.equal(result.answer_response_flow, "open_calculation");
  assert.deepEqual(result.answer_reading_tools, ["calculate_event_timing"]);
  assert.match(result.reply, /shaadi/i);
});

void test("a Roman Telugu request for clarification gets the previous answer as context", async () => {
  const priorReply = "Mee chart prakaram ee vishayamlo meeku pattudala undavachu.";
  let checkedPrompt = false;
  const result = await openCalculationAnswer({
    ...value,
    query: "Ardham kala",
    language: "telugish",
    reply_surface: "whatsapp",
    history: [{ role: "assistant", text: priorReply }],
  }, {
    env: { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
    fetchImpl: async (_url, options) => {
      const messages = JSON.parse(options.body).messages;
      const system = messages.find(message => message.role === "system").content;
      assert.match(system, /briefly explain the previous answer in simpler words/);
      assert.match(system, /'ardham kala', 'artham kaledu' and 'naku ardham kala'/);
      assert.ok(JSON.stringify(messages).includes(priorReply));
      checkedPrompt = true;
      return response(choice("Simple ga cheppalante, ibbandi vachina malli prayatnistaru."));
    },
  });
  assert.ok(checkedPrompt);
  assert.deepEqual(result.answer_reading_tools, []);
});

void test("the WhatsApp intake prompt does not reconfirm a labelled birthplace when time is missing", async () => {
  let inspectedPrompt = false;
  await openCalculationAnswer({
    ...value,
    birth: null,
    reply_surface: "whatsapp",
    history: [{ role: "user", text: "Please read my chart." }],
    query: "Date of birth: 10/04/1988\nTime: ?\nPlace of birth: Nandipur",
  }, {
    env: { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
    fetchImpl: async (_url, options) => {
      const messages = JSON.parse(options.body).messages;
      const system = messages.find(message => message.role === "system").content;
      assert.match(system, /Do not echo it back as a yes\/no question, even if another field such as birth time is missing/);
      assert.match(system, /ask once for the specific qualifier that would distinguish it/);
      assert.match(system, /Try the exact village with the already supplied district or state before adding optional landmarks/);
      assert.match(system, /Never present it as a new birthplace or a substitute calculation location/);
      inspectedPrompt = true;
      return response(choice("What district is Nandipur in?"));
    },
  });
  assert.ok(inspectedPrompt);
});

void test("writer receives calculated house scores without standalone outcome labels", async () => {
  let calls = 0;
  let source;
  await openCalculationAnswer(value, {
    env: { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
    makeTools: options => createTools({ ...options, reading: async (name, args) => {
      const result = await sourceReading(name, args, null, { rawSource: true });
      source = JSON.parse(result.content[0].text);
      return result;
    } }),
    fetchImpl: async (_url, options) => {
      if (++calls === 1) {
        return response(selected("self"));
      }
      const packet = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
      const original = source.birth_chart.ashtakavarga_house_bindus;
      assert.equal(Object.keys(packet.chart_factors.house_strengths).length, 12);
      for (const [house, strength] of Object.entries(original)) {
        assert.deepEqual(packet.chart_factors.house_strengths[house], {
          sign: strength.sign, bindus: strength.bindus,
        });
        assert.equal(typeof strength.verdict, "string");
      }
      assert.deepEqual(packet.chart_factors.planets, source.birth_chart.planets);
      assert.deepEqual(packet.traditional_interpretation.areas, source.verdict_signals.map(
        ({ area, positive, negative }) => ({ area, supporting: positive, opposing: negative, factor_balance: positive.length ? (negative.length ? "both_present" : "supporting_only") : (negative.length ? "opposing_only" : "no_factors") }),
      ));
      assert.match(packet.traditional_interpretation.scope, /not verified personal abilities/);
      assert.equal(packet.traditional_interpretation.areas.find(a => a.area === "marriage").factor_balance, "opposing_only");
      assert.equal(packet.traditional_interpretation.areas.find(a => a.area === "career").factor_balance, "both_present");
      assert.equal(Object.hasOwn(packet, "instruction"), false);
      assert.equal(Object.hasOwn(packet.traditional_interpretation.areas[0], "trend"), false);
      return response(choice("Here is the calculated chart."));
    },
  });
  assert.equal(calls, 2);
});

void test("failure diagnostics expose only fixed categories, never source text", () => {
  assert.equal(
    openCalculationFailureStage(Error("Open calculation factual review failed")),
    "review_rejected",
  );
  assert.equal(
    openCalculationFailureStage(new SyntaxError("private provider response")),
    "invalid_model_json",
  );
  assert.equal(
    openCalculationFailureStage(Error("private birth details or API key")),
    "generation_failed",
  );
});

void test("Luna has room for reasoning and visible review JSON without changing Qwen requests", async () => {
  for (const model of ["openai/gpt-6-luna", "qwen/qwen3-next-80b-a3b-instruct"]) {
    const calls = [];
    await openCalculationAnswer(value, {
      env: { ...env, ASTROFRIEND_READING_WRITER_MODEL: model, ASTROFRIEND_REVIEW_MODEL: model },
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        calls.push(body);
        if (model === "openai/gpt-6-luna") {
          assert.deepEqual(body.reasoning, { effort: "low" });
          assert.equal(body.max_tokens, body.response_format ? 1600 : 2400);
        } else {
          assert.equal(body.reasoning, undefined);
        }
        return response(
          choice(
            body.response_format
              ? '{"ok":true,"issues":[]}'
              : "Which workshop topic interests you?",
          ),
        );
      },
    });
    assert.equal(calls.length, 2);
  }
});

for (const supplied of [true, false]) {
  test(`embedded birth form accepts only an exact user substring: ${supplied}`, async () => {
    let calls = 0,
      readings = 0;
    const form = "16-02-2001, 12:00am, Ghaziabad,Uttar Pradesh";
    await openCalculationAnswer(
      { ...value, query: form + ". Midnight 16 February shuru hote hi. Ab batao." },
      {
        env,
        makeTools: (options) =>
          createTools({
            ...options,
            reading: async (name, args) => {
              readings++;
              assert.equal(args.location_name, "Ghaziabad,Uttar Pradesh");
              return sourceReading(name, args, null, { rawSource: true });
            },
          }),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (++calls === 1) {
            return response(
              selected("other", {
                birth_message_index: -1,
                birth_form_text: supplied ? form : "16-02-2001, 12:00am, Delhi",
              }),
            );
          }
          if (!body.response_format) {
            const evidence = JSON.parse(body.messages.at(-1).content);
            assert.equal(evidence.status === "retry_arguments", !supplied);
          }
          return response(
            choice(body.response_format ? '{"ok":true,"issues":[]}' : "Here is the response."),
          );
        },
      },
    );
    assert.equal(readings, supplied ? 1 : 0);
  });
}

for (const error of ["subject", "source_index", "form_copy"]) test(`birth argument ${error} is corrected internally without restarting collection`, async () => {
  let calls=0, readings=0;
  const form="18-04-1996, 3:00 AM, Jaipur Rajasthan";
  const history=[{role:"user",text:"Mere bete ki shaadi kab hogi?"},{role:"user",text:form},{role:"assistant",text:"Details mil gayi."}];
  const result=await openCalculationAnswer({...value,query:"Haan ab batao",history},{env,
    makeTools: options=>createTools({...options,reading:async(name,args)=>{
      readings++;assert.equal(args.location_name,"Jaipur Rajasthan");
      return sourceReading(name,args,null,{rawSource:true});
    }}),
    fetchImpl:async(url,options)=>{
      const body=JSON.parse(options.body);calls++;
      if(calls<=2){
        if(calls===2){
          const result=JSON.parse(body.messages.at(-1).content);
          assert.equal(result.status,"retry_arguments");
          assert.match(result.reason,/argument|indexed/i);
        }
        return response(selected(calls===1&&error==="subject"?undefined:"other",{
          birth_message_index:calls===1&&error==="source_index"?2:1,
          birth_form_text:calls===1&&error==="form_copy"?"18-04-1996, 3:00 AM, Delhi":form
        }));
      }
      if(!body.response_format)assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
      return response(choice(body.response_format?'{"ok":true,"issues":[]}':"Here is the calculated answer."));
    }
  });
  assert.equal(readings,1);
  assert.equal(result.answer_outcome,"answered");
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
});

test("car argument errors are retryable and corrected purchase reaches the real calculator", async () => {
  let calls = 0,
    readings = 0;
  const result = await openCalculationAnswer(
    { ...value, query: "main nayi car kab tak khareed paunga" },
    {
      env,
      now: () => new Date("2026-11-30T10:00:00Z"),
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => {
            readings++;
            return sourceReading(name, args, null, { rawSource: true });
          },
        }),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        calls++;
        if (calls <= 3) {
          if (calls > 1) {
            const error = JSON.parse(body.messages.at(-1).content);
            assert.equal(error.status, "retry_arguments");
            assert.match(error.reason, /Retry/);
          }
          const args =
            calls === 1
              ? { topic: "vehicle purchase", event: "buying a new car" }
              : calls === 2
                ? { topic: "vehicle", event: "vehicle purchase" }
                : { topic: "vehicle", event: "purchase" };
          const turn = selected("self", args);
          turn.message.tool_calls[0].function.name = "calculate_event_timing";
          return response(turn);
        }
        if (!body.response_format) {
          const evidence = JSON.parse(body.messages.at(-1).content);
          assert.equal(evidence.calculation_scope, "vehicle");
          assert.ok(evidence.event_timing);
          if (!evidence.event_timing.selected) {
            assert.equal(evidence.event_timing.horizon, undefined);
            assert.match(evidence.event_timing.interpretation, /not a negative forecast/);
          }
          assert.ok(
            !["unsupported_topic", "unsupported_event"].includes(evidence.event_timing.status),
          );
        }
        return response(
          choice(
            body.response_format
              ? '{"ok":true,"issues":[]}'
              : "Here is the calculated car purchase period.",
          ),
        );
      },
    },
  );
  assert.equal(readings, 1);
  assert.deepEqual(result.answer_reading_tools, ["calculate_event_timing"]);
});

for (const surface of ["app", "web", "whatsapp"]) {
  test(`${surface} calculates a relative's timing after an inline midnight form and confirmations`, async () => {
    let calls = 0,
      readings = 0;
    const history = [
      { role: "user", text: "mere bete ki shaadi kb hogi" },
      { role: "assistant", text: "Please share his birth details." },
      { role: "user", text: "16-02-2001, 12:00am, Ghaziabad,Uttar Pradesh" },
      { role: "assistant", text: "Was that midnight at the start of 16 February?" },
      { role: "user", text: "midnight" },
      { role: "assistant", text: "Please confirm the date boundary." },
      { role: "user", text: "16 feb shuru hote hi tha" },
      { role: "assistant", text: "Understood." },
    ];
    const result = await openCalculationAnswer(
      { ...value, reply_surface: surface, query: "haa ab batao", history },
      {
        env,
        now: () => new Date("2026-11-30T10:00:00Z"),
        makeTools: (options) =>
          createTools({
            ...options,
            reading: async (name, args) => {
              readings++;
              assert.equal(args.birth_date, "16-02-2001");
              assert.equal(args.birth_time, "12:00am");
              assert.equal(args.location_name, "Ghaziabad,Uttar Pradesh");
              return sourceReading(name, args, null, { rawSource: true });
            },
          }),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (++calls === 1) {
            const turn = selected("other", {
              birth_message_index: 2,
              topic: "marriage",
              event: "marriage",
            });
            turn.message.tool_calls[0].function.name = "calculate_event_timing";
            return response(turn);
          }
          if (!body.response_format) {
            const evidence = JSON.parse(body.messages.at(-1).content);
            assert.equal(evidence.subject, "other");
            assert.ok(evidence.event_timing);
            assert.notEqual(evidence.status, "unavailable");
          }
          return response(
            choice(
              body.response_format
                ? '{"ok":true,"issues":[]}'
                : "Here is your son's calculated marriage outlook.",
            ),
          );
        },
      },
    );
    assert.equal(readings, 1);
    assert.deepEqual(result.answer_reading_tools, ["calculate_event_timing"]);
  });
}

for (const surface of ["app", "web", "whatsapp"]) {
  test(`${surface} calculates a named relative after a reordered multiline form, confirmation and retry`, async () => {
    let calls = 0,
      readings = 0;
    const history = [
      { role: "user", text: "mere bete ki shaadi kb hogi" },
      { role: "assistant", text: "Please share his birth details." },
      { role: "user", text: "03-01-2002\nDELHI\n3:00 AM\nRIHAN" },
      { role: "assistant", text: "Is Rihan your son, born 3 January 2002?" },
      { role: "user", text: "HMM" },
      { role: "assistant", text: "Please confirm 3 January 2002, 3 AM, Delhi." },
      { role: "user", text: "haan" },
      { role: "assistant", text: "The calculation could not be retrieved." },
    ];
    const result = await openCalculationAnswer(
      { ...value, reply_surface: surface, query: "dUBRA KRO", history },
      {
        env,
        now: () => new Date("2026-11-30T10:00:00Z"),
        makeTools: (options) =>
          createTools({
            ...options,
            reading: async (name, args) => {
              readings++;
              assert.equal(args.birth_date, "03-01-2002");
              assert.equal(args.birth_time, "3:00 AM");
              assert.equal(args.location_name, "DELHI");
              return sourceReading(name, args, null, { rawSource: true });
            },
          }),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (++calls === 1) {
            const turn = selected("other", {
              birth_message_index: 2,
              birth_form_text: "03-01-2002\nDELHI\n3:00 AM",
              topic: "marriage",
              event: "marriage",
            });
            turn.message.tool_calls[0].function.name = "calculate_event_timing";
            return response(turn);
          }
          if (!body.response_format) {
            const evidence = JSON.parse(body.messages.at(-1).content);
            assert.equal(evidence.subject, "other");
            assert.doesNotMatch(evidence.interpretation, /person returning|legal outcome|unblock/);
            assert.ok(evidence.event_timing);
            assert.notEqual(evidence.status, "unavailable");
          }
          return response(
            choice(
              body.response_format
                ? '{"ok":true,"issues":[]}'
                : "Here is your son's calculated marriage outlook.",
            ),
          );
        },
      },
    );
    assert.equal(readings, 1);
    assert.deepEqual(result.answer_reading_tools, ["calculate_event_timing"]);
  });
}

for (const surface of ["app", "web", "whatsapp"]) {
  test(`${surface} bypasses legacy routing, preserves history, quotes and memory without writing`, async () => {
    let count = 0;
    const result = await directAnswer(
      {
        ...value,
        reply_surface: surface,
        reply_to: "A quoted earlier question",
        history: [{ role: "user", text: "I prefer short answers" }],
      },
      {
        env,
        makeMemory: () => ({
          read: async () => ["[preference] quiet work environment"],
          write: () => assert.fail("No write requested"),
        }),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          assert.equal(body.temperature, undefined);
          if (count++ === 0) {
            assert.ok(body.tools);
            const context = JSON.parse(body.messages[1].content);
            assert.equal(context.history[0].text, "I prefer short answers");
            assert.equal(context.quoted_message, "A quoted earlier question");
            assert.match(context.saved_context[0], /quiet/);
            return response(
              choice("Keep one quiet workspace and start with your most important task."),
            );
          }
          return response(choice('{"ok":true,"issues":[]}'));
        },
      },
    );
    assert.equal(count, 2);
    assert.equal(result.answer_response_flow, "open_calculation");
  });
}

test("self calculations pin authenticated birth instead of model supplied replacements", async () => {
  let calls = 0,
    readings = 0;
  await openCalculationAnswer(value, {
    env,
    makeTools: (options) =>
      createTools({
        ...options,
        reading: async (name, args) => {
          readings++;
          assert.equal(args.birth_date, birth.date);
          assert.equal(args.birth_time, birth.time);
          assert.equal(args.location_name, birth.location_name);
          return sourceReading(name, args, null, { rawSource: true });
        },
      }),
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      if (++calls === 1) {
        return response(
          selected("self", {
            birth_date: "2000-01-01",
            birth_time: "12:00",
            location_name: "Delhi, India",
          }),
        );
      }
      if (!body.response_format) {
        assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
        assert.ok(!body.messages.at(-1).content.includes("Do not generate the companion"));
      }
      return response(
        choice(
          body.response_format ? '{"ok":true,"issues":[]}' : "Here is the chart interpretation.",
        ),
      );
    },
  });
  assert.equal(readings, 1);
});

test("another person can use their user-authored earlier birth form without borrowing self", async () => {
  let calls = 0,
    readings = 0;
  const text = "My son\nBirth date: 2001-02-03\nBirth time: 08:15\nPlace: Delhi, India";
  await openCalculationAnswer(
    { ...value, query: "When will my son marry?", history: [{ role: "user", text }] },
    {
      env,
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => {
            readings++;
            assert.equal(args.birth_date, "2001-02-03");
            assert.equal(args.birth_time, "08:15");
            assert.equal(args.location_name, "Delhi, India");
            return sourceReading(name, args, null, { rawSource: true });
          },
        }),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          return response(selected("other", { birth_message_index: 0 }));
        }
        return response(
          choice(body.response_format ? '{"ok":true,"issues":[]}' : "Your son has his own chart."),
        );
      },
    },
  );
  assert.equal(readings, 1);
});

for (const subject of ["self", "other"]) {
  test(`missing ${subject} details cannot execute invented birth arguments`, async () => {
    let calls = 0;
    await openCalculationAnswer(
      { ...value, birth: null },
      {
        env,
        makeTools: () => assert.fail("Unconfirmed details must not reach calculator"),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (++calls === 1) {
            return response(
              selected(subject, {
                birth_date: "2000-01-01",
                birth_time: "12:00",
                location_name: "Delhi, India",
              }),
            );
          }
          if (!body.response_format) {
            assert.match(body.messages.at(-1).content, /missing/);
          }
          return response(
            choice(
              body.response_format
                ? '{"ok":true,"issues":[]}'
                : "Please share the birth date, time and birthplace.",
            ),
          );
        },
      },
    );
  });
}

test("assistant supplied birth data cannot become another persons confirmed profile", async () => {
  let calls = 0;
  await openCalculationAnswer(
    {
      ...value,
      history: [
        {
          role: "assistant",
          text: "Birth date: 2001-02-03\nBirth time: 08:15\nPlace: Delhi, India",
        },
      ],
    },
    {
      env,
      makeTools: () => assert.fail("Assistant facts are not confirmation"),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          return response(selected("other", { birth_message_index: 0 }));
        }
        return response(
          choice(
            body.response_format
              ? '{"ok":true,"issues":[]}'
              : "Please confirm their birth details.",
          ),
        );
      },
    },
  );
});

test("memory outage keeps the conversation available and never claims a successful save", async () => {
  let calls = 0;
  await directAnswer(
    { ...value, query: "Please remember I prefer short answers" },
    {
      env,
      makeMemory: () => ({
        read: async () => {
          throw Error("offline");
        },
        write: async () => {
          throw Error("offline");
        },
      }),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (calls++ === 0) {
          assert.equal(JSON.parse(body.messages[1].content).memory_update_status, "unavailable");
          return response(
            choice("I can keep this reply short, but could not save that preference."),
          );
        }
        return response(choice('{"ok":true,"issues":[]}'));
      },
    },
  );
});

test("provider errors do not enter the legacy unreviewed path", async () => {
  let calls = 0;
  await assert.rejects(
    directAnswer(value, {
      env,
      makeMemory: () => ({ read: async () => [] }),
      fetchImpl: async () => {
        calls++;
        return new Response(JSON.stringify({ error: { message: "unavailable" } }), { status: 503 });
      },
    }),
    { code: "model_http_503" },
  );
  assert.equal(calls, 2);
});

for (const status of [429, 503]) {
  test(`open calculation recovers a transient ${status} and counts the retry`, async () => {
    let calls = 0;
    const result = await openCalculationAnswer(value, {
      env,
      fetchImpl: async () => {
        calls++;
        if (calls === 1) return new Response('temporarily unavailable', {status, headers: {'retry-after': '0'}});
        return Response.json({choices: [choice(calls === 2 ? 'Take one small step today.' : '{"ok":true,"issues":[],"outcome":"answered"}')]});
      },
    });
    assert.equal(calls, 3);
    assert.equal(result.answer_model_calls, calls);
    assert.match(result.reply, /small step/);
  });
}

test('non-transient and non-JSON provider errors retain safe status without replay', async () => {
  let calls = 0;
  await assert.rejects(openCalculationAnswer(value, {env, fetchImpl: async () => {
    calls++;
    return new Response('<html>upstream auth problem</html>', {status: 401});
  }}), {code: 'model_http_401'});
  assert.equal(calls, 1);
});

for (const mode of ["app", "web", "whatsapp", "natural", "invented", "assistant"]) {
  test(`split birth answers retain provenance and calculate: ${mode}`, async () => {
    let calls = 0,
      readings = 0;
    const valid = !["invented", "assistant"].includes(mode);
    const history = [
      { role: "user", text: "Mere bete ki shaadi kab hogi?" },
      { role: "user", text: "Uski date 3 January 2002 hai" },
      { role: "assistant", text: "Time aur birthplace?" },
      { role: mode === "assistant" ? "assistant" : "user", text: "Delhi mein hua tha" },
      { role: "user", text: "3:00 AM" },
      { role: "assistant", text: "Please repeat the details" },
    ];
    const result = await openCalculationAnswer(
      { ...value, history, query: mode === "natural" ? "Subah 3 baje" : "3:00 AM tha, ab batao", reply_surface: ["app", "web", "whatsapp"].includes(mode) ? mode : "app" },
      {
        env,
        makeTools: (options) =>
          createTools({
            ...options,
            reading: async (name, args) => {
              readings++;
              assert.equal(args.location_name, "Delhi");
              assert.equal(args.birth_time, "3:00 AM");
              assert.equal(args.birth_date, "3/1/2002");
              return sourceReading(name, args, null, { rawSource: true });
            },
          }),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (++calls === 1) {
            const turn = selected("other", {
              topic: "marriage",
              event: "marriage",
              birth_fields: {
                date: { message_index: 1, text: "3 January 2002" },
                time: { message_index: 6, text: mode === "natural" ? "Subah 3 baje" : "3:00 AM" },
                place: { message_index: 3, text: mode === "invented" ? "Jaipur" : "Delhi" },
              },
            });
            turn.message.tool_calls[0].function.name = "calculate_event_timing";
            return response(turn);
          }
          if (!body.response_format) {
            const evidence = JSON.parse(body.messages.at(-1).content);
            assert.equal(evidence.status === "retry_arguments", !valid);
            if (valid) {
              assert.ok(evidence.event_timing);
            }
          }
          return response(
            choice(body.response_format ? '{"ok":true,"issues":[]}' : "Here is the answer."),
          );
        },
      },
    );
    assert.equal(readings, valid ? 1 : 0);
    assert.ok(result.reply);
  });
}

void test("an unresolved saved place requests source arguments then calculates the supplied correction", async () => {
  let calls = 0,
    readings = 0;
  const corrected = "Madhubani district Madhubani Bihar India";
  const saved = { ...birth, location_name: "Unresolved Fictional Village" };
  const result = await openCalculationAnswer(
    { ...value, birth: saved, query: corrected },
    {
      env,
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => {
            readings++;
            assert.equal(args.location_name, corrected);
            assert.equal(args.birth_date, saved.date);
            assert.equal(args.birth_time, saved.time);
            return sourceReading(name, args, null, { rawSource: true });
          },
        }),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          return response(selected("self", { location_name: corrected }));
        }
        if (calls === 2) {
          assert.equal(JSON.parse(body.messages.at(-1).content).status, "retry_arguments");
          assert.equal(readings, 0);
          return response(
            selected("self", { birth_fields: { place: { message_index: -1, text: corrected } } }),
          );
        }
        if (!body.response_format) {
          assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
        }
        return response(
          choice(
            body.response_format ? '{"ok":true,"issues":[]}' : "Here is the calculated reading.",
          ),
        );
      },
    },
  );
  assert.equal(readings, 1);
  assert.equal(
    saved.location_name,
    "Unresolved Fictional Village",
    "calculation does not write the profile",
  );
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
});

void test("a source-backed alias for the saved birthplace reuses it without another confirmation", async () => {
  const saved = { ...birth, location_name: "Jamhar, Mahasamund, Chhattisgarh" };
  for (const [place, same] of [["Gram जम्हर Pithora distict Mahasamund", true], ["Pithora, Mahasamund, Chhattisgarh", false]]) {
    let calls = 0;
    let readings = 0;
    const result = await openCalculationAnswer(
      { ...value, birth: saved, query: "Haan", history: [{ role: "user", text: place }] },
      {
        env,
        makeTools: (options) => createTools({
          ...options,
          reading: async (name, args) => {
            readings++;
            assert.equal(args.location_name, saved.location_name);
            return sourceReading(name, args, null, { rawSource: true });
          },
        }),
        fetchImpl: async (_url, options) => {
          const body = JSON.parse(options.body);
          if (++calls === 1) {
            return response(selected("self", { birth_fields: { place: { message_index: 0, text: place } } }));
          }
          if (!body.response_format && !same) {
            const tool = body.messages.find(message => message.role === "tool");
            assert.equal(JSON.parse(tool.content).status, "confirmation_required", place);
          }
          return response(choice(body.response_format ? '{"ok":true,"issues":[]}' : "Here is the requested reading."));
        },
      },
    );
    assert.equal(readings, same ? 1 : 0, place);
    assert.equal(result.answer_outcome, same ? "answered" : "needs_details", place);
  }
});

void test("a source-backed confirmed birthplace correction is used for the current reading", async () => {
  const previousBirth = { ...birth, location_name: "Jaipur, Rajasthan, India" };
  const question = { role: "assistant", text: "Kya aapka janm-sthan **Titnwar, Udaipurwati, Jhunjhunu, Rajasthan** hai?" };
  const history = [{ role: "user", text: "Titnwar" }, question];
  let calls = 0;
  let readings = 0;
  const result = await openCalculationAnswer({
    ...value, birth: previousBirth, query: "Ha", history,
    profile_update_status: "needs_confirmation", language: "hinglish",
  }, {
    env: { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
    makeTools: options => createTools({ ...options, reading: async (name, args) => {
      readings++;
      assert.equal(args.location_name, "Titnwar");
      return sourceReading(name, args, null, { rawSource: true });
    } }),
    fetchImpl: async () => response(++calls === 1 ? selected("self") : choice("Yeh aapki kundli ka saar hai.")),
  });
  assert.equal(readings, 1);
  assert.equal(result.answer_outcome, "answered");
  assert.equal(previousBirth.location_name, "Jaipur, Rajasthan, India");
  for (const candidate of ["Jaipur", "Titnwar, Punjab", "My son's birthplace is Titnwar"]) {
    assert.equal(confirmedUserPlace({query:"Ha",history:[{role:"user",text:candidate},question]}, indiaPlace), null);
  }
  assert.equal(confirmedUserPlace({query:"Ha",history:[question]}, indiaPlace), null);
  assert.equal(confirmedUserPlace({query:"Nahi",history}, indiaPlace), null);
});

void test("an affirmative reply about the same saved place resumes the pending reading", async () => {
  let calls = 0;
  let readings = 0;
  const result = await openCalculationAnswer({
    ...value,
    birth: { ...birth, location_name: "Jamhar, Mahasamund, Chhattisgarh" },
    query: "Haan",
    history: [
      { role: "user", text: "Meri kundli ke baare mein batao. Janam-sthan Gram Jamhar." },
      { role: "assistant", text: "Kya aapka janam-sthan Gram Jamhar, Pithora tehsil, Mahasamund district, Chhattisgarh hi hai?" },
    ],
    profile_update_status: "needs_confirmation",
    language: "hinglish",
  }, {
    env: { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
    makeTools: options => createTools({ ...options, reading: async (name, args) => {
      readings++;
      return sourceReading(name, args, null, { rawSource: true });
    } }),
    fetchImpl: async () => response(++calls === 1 ? selected("self") : choice("Yeh aapki kundli ka saar hai.")),
  });
  assert.equal(readings, 1);
  assert.equal(result.answer_outcome, "answered");
  const saved = "Jamhar, Mahasamund, Chhattisgarh";
  for (const [query, text] of [
    ["Haan", "Kya aapka janam-sthan Pithora, Mahasamund, Chhattisgarh hi hai?"],
    ["Haan", "Kya aapka janam-sthan Jamhar ya Pithora hai?"],
    ["Nahi", "Kya aapka janam-sthan Gram Jamhar, Pithora, Mahasamund, Chhattisgarh hai?"],
  ]) {
    assert.equal(confirmedSavedPlace({query, history:[{role:"assistant", text}]}, saved, indiaPlace), false);
  }
});

void test("a mismatched source index requests corrected arguments rather than repeated birth details", async () => {
  let calls = 0,
    readings = 0;
  const result = await openCalculationAnswer(
    {
      ...value,
      birth: null,
      query: "Mumbai Maharashtra me",
      history: [{ role: "user", text: "15031992 12.12 pm Mumbai Maharashtra" }],
    },
    {
      env,
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => {
            readings++;
            assert.equal(args.location_name, "Mumbai Maharashtra");
            return sourceReading(name, args, null, { rawSource: true });
          },
        }),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        calls++;
        if (calls <= 2) {
          if (calls === 2) {
            const evidence = JSON.parse(body.messages.at(-1).content);
            assert.equal(evidence.status, "retry_arguments");
            assert.equal(evidence.field, "place");
            assert.match(evidence.reason, /not evidence that the user omitted/);
            assert.equal(readings, 0);
          }
          return response(
            selected("self", {
              birth_fields: {
                date: { message_index: 0, text: "15031992" },
                time: { message_index: 0, text: "12.12 pm" },
                place: {
                  message_index: calls === 1 ? 1 : 0,
                  text: calls === 1 ? "Mumbai Maharashtra India" : "Mumbai Maharashtra",
                },
              },
            }),
          );
        }
        return response(
          choice(
            body.response_format ? '{"ok":true,"issues":[]}' : "Here is the calculated reading.",
          ),
        );
      },
    },
  );
  assert.equal(readings, 1);
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
});

void test("a user repeating the saved birthplace with a conversational Hindi suffix can calculate", async () => {
  const saved = { ...birth, location_name: "kanpur" };
  for (const [place, expectedReadings] of [["kanpur main", 1], ["kanpur Dehat main", 0]]) {
    let calls = 0, readings = 0;
    const result = await openCalculationAnswer({
      ...value,
      birth: saved,
      history: [{ role: "assistant", text: "Aapka janam kahan hua?" },
        { role: "user", text: `Haan yah hai janam ${place}` }],
      query: "Haanji",
    }, {
      env: { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
      makeTools: (options) => createTools({ ...options, reading: async (name, args) => {
        readings++;
        assert.equal(args.location_name, saved.location_name);
        return sourceReading(name, args, null, { rawSource: true });
      } }),
      fetchImpl: async () => response(++calls === 1
        ? selected("self", { birth_fields: { place: { message_index: 1, text: place } } })
        : choice("Here is the calculated chart.")),
    });
    assert.equal(readings, expectedReadings, place);
    assert.equal(result.answer_reading_tools.includes("get_horoscope_predictions"), Boolean(expectedReadings), place);
  }
});

for (const missing of ["date", "time", "place"]) test(`partial relative fields request only missing ${missing}, without using the parent profile`, async () => {
  let calls = 0;
  const fields = {date:{message_index:1,text:"18 April 1996"},time:{message_index:2,text:"Subah 3 baje"},place:{message_index:-1,text:"Jaipur Rajasthan"}};
  delete fields[missing];
  const history=[{role:"user",text:"Mere bete ki shaadi kab hogi?"},missing === "date" ? {role:"assistant",text:"Tareekh?"} : {role:"user",text:"18 April 1996"},missing === "time" ? {role:"assistant",text:"Samay?"} : {role:"user",text:"Subah 3 baje"}];
  const result = await openCalculationAnswer({...value, query:missing === "place" ? "Haan" : "Jaipur Rajasthan", history}, {
    env,
    makeTools: () => {throw Error("Incomplete relative details cannot calculate");},
    fetchImpl: async (url, options) => {
      const body=JSON.parse(options.body);
      if (++calls===1) return response(selected("other",{birth_fields:fields}));
      if (!body.response_format) {
        const evidence=JSON.parse(body.messages.at(-1).content);
        assert.equal(evidence.status,"needs_birth_details");
        assert.deepEqual(evidence.fields,[missing]);
      }
      return response(choice(body.response_format ? '{"ok":true,"issues":[],"outcome":"needs_details"}' : "Please clarify the missing field."));
    }
  });
  assert.equal(result.answer_outcome,"needs_details");
});

void test("an ambiguous relative clock retains the supplied date and place", async () => {
  let calls = 0;
  const result = await openCalculationAnswer({ ...value,
    query: "Jaipur Rajasthan",
    history: [{role:"user",text:"Mere bete ki shaadi kab hogi?"}, {role:"user",text:"18 April 1996"}, {role:"user",text:"3:30 AM ya PM yaad nahi"}]
  }, { env,
    makeTools: () => { throw Error("Ambiguous clock must not execute a calculator"); },
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      if (++calls === 1) return response(selected("other", {birth_fields:{
        date:{message_index:1,text:"18 April 1996"},
        time:{message_index:2,text:"3:30 AM ya PM"},
        place:{message_index:-1,text:"Jaipur Rajasthan"}
      }}));
      if (!body.response_format) assert.deepEqual(JSON.parse(body.messages.at(-1).content).fields, ["time"]);
      return response(choice(body.response_format ? '{"ok":true,"issues":[],"outcome":"needs_details"}' : "Tareekh aur jagah mil gayi hai. Samay subah tha ya dopahar?"));
    }
  });
  assert.equal(result.answer_outcome,"needs_details");
  assert.deepEqual(result.answer_reading_tools,[]);
});

for (const time of ["12.12 pm", "3-20 pm", "Subah 3 baje", "shaam 6.45 baje"]) test(`self birth fragments accumulate across tool calls without a saved profile: ${time}`, async () => {
  let calls = 0,
    readings = 0;
  const history = [
    { role: "user", text: "15031992" },
    { role: "user", text: time },
  ];
  const result = await openCalculationAnswer(
    { ...value, birth: null, history, query: "Mumbai Maharashtra" },
    {
      env,
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => {
            readings++;
            assert.equal(args.birth_date, "15031992");
            assert.equal(args.birth_time, ["12.12 pm", "3-20 pm"].includes(time) ? time : time.startsWith("Subah") ? "03:00" : "18:45");
            return sourceReading(name, args, null, { rawSource: true });
          },
        }),
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1)
          return response(
            selected("self", { birth_fields: { date: { message_index: 0, text: "15031992" } } }),
          );
        if (calls === 2) {
          assert.deepEqual(JSON.parse(body.messages.at(-1).content).fields, ["time", "place"]);
          return response(
            selected("self", {
              birth_fields: {
                time: { message_index: 1, text: time },
                place: { message_index: -1, text: "Mumbai Maharashtra" },
              },
            }),
          );
        }
        if (!body.response_format)
          assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
        return response(
          choice(
            body.response_format ? '{"ok":true,"issues":[]}' : "Here is the calculated answer.",
          ),
        );
      },
    },
  );
  assert.equal(readings, 1);
  assert.ok(result.answer_reading_tools.includes("get_horoscope_predictions"));
});

void test("a partner profile is withheld and self calculation uses only the user's own source fields", async () => {
  const history = [
    { role: "user", text: "Mera name Rohan h, meri girlfriend ka name Nisha h" },
    { role: "user", text: "Meri birth date 18-10-1998, Jaipur India" },
    { role: "user", text: "Mera birth time subah 6:35 AM" },
  ];
  const input = {
    ...value,
    user_name: "Nisha",
    user_gender: "female",
    history,
    birth: { date: "1994-06-03", time: "10:10", location_name: "Mumbai" },
  };
  const before = structuredClone(input);
  let calls = 0,
    readings = 0;
  await openCalculationAnswer(input, {
    env,
    makeTools: (options) =>
      createTools({
        ...options,
        reading: async (name, args) => {
          readings++;
          assert.equal(args.birth_date, "18-10-1998");
          assert.equal(args.birth_time, "6:35 AM");
          assert.equal(args.location_name, "Jaipur India");
          return sourceReading(name, args, null, { rawSource: true });
        },
      }),
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      if (++calls === 1) {
        const envelope = JSON.parse(body.messages.find((m) => m.role === "user").content);
        assert.equal(envelope.profile.birth, null);
        assert.equal(envelope.profile.ownership_conflict.stored_profile_name, "Nisha");
        assert.equal(envelope.user_context.name, "Rohan");
        assert.equal(envelope.user_context.gender, "unknown");
        return response(
          selected("self", {
            birth_fields: {
              date: { message_index: 1, text: "18-10-1998" },
              time: { message_index: 2, text: "6:35 AM" },
              place: { message_index: 1, text: "Jaipur India" },
            },
          }),
        );
      }
      return response(
        choice(
          body.response_format ? '{"ok":true,"issues":[]}' : "Here is the calculated reading.",
        ),
      );
    },
  });
  assert.equal(readings, 1);
  assert.deepEqual(input, before, "Ownership handling must not mutate the saved/request profile");
});

void test("a conflicted profile without own birth fields requests missing fields without calculating the partner chart", async () => {
  let calls = 0;
  const result = await openCalculationAnswer(
    {
      ...value,
      user_name: "Nisha",
      user_gender: "female",
      history: [{ role: "user", text: "My name is Rohan. My girlfriend is Nisha." }],
    },
    {
      env,
      makeTools: () => {
        throw Error("Partner's stored birth must not be used");
      },
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) return response(selected("self"));
        if (!body.response_format)
          assert.deepEqual(JSON.parse(body.messages.at(-1).content).fields, [
            "date",
            "time",
            "place",
          ]);
        return response(
          choice(
            body.response_format
              ? '{"ok":true,"issues":[],"outcome":"needs_details"}'
              : "Your saved birth form belongs to Nisha. Please share your own date, time and birthplace.",
          ),
        );
      },
    },
  );
  assert.equal(result.answer_outcome, "needs_details");
  assert.deepEqual(result.answer_reading_tools, []);
});

