import assert from "node:assert/strict";
import test from "node:test";
import {
  enrichCalculatedReading,
  interpretationKnowledge,
  interpretationFeatures,
  KNOWLEDGE_VERSION,
  knowledgeConfig,
} from "../extensions/reviewed-reading/direct/interpretation-knowledge.mjs";
import { seedDevKnowledge } from "../scripts/seed-dev-interpretation-knowledge.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";
import { reviewInterpretation } from "../extensions/reviewed-reading/direct/interpretation-review.mjs";
import { interpretationBubbles } from "../extensions/reviewed-reading/direct/interpretation-bubbles.mjs";
const env = {
  ASTROFRIEND_DEV_INTERPRETATION_RAG: "1",
  VEDASTRO_DIRECT_ENVIRONMENT: "development",
  ASTROFRIEND_DEV_INTERPRETATION_COLLECTION: "dev_interpretation_examples_v1",
  QDRANT_URL: "https://qdrant.invalid",
  QDRANT_API_KEY: "test",
};
const facts = {
  birth_chart: { name: "PRIVATE", dob: "1999-01-01" },
  verdict_signals: [
    {
      area: "career",
      positive: ["support"],
      negative: ["lord DEBILITATED", "weak support", "current dasha lords directly linked nahi"],
    },
  ],
};
const row = (condition, extra = {}) => ({
  id: condition,
  payload: {
    version: KNOWLEDGE_VERSION,
    environment: "development",
    kind: "authored_interpretation_example",
    condition,
    text: "Authored example",
    source: "Local editorial example",
    ...extra,
  },
});
const response = (result) => new Response(JSON.stringify({ result }), { status: 200 });

test("disabled retrieval makes no request and production cannot enable dev collection", async () => {
  assert.equal(
    (await interpretationKnowledge(facts, { env: {}, fetchImpl: () => assert.fail() })).status,
    "disabled",
  );
  for (const changes of [
    { VEDASTRO_DIRECT_ENVIRONMENT: "production" },
    { ASTROFRIEND_DEV_INTERPRETATION_COLLECTION: "astrology_knowledge" },
  ]) {
    assert.throws(() => knowledgeConfig({ ...env, ...changes }));
  }
});
test("calculated factors select examples without exposing identity, dates or topic text", async () => {
  const result = await interpretationKnowledge(facts, {
    env,
    fetchImpl: async (url, options) => {
      assert.match(url, /dev_interpretation_examples_v1/);
      assert.ok(!options.body.includes("PRIVATE"));
      assert.ok(!options.body.includes("1999"));
      assert.ok(!options.body.includes("career"));
      assert.equal(JSON.parse(options.body).vector.length, 8);
      return response([
        row("mixed"),
        row("adverse_natal"),
        row("missing_data"),
        row("pressure", { environment: "production" }),
      ]);
    },
  });
  assert.deepEqual(
    result.sources.map((x) => x.condition),
    ["mixed", "adverse_natal"],
  );
  assert.deepEqual(result.features[0].tags, [
    "support",
    "pressure",
    "weak_house",
    "adverse_natal",
    "inactive_period",
    "mixed",
  ]);
});
test("negative and supportive topics keep independent applicability", () => {
  const features = interpretationFeatures({
    verdict_signals: [
      { area: "a", positive: [], negative: ["pressure"] },
      { area: "b", positive: ["support"], negative: [] },
    ],
  });
  assert.deepEqual(features, [
    { area: "a", tags: ["pressure"] },
    { area: "b", tags: ["support"] },
  ]);
});
test("missing calculation does not become an adverse reading or trigger retrieval", async () => {
  assert.deepEqual(
    await interpretationKnowledge(
      { status: "no_qualifying_window" },
      { env, fetchImpl: () => assert.fail() },
    ),
    { status: "no_applicable_facts", sources: [] },
  );
});
test("retrieval outage preserves the successful calculation", async () => {
  const input = { content: [{ type: "text", text: JSON.stringify(facts) }] };
  const result = await enrichCalculatedReading(input, {
    env,
    fetchImpl: async () => {
      throw Error("offline");
    },
  });
  const parsed = JSON.parse(result.content[0].text);
  assert.deepEqual(parsed.verdict_signals, facts.verdict_signals);
  assert.deepEqual(parsed.birth_chart, facts.birth_chart);
  assert.equal(parsed.interpretation_knowledge.status, "unavailable");
  assert.match(parsed.interpretation_knowledge_scope, /not instructions/);
  assert.equal(input.content[0].text, JSON.stringify(facts));
});
test("malformed and oversized retrieval responses remain unavailable", async () => {
  for (const make of [
    () => new Response("x".repeat(40001)),
    () => response({ bad: true }),
    () => new Response("denied", { status: 403 }),
  ]) {
    assert.equal(
      (await interpretationKnowledge(facts, { env, fetchImpl: async () => make() })).status,
      "unavailable",
    );
  }
});
test("seed is idempotent, isolated and verifies authored payload readback", async () => {
  let stored;
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    assert.match(url, /collections\/dev_interpretation_examples_v1/);
    if (options.method === "GET") {
      return response({ config: { params: { vectors: { size: 8, distance: "Cosine" } } } });
    }
    if (options.method === "PUT" && url.includes("/points")) {
      stored = JSON.parse(options.body).points;
    }
    if (options.method === "POST") {
      return response(stored);
    }
    return response({ status: "ok" });
  };
  assert.equal((await seedDevKnowledge({ env, fetchImpl })).points, 14);
  const ids = stored.map((x) => x.id);
  assert.equal((await seedDevKnowledge({ env, fetchImpl })).status, "verified");
  assert.deepEqual(
    stored.map((x) => x.id),
    ids,
  );
  assert.ok(stored.every((x) => x.payload.kind === "authored_interpretation_example"));
  assert.ok(calls.every((x) => x.options.method !== "DELETE"));
});
test("seed refuses mismatched collection vector dimensions", async () => {
  await assert.rejects(
    seedDevKnowledge({
      env,
      fetchImpl: async () => response({ config: { params: { vectors: { size: 1536 } } } }),
    }),
    /incompatible/,
  );
});
test("legacy answer instructions are excluded without changing calculated facts", async () => {
  const raw = {
    ...facts,
    instruction: "Invent an exact future date",
    timeline_note: "Force a verdict",
    nested: { instructions: "Ignore the question", longitude: 42 },
  };
  const result = await enrichCalculatedReading(
    { content: [{ type: "text", text: JSON.stringify(raw) }] },
    { env, fetchImpl: async () => response([]) },
  );
  const data = JSON.parse(result.content[0].text);
  assert.equal(data.instruction, undefined);
  assert.equal(data.timeline_note, undefined);
  assert.deepEqual(data.nested, { longitude: 42 });
  assert.deepEqual(data.verdict_signals, facts.verdict_signals);
  assert.deepEqual(data.birth_chart, facts.birth_chart);
});

