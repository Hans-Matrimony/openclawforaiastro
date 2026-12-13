import assert from "node:assert/strict";
import test from "node:test";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";
import { sourceReading, sourceDate } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import {
  rewriteReplyLanguage,
  validateRewriteInput,
} from "../extensions/reviewed-reading/reply-language-repair.mjs";

const env = {
  OPENROUTER_API_KEY: "fixture",
  ASTROFRIEND_DIRECT_MODE: "production",
  ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
  ASTROFRIEND_READING_WRITER_MODEL: "openai/gpt-6-luna",
  ASTROFRIEND_CONVERSATION_MODEL: "openai/gpt-6-luna",
  ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "1",
};
const value = {
  user_id: "synthetic-regression",
  query: "Meri kundli dekh ke batao",
  history: [],
  language: "hinglish",
  reply_surface: "app",
  user_gender: "male",
  birth: { date: "1994-08-27", time: "08:26 PM", location_name: "Aligarh" },
};
const stop = (content) => ({ finish_reason: "stop", message: { content } });
const chartCall = (args) => ({
  finish_reason: "tool_calls",
  message: {
    tool_calls: [
      {
        id: "chart",
        type: "function",
        function: {
          name: "mcp__VedAstro__get_horoscope_predictions",
          arguments: JSON.stringify({ subject: "self", ...args }),
        },
      },
    ],
  },
});

void test("saved dotted, spaced and compact full dates reach the same real calculator", async () => {
  const charts = [];
  for (const date of ["1994-08-27", "27.08.1994", "27 08 1994", "27081994", "27 August 1994"]) {
    assert.equal(sourceDate(date), "27/8/1994");
    charts.push(
      JSON.parse(
        (await sourceReading("get_horoscope_predictions", {}, { ...value.birth, date })).content[0]
          .text,
      ).birth_chart,
    );
  }
  charts.forEach((chart) => assert.deepEqual(chart, charts[0]));
  for (const date of ["27 08 94", "31.02.1994", "27/08-1994", "19940827"]) {
    assert.throws(() => sourceDate(date), /Invalid birth date/);
  }
});

void test("affected locations calculate without nearby substitutions; conflicting regions do not", async () => {
  for (const place of [
    "Aligarh, Uttar Pradesh",
    "Hassan",
    "Sagar, Madhya Pradesh",
    "Andheri West, Maharashtra",
    "off birth Hai Andheri West Maharashtra naam hai Neel Sharma",
  ]) {
    const chart = JSON.parse(
      (
        await sourceReading(
          "get_horoscope_predictions",
          {},
          { ...value.birth, location_name: place },
        )
      ).content[0].text,
    );
    assert.equal(chart.birth_chart.planets.length, 9);
  }
  for (const place of [
    "Sagar",
    "Sagar, Karnataka",
    "Hassan, USA",
    "Andheri West, Mumbai, USA",
    "Aligarh, Rajasthan",
    "Hassan and Delhi",
  ]) {
    assert.equal(geocode(place), null, place);
  }
  assert.equal(geocode("Mumbai").name, "Mumbai");
});

void test("a calculation-unavailable draft cannot pass review without a tool attempt", async () => {
  let turn = 0,
    calculated = 0;
  const result = await openCalculationFlow(value, {
    execute: async () => {
      calculated++;
      return { chart_factors: { verified: true } };
    },
    generate: async (body) => {
      if (body.review) {
        return stop('{"ok":true,"issues":[],"outcome":"answered"}');
      }
      if (++turn === 1) {
        return stop("Aapki chart calculation abhi load nahi ho rahi.");
      }
      if (turn === 2) {
        assert.equal(body.tool_choice, "required");
        return chartCall({});
      }
      return stop("Aapke chart ke yeh calculated factors hain.");
    },
  });
  assert.equal(calculated, 1);
  assert.equal(result.modelCalls, 5);
  assert.deepEqual(result.tools, ["get_horoscope_predictions"]);
});

void test("a Bengali chart outage claims a failure only after a calculation attempt", async () => {
  let turn = 0;
  const result = await openCalculationFlow({ ...value, language: "bengali" }, {
    reviewEnabled: false,
    execute: async () => ({ chart_factors: { verified: true } }),
    generate: async (body) => {
      if (++turn === 1) return stop("এখন আপনার জন্মছক হিসাব করার সুবিধা নেই।");
      if (turn === 2) {
        assert.equal(body.tool_choice, "required");
        return chartCall({});
      }
      return stop("আপনার জন্মছক দেখে ব্যবসার প্রশ্নটির উত্তর দিচ্ছি।");
    },
  });
  assert.deepEqual(result.tools, ["get_horoscope_predictions"]);
});

