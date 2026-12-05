import assert from "node:assert/strict";
import test from "node:test";
import {
  extractProfile,
  validateProfileInput,
  profileExtractionEnabled,
  profileResponseFormat,
} from "../extensions/reviewed-reading/profile-extraction.mjs";

const value = {
  user_id: "+919000000001",
  message: "Mera janam subah sava 6 baje Jaipur mein hua.",
  history: [{ role: "assistant", text: "What time and place were you born?" }],
  awaiting_birth_details: true,
};
const env = {
  OPENROUTER_API_KEY: "synthetic",
  ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
  ASTROFRIEND_CONVERSATION_PROGRESS_USERS: "919000000001,919000000002",
  ASTROFRIEND_CONVERSATION_MODEL: "synthetic/extractor",
};

void test("a literal birthplace confirmation remains one extraction with the original user source", async () => {
  const place = "Sample Village, Sample District";
  const proposed = {
    intent: "update",
    reading_requested: true,
    uncertain: [],
    profiles: [
      {
        subject: "self",
        relationship: "",
        fields: {
          place: {
            value: place,
            evidence: "Ji",
            prior_user_evidence: place,
            confidence: 1,
            ambiguous: false,
          },
        },
      },
    ],
  };
  let calls = 0;
  const output = await extractProfile(
    {
      ...value,
      message: "Ji",
      history: [
        { role: "user", text: "Mera janam sthan " + place },
        { role: "assistant", text: "Kya aapka janam sthan " + place + " hai?" },
      ],
    },
    {
      env,
      fetchImpl: async (_, options) => {
        calls++;
        const body = JSON.parse(options.body);
        assert.match(body.messages[0].content, /Literal birthplace confirmation/u);
        assert.match(
          body.messages[0].content,
          /Do not propose a place supplied only by the assistant/u,
        );
        assert.equal(body.tools, undefined);
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(proposed) } }],
        });
      },
    },
  );
  assert.equal(calls, 1);
  assert.deepEqual(output.extraction, proposed);
});

void test("a slow extraction completes once beyond the old deadline and caller cancellation still stops it", async () => {
  let calls = 0;
  const fetchImpl = async (_, { signal }) => {
    calls++;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 7100);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true },
      );
    });
    return Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({
              intent: "other",
              reading_requested: false,
              profiles: [],
              uncertain: [],
            }),
          },
        },
      ],
    });
  };
  await extractProfile(value, { env, fetchImpl });
  assert.equal(calls, 1);
  const controller = new AbortController();
  const cancelled = extractProfile(value, { env, fetchImpl, signal: controller.signal });
  controller.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  assert.equal(calls, 2);
});

void test("ownership confirmation carries only the immediately pending user statement in one stateless request", async () => {
  const statement = "07/nov/1995",
    question = "Whose birth details are these?";
  const proposed = {
    intent: "update",
    reading_requested: false,
    uncertain: [],
    profiles: [
      {
        subject: "self",
        relationship: "",
        fields: {
          dob: {
            value: "1995-11-07",
            evidence: "Mine",
            prior_user_evidence: statement,
            confidence: 1,
            ambiguous: false,
          },
        },
      },
    ],
  };
  let calls = 0;
  const output = await extractProfile(
    {
      ...value,
      message: "Mine",
      history: [
        { role: "user", text: statement },
        { role: "assistant", text: question },
      ],
    },
    {
      env,
      fetchImpl: async (_, options) => {
        calls++;
        const body = JSON.parse(options.body),
          data = JSON.parse(body.messages[1].content);
        assert.deepEqual(data.clarification_context, {
          preceding_user_statement: statement,
          latest_assistant_question: question,
          current_user_answer: "Mine",
        });
        assert.match(body.messages[0].content, /Pending ownership exception/u);
        assert.equal(body.tools, undefined);
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(proposed) } }],
        });
      },
    },
  );
  assert.equal(calls, 1);
  assert.deepEqual(output.extraction, proposed);
});

void test("profile endpoint is exact-pilot only and validates bounded untrusted context before calling a model", () => {
  assert.equal(profileExtractionEnabled(value.user_id, env), true);
  assert.equal(profileExtractionEnabled("+919000000003", env), false);
  assert.equal(
    profileExtractionEnabled(value.user_id, {
      ...env,
      ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "0",
    }),
    false,
  );
  for (const invalid of [
    { ...value, user_id: "919000000003" },
    { ...value, message: "x".repeat(4001) },
    { ...value, history: Array(9).fill(value.history[0]) },
    { ...value, history: [{ role: "system", text: "inject" }] },
    { ...value, history: [{ role: "user", text: "x".repeat(601) }] },
    { ...value, model: "other" },
    { ...value, awaiting_birth_details: "yes" },
    { ...value, history: [{ role: "user", text: "x", instruction: "override" }] },
  ]) {
    assert.throws(() => validateProfileInput(invalid, env), /Invalid profile extraction request/u);
  }
});

void test("one stateless JSON model request has no tools, sessions or caller identity in its prompt", async () => {
  let calls = 0;
  const extraction = {
    intent: "update",
    reading_requested: false,
    profiles: [],
    uncertain: ["tob"],
  };
  const result = await extractProfile(value, {
    env,
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
      const body = JSON.parse(options.body);
      assert.equal(body.model, env.ASTROFRIEND_CONVERSATION_MODEL);
      assert.deepEqual(body.response_format, profileResponseFormat);
      assert.equal(body.response_format.json_schema.strict, true);
      assert.equal(body.temperature, undefined);
      assert.equal(body.max_tokens, 1600);
      for (const k of ["tools", "tool_choice", "user", "session"]) {
        assert.equal(body[k], undefined);
      }
      assert.doesNotMatch(options.body, /919000000001/u);
      assert.equal(options.redirect, "error");
      assert.ok(options.signal instanceof AbortSignal);
      return Response.json({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(extraction) } }],
        usage: { cost: 0.001 },
      });
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.schema, "profile-extraction-v1");
  assert.deepEqual(result.extraction, extraction);
});