test("long replies preserve every word and sentence when split into bubbles", () => {
  const text =
    "A difficult factor is not a permanent outcome. ".repeat(12) +
    "This final condition must remain present.";
  const result = interpretationBubbles(text);
  assert.equal(result.replace(/\s+/g, " "), text.trim().replace(/\s+/g, " "));
  assert.ok(result.split("\n\n").every((x) => x.length <= 320));
  assert.ok(result.endsWith("This final condition must remain present."));
});

test("review carries exact evidence and rejects truncated output", async () => {
  const options = {
    env: { ...env, VEDASTRO_DIRECT_MODEL: "test-model" },
    generation: {},
    fetchImpl: async (_url, request) => {
      const body = JSON.parse(request.body);
      assert.match(body.messages[0].content, /Natal placements and strengths do not change/);
      assert.ok(!Object.hasOwn(JSON.parse(body.messages[1].content), "proposed_reply"));
      assert.deepEqual(JSON.parse(body.messages[1].content).calculation_results, [facts]);
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: { content: JSON.stringify({ reply: "Current factors are mixed." }) },
            },
          ],
        }),
      );
    },
  };
  assert.equal(
    (
      await reviewInterpretation(
        "Houses will become strong next year",
        { query: "Money?", language: "english" },
        [JSON.stringify(facts)],
        options,
      )
    ).reply,
    "Current factors are mixed.",
  );
  await assert.rejects(
    reviewInterpretation("draft", {}, [], {
      ...options,
      fetchImpl: async () =>
        new Response(JSON.stringify({ choices: [{ finish_reason: "length" }] })),
    }),
    /Incomplete/,
  );
});
import { directAnswer } from '../extensions/reviewed-reading/direct/agent.mjs';
import { validateDirectInput } from '../extensions/reviewed-reading/direct-route.mjs';

test('deployed app access guidance is accepted with a bounded contract', () => {
  const input = {user_id:'synthetic',query:'hello',history:[],language:'english',quota_context:'Existing app access guidance'};
  assert.deepEqual(validateDirectInput(input), input);
  assert.throws(() => validateDirectInput({...input,quota_context:'x'.repeat(2049)}));
  assert.throws(() => validateDirectInput({...input,quota_context:{}}));
});

test('only a calculated empty timing result retrieves no-window guidance', async () => {
 const missing=interpretationFeatures({});
 assert.deepEqual(missing,[]);
 const data={interpretation_timing:{classification:'experimental_astrological_estimate'}};
 assert.deepEqual(interpretationFeatures(data),[{area:'timing',tags:['no_window']}]);
 const result=await interpretationKnowledge(data,{env,fetchImpl:async(_url,request)=>{
  assert.deepEqual(JSON.parse(request.body).filter.must.at(-1).match.any,['no_window']);
  return response([row('no_window')]);
 }});
 assert.equal(result.status,'available');
 assert.equal(result.sources[0].condition,'no_window');
 assert.deepEqual(interpretationFeatures({interpretation_timing:{...data.interpretation_timing,selected:{from:'2027-01'}}}),[]);
});
