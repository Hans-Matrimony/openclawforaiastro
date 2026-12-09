import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import {
  formatOpenCalculationBubbles,
  openCalculationAnswer,
} from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { sourceReading } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

const env = {
  OPENROUTER_API_KEY: "test",
  ASTROFRIEND_DIRECT_MODE: "production",
  ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
  VEDASTRO_DIRECT_FLOW: "source",
  ASTROFRIEND_OPEN_CALCULATION_FLOW: "1",
  ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "1",
  ASTROFRIEND_READING_WRITER_MODEL: "openai/gpt-6-luna",
};
const birth = { date: "1998-10-18", time: "06:35", location_name: "Jaipur, India" };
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

void test("memory opt-out preserves explicitly supplied birth context and calculation", async () => {
  let calls = 0,
    readings = 0;
  const result = await directAnswer(
    { ...value, query: "Explain my career chart. Do not use saved memory." },
    {
      env,
      makeMemory: () => assert.fail("Memory opt-out must not read or write memory"),
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        assert.match(body.messages[0].content, /not the supplied profile/u);
        if (++calls === 1) {
          const context = JSON.parse(body.messages[1].content);
          assert.deepEqual(context.profile.birth, birth);
          assert.deepEqual(context.saved_context, []);
          return response(selected("self"));
        }
        if (!body.response_format) {
          const evidence = JSON.parse(body.messages.at(-1).content);
          assert.ok(evidence.chart_factors);
          readings++;
        }
        return response(
          choice(
            body.response_format ? '{"ok":true,"issues":[]}' : "The career factors are mixed.",
          ),
        );
      },
    },
  );
  assert.equal(readings, 1);
  assert.deepEqual(result.answer_reading_tools, ["get_horoscope_predictions"]);
});

void test("failure diagnostics never include arbitrary upstream error text", async (t) => {
  const logged = [];
  t.mock.method(console, "warn", (text) => logged.push(text));
  await assert.rejects(
    openCalculationAnswer(value, {
      env,
      fetchImpl: async () => {
        throw Error("private upstream response and birth details");
      },
    }),
    (error) => error.code === "open_calculation_failed",
  );
  assert.deepEqual(logged, ["[open-calculation] generation_failed"]);
});

for (const truncated of [false, true]) {
  test(`review has reasoning headroom and rejects incomplete verdicts: ${truncated}`, async () => {
    let calls = 0;
    const run = openCalculationAnswer(value, {
      env,
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        calls++;
        if (!body.response_format) {
          return response(choice("Start with a short workshop outline."));
        }
        assert.equal(body.max_tokens, 2000);
        return response({
          ...choice('{"ok":true,"issues":[]}'),
          finish_reason: truncated ? "length" : "stop",
        });
      },
    });
    if (truncated) {
      await assert.rejects(run, /Incomplete open calculation review/);
    } else {
      assert.match((await run).reply, /workshop/);
    }
    assert.equal(calls, 2);
  });
}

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
            assert.equal(evidence.chart_factors.chart_type, "Rasi/D1");
            assert.equal(evidence.chart_factors.planets.length, 9);
            assert.ok(evidence.chart_factors.active_periods.major.lord);
            assert.ok(evidence.current_period_basis.major);
            assert.ok(evidence.current_period_basis.minor);
            assert.match(evidence.event_timing.interpretation, /period boundaries as event dates/);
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
    { code: "open_calculation_failed" },
  );
  assert.equal(calls, 1);
});