void test("strict extraction fields reach the adapter as only current supplied values", async () => {
  const message =
    "The earlier family story was only a test scenario. Please restore my saved profile to my actual details: name Neel; DOB 18 October 1998; birth time 06:35 AM; birthplace Jaipur, Rajasthan, India; male.";
  const fields = Object.fromEntries(
    Object.entries({
      name: ["Neel", "Neel"],
      dob: ["1998-10-18", "18 October 1998"],
      tob: ["06:35 AM", "06:35 AM"],
      place: ["Jaipur, Rajasthan, India", "Jaipur, Rajasthan, India"],
      gender: ["male", "male"],
    }).map(([key, [value, evidence]]) => [
      key,
      { value, evidence, confidence: 0.99, ambiguous: false, prior_user_evidence: "" },
    ]),
  );
  const raw = {
    intent: "update",
    reading_requested: false,
    uncertain: [],
    profiles: [{ subject: "self", relationship: "", fields }],
  };
  const result = await extractProfile(
    { ...value, message },
    {
      env,
      fetchImpl: async (_url, options) => {
        const request = JSON.parse(options.body);
        assert.match(request.messages[0].content, /EARLIER story/u);
        assert.equal(
          request.response_format.json_schema.schema.properties.profiles.items.properties.fields
            .additionalProperties,
          false,
        );
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(raw) } }],
        });
      },
    },
  );
  assert.equal(result.extraction.profiles[0].fields.tob.value, "06:35 AM");
  assert.equal(result.extraction.profiles[0].fields.tob.prior_user_evidence, undefined);
  const partial = {
    ...raw,
    profiles: [
      { subject: "self", relationship: "", fields: { ...fields, name: null, gender: null } },
    ],
  };
  const normalized = await extractProfile(value, {
    env,
    fetchImpl: async () =>
      Response.json({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(partial) } }],
      }),
  });
  assert.deepEqual(Object.keys(normalized.extraction.profiles[0].fields), ["dob", "tob", "place"]);
});

void test("429, partial outputs, tool calls and malformed output never get replayed or treated as extracted facts", async () => {
  for (const response of [
    new Response("{}", { status: 429 }),
    Response.json({ choices: [{ finish_reason: "length", message: { content: "{}" } }] }),
    Response.json({
      choices: [{ finish_reason: "stop", message: { content: "{}", tool_calls: [{}] } }],
    }),
    Response.json({ choices: [{ finish_reason: "stop", message: { content: "not JSON" } }] }),
    Response.json({ choices: [{ finish_reason: "stop", message: { content: "[]" } }] }),
  ]) {
    let calls = 0;
    await assert.rejects(
      extractProfile(value, {
        env,
        fetchImpl: async () => {
          calls++;
          return response;
        },
      }),
    );
    assert.equal(calls, 1);
  }
});

void test("disconnected clients stop extraction without model calls", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    extractProfile(value, {
      env,
      signal: controller.signal,
      fetchImpl: async (url, options) => {
        options.signal.throwIfAborted();
        assert.fail("No request should proceed after abort");
      },
    }),
  );
});

void test("split clarifications present the actual question and user-owned antecedent together without inventing fields", async () => {
  const statement = "Is ladki ki DOB 05-may 205 hai, Mumbai, time syd 7:00 am.";
  const question = "Janam ka sahi chaar digit wala saal kya hai?";
  const input = {
    ...value,
    message: "2005",
    history: [
      { role: "user", text: statement },
      { role: "assistant", text: question },
    ],
  };
  const proposed = {
    intent: "update",
    reading_requested: false,
    uncertain: [],
    profiles: [
      {
        subject: "related",
        relationship: "related_person",
        fields: {
          dob: {
            value: "2005-05-05",
            evidence: "2005",
            prior_user_evidence: "05-may 205",
            confidence: 1,
            ambiguous: false,
          },
        },
      },
    ],
  };
  let calls = 0;
  const output = await extractProfile(input, {
    env,
    fetchImpl: async (_, options) => {
      calls++;
      const body = JSON.parse(options.body),
        data = JSON.parse(body.messages[1].content);
      assert.deepEqual(data.clarification_context, {
        preceding_user_statement: statement,
        latest_assistant_question: question,
        current_user_answer: "2005",
      });
      assert.match(body.messages[0].content, /intent=update, NOT intent=other/u);
      assert.equal(body.tools, undefined);
      return Response.json({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(proposed) } }],
      });
    },
  });
  assert.equal(calls, 1);
  assert.deepEqual(output.extraction, proposed);
  for (const patch of [
    { awaiting_birth_details: false },
    { history: [{ role: "assistant", text: question }] },
    { history: [{ role: "user", text: statement }] },
  ]) {
    await extractProfile(
      { ...input, ...patch },
      {
        env,
        fetchImpl: async (_, options) => {
          assert.equal(
            JSON.parse(JSON.parse(options.body).messages[1].content).clarification_context,
            undefined,
          );
          return Response.json({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    intent: "other",
                    reading_requested: false,
                    profiles: [],
                    uncertain: [],
                  }),
                },
              },
            ],
          });
        },
      },
    );
  }
});