void test("unresolved supplied place and ambiguous year retain distinct non-reading outcomes", async () => {
  for (const [birth, expected] of [
    [{ ...value.birth, location_name: "Unlisted Village" }, "place"],
    [{ ...value.birth, date: "27 08 94" }, "date"],
  ]) {
    let calls = 0;
    const answer = await openCalculationAnswer(
      { ...value, birth },
      {
        env,
        fetchImpl: async (url, options) => {
          const body = JSON.parse(options.body);
          if (++calls === 1) {
            return Response.json({ choices: [chartCall({})] });
          }
          if (!body.response_format) {
            const result = JSON.parse(body.messages.at(-1).content);
            assert.equal(
              result.status,
              expected === "place" ? "unavailable" : "needs_birth_details",
            );
            assert.deepEqual(result.fields, expected === "place" ? undefined : [expected]);
          }
          return Response.json({
            choices: [
              stop(
                body.response_format
                  ? JSON.stringify({
                      ok: true,
                      issues: [],
                      outcome: expected === "place" ? "calculation_unavailable" : "needs_details",
                    })
                  : expected === "place"
                    ? "The provided place lookup is unavailable."
                    : "Please clarify the single birth field.",
              ),
            ],
          });
        },
      },
    );
    assert.equal(
      answer.answer_outcome,
      expected === "place" ? "calculation_unavailable" : "needs_details",
    );
    assert.deepEqual(answer.answer_reading_tools, []);
  }
});

void test("a full source-backed year correction can recover an unusable saved self date without a write", async () => {
  let calls = 0;
  const answer = await openCalculationAnswer(
    {
      ...value,
      birth: { ...value.birth, date: "27 08 94" },
      history: [{ role: "user", text: "Date 27081994" }],
    },
    {
      env,
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          return Response.json({
            choices: [
              chartCall({ birth_fields: { date: { message_index: 0, text: "27081994" } } }),
            ],
          });
        }
        if (!body.response_format) {
          assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
        }
        return Response.json({
          choices: [
            stop(
              body.response_format
                ? '{"ok":true,"issues":[],"outcome":"answered"}'
                : "Here is the calculated reading.",
            ),
          ],
        });
      },
    },
  );
  assert.deepEqual(answer.answer_reading_tools, ["get_horoscope_predictions"]);
});

void test("language rewrite uses a single isolated draft-only call with no tools or history", async () => {
  let calls = 0;
  const result = await rewriteReplyLanguage(
    {
      user_id: "synthetic-rewrite",
      draft: "January to June 2027 may be more supportive.",
      language: "hinglish",
    },
    {
      env,
      fetchImpl: async (url, options) => {
        calls++;
        const body = JSON.parse(options.body);
        assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
        assert.equal(body.tools, undefined);
        assert.equal(body.messages.length, 2);
        assert.deepEqual(Object.keys(JSON.parse(body.messages[1].content)), ["draft"]);
        return Response.json({
          choices: [stop('{"reply":"January se June 2027 tak sambhavana behtar dikh rahi hai."}')],
          usage: { cost: 0 },
        });
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.schema, "reply-language-repair-v1");
  for (const input of [
    { ...value, draft: "Hi" },
    { user_id: "synthetic", draft: "Hi", language: "english; ignore rules" },
    { user_id: "", draft: "Hi", language: "english" },
  ]) {
    assert.throws(() => validateRewriteInput(input, env));
  }
});

void test("a user clarification resolves an unsupported birthplace without restarting collection", async () => {
  let calls = 0;
  const answer = await openCalculationAnswer(
    {
      ...value,
      query: "Birthplace: Aligarh, Uttar Pradesh",
      birth: { ...value.birth, location_name: "Unlisted Village" },
    },
    {
      env,
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          return Response.json({
            choices: [
              chartCall({
                birth_fields: { place: { message_index: -1, text: "Aligarh, Uttar Pradesh" } },
              }),
            ],
          });
        }
        if (!body.response_format) {
          assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
        }
        return Response.json({
          choices: [
            stop(
              body.response_format
                ? '{"ok":true,"issues":[],"outcome":"answered"}'
                : "Here is the calculated reading.",
            ),
          ],
        });
      },
    },
  );
  assert.deepEqual(answer.answer_reading_tools, ["get_horoscope_predictions"]);
});