for (const mode of ["app", "web", "whatsapp", "invented", "assistant"]) {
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
      { ...value, history, query: "3:00 AM tha, ab batao", reply_surface: valid ? mode : "app" },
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
                time: { message_index: 6, text: "3:00 AM" },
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
for (const outage of [false, true]) {
  test(`main calculation flow retrieves dev examples before writing and review; outage=${outage}`, async () => {
    let calls = 0,
      retrievals = 0;
    const devEnv = {
      ...env,
      ASTROFRIEND_DIRECT_MODE: undefined,
      ASTROFRIEND_DIRECT_ENVIRONMENT: undefined,
      VEDASTRO_DIRECT_ENVIRONMENT: "development",
      ASTROFRIEND_DEV_INTERPRETATION_RAG: "1",
      ASTROFRIEND_DEV_INTERPRETATION_COLLECTION: "dev_interpretation_examples_v1",
      QDRANT_URL: "https://qdrant.invalid",
      QDRANT_API_KEY: "test",
    };
    const result = await openCalculationAnswer(
      { ...value, query: "What are the strengths and difficulties in my career?" },
      {
        env: devEnv,
        makeTools: (options) =>
          createTools({
            ...options,
            reading: async (name, args) => sourceReading(name, args, null, { rawSource: true }),
          }),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (String(url).startsWith("https://qdrant.invalid/")) {
            retrievals++;
            assert.ok(!options.body.includes(birth.date));
            if (outage) {
              return new Response("{}", { status: 503 });
            }
            const condition = body.filter.must.find((x) => x.key === "condition").match.any[0];
            return new Response(
              JSON.stringify({
                result: [
                  {
                    id: "example",
                    payload: {
                      version: "interpretation-examples-v1",
                      environment: "development",
                      condition,
                      kind: "authored_interpretation_example",
                      text: "Mixed factors require a balanced explanation.",
                      source: "Authored test example",
                    },
                  },
                ],
              }),
            );
          }
          calls++;
          if (calls === 1) {
            return response(selected("self"));
          }
          if (!body.response_format) {
            const evidence = JSON.parse(body.messages.at(-1).content);
            assert.ok(evidence.chart_factors);
            assert.equal(
              evidence.interpretation_knowledge.status,
              outage ? "unavailable" : "available",
            );
            assert.ok(retrievals > 0);
          } else {
            const packet = JSON.parse(body.messages[1].content);
            assert.equal(
              packet.evidence[0].result.interpretation_knowledge.status,
              outage ? "unavailable" : "available",
            );
          }
          return response(
            choice(
              body.response_format
                ? '{"ok":true,"issues":[]}'
                : "The calculated factors are mixed.",
            ),
          );
        },
      },
    );
    assert.equal(result.reply, "The calculated factors are mixed.");
    assert.equal(calls, 3, "retrieval adds no separate model rewrite");
  });
}

test("selected timing retains estimate precision without redundant boilerplate", async () => {
  let calls = 0;
  await openCalculationAnswer(
    { ...value, birth: { date: "2002-01-03", time: "03:00", location_name: "Delhi" } },
    {
      env,
      now: () => new Date("2026-12-01T03:00:00Z"),
      makeTools: (options) =>
        createTools({
          ...options,
          reading: async (name, args) => sourceReading(name, args, null, { rawSource: true }),
        }),
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          const tool = selected("self", { topic: "marriage" });
          tool.message.tool_calls[0].function.name = "calculate_event_timing";
          return response(tool);
        }
        if (!body.response_format) {
          const { event_timing: timing } = JSON.parse(body.messages.at(-1).content);
          assert.equal(timing.selected.estimated, true);
          assert.equal(timing.selected.precision, "month");
          assert.ok(timing.selected.basis);
          assert.equal(timing.selected.qualification, undefined);
          assert.equal(timing.limits, undefined);
        }
        return response(
          choice(
            body.response_format ? '{"ok":true,"issues":[]}' : "Here is the calculated outlook.",
          ),
        );
      },
    },
  );
});

test("repeated chart evidence reuses dev examples only within the current answer", async () => {
  let retrievals = 0;
  const devEnv = {
    ...env,
    VEDASTRO_DIRECT_ENVIRONMENT: "development",
    ASTROFRIEND_DEV_INTERPRETATION_RAG: "1",
    ASTROFRIEND_DEV_INTERPRETATION_COLLECTION: "dev_interpretation_examples_v1",
    QDRANT_URL: "https://qdrant.invalid",
    QDRANT_API_KEY: "test",
  };
  const run = async () => {
    let calls = 0,
      firstRetrievals = 0;
    return openCalculationAnswer(
      { ...value, query: "Explain my chart and period schedule." },
      {
        env: devEnv,
        makeTools: (options) =>
          createTools({
            ...options,
            reading: async (name, args) => sourceReading(name, args, null, { rawSource: true }),
          }),
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (String(url).startsWith("https://qdrant.invalid/")) {
            retrievals++;
            return new Response(JSON.stringify({ result: [] }));
          }
          calls++;
          if (calls === 1) {
            return response(selected("self"));
          }
          if (calls === 2) {
            firstRetrievals = retrievals;
            assert.ok(firstRetrievals > 0);
            return response(selected("self", { include_dasha_schedule: true }));
          }
          assert.equal(retrievals, firstRetrievals, "second tool request should reuse examples");
          return response(
            choice(body.response_format ? '{"ok":true,"issues":[]}' : "Here is the explanation."),
          );
        },
      },
    );
  };
  await run();
  const firstTurn = retrievals;
  await run();
  assert.equal(retrievals, firstTurn * 2, "a later answer gets a fresh retrieval");
});

void test("timing explanation remains one bubble before the explicit verdict and follow-up", () => {
  const first =
    "Agle mahine, January 2027 ke liye koi khaas gaadi-kharidne ka samay nahi ubharta; suvidha/vehicle se jude kundli ke sanket achhe hain, par chal raha daur kam seedha sahara deta hai.";
  const verdict = "Nahi, ise khaas anukool nahi kahungi; yog mile-jule hain.";
  const followup = "Aap kis tarah ki gaadi dekh rahe hain?";
  const draft = [first, verdict, followup].join("\n\n");
  assert.deepEqual(formatOpenCalculationBubbles(draft, ["calculate_event_timing"]).split("\n\n"), [
    first,
    verdict,
    followup,
  ]);
  // The compact ordinary-answer policy is unchanged; no words are discarded.
  const ordinary = formatOpenCalculationBubbles(draft, []);
  assert.ok(ordinary.split("\n\n").length > 3);
  assert.equal(ordinary.replace(/\s+/gu, " "), draft.replace(/\s+/gu, " "));
});

void test("explicit negative favorability wording starts with Nahi without inferring an event outcome", () => {
  const first =
    "January 2027 ke liye gaadi kharidne ka koi khaas samay nahi ubharta; ghar-gaadi ka yog achha hai, par chal raha daur is faisle ko seedha sahara nahi deta.";
  const verdict = "Seedhi baat: saaf anukool sanket nahi, yog mile-jule hain.";
  const followup = "Aap kis tarah ki gaadi dekh rahe hain?";
  const draft = [first, verdict, followup].join("\n\n");
  const tools = ["calculate_event_timing"];
  const query = "Meri kundli ke hisaab se kya agle mahine gaadi kharidne ke yog anukool hain?";
  assert.deepEqual(formatOpenCalculationBubbles(draft, tools, query).split("\n\n"), [
    first,
    "Nahi, saaf anukool sanket nahi, yog mile-jule hain.",
    followup,
  ]);
  assert.equal(formatOpenCalculationBubbles(draft, tools, "Gaadi kab kharid paunga?"), draft);
  assert.equal(
    formatOpenCalculationBubbles(first + "\n\nKoi khaas samay nahi dikh raha.", tools, query),
    first + "\n\nKoi khaas samay nahi dikh raha.",
  );
  const mixed = first + "\n\nHaan, sambhavana hai, lekin rukawatein bhi hain.";
  assert.equal(formatOpenCalculationBubbles(mixed, tools, query), mixed);
});
void test("companion practical reply keeps a long complete sentence in one bubble", () => {
  const draft = "Interview ki ghabrahat samajh aati hai.\n\nEk tip: aaj raat apne jawab ratne ke bajay, apne kaam ka ek specific example chun kar use apne shabdon mein do baar bolne ki practice kijiye, taaki interview mein aap use aasani se samjha saken.";
  const reply=formatOpenCalculationBubbles(draft, [], "Ek practical tip do", {companion:true});
  assert.equal(reply,draft);
  assert.equal(reply.split("\n\n").length,2);
});
