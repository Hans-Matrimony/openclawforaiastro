import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

const env = { VEDASTRO_DIRECT_ENVIRONMENT: "development", ASTROFRIEND_DIRECT_ENVIRONMENT: "staging",
  OPENROUTER_API_KEY: "fixture", ASTROFRIEND_READING_WRITER_MODEL: "fixture",
  ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" };
const source = { text: "Career remedies: A short prayer before work. Wear sapphire.", remedies: ["Say a short prayer before work."] };

async function generate({ query, calculate = false, lookup = { status: "available", sources: [source] }, overrides = {} }) {
  const queries = [];
  let writerInput;
  const reply = await openCalculationAnswer({ user_id: "test-profile", reply_surface: "web", language: "hinglish",
    birth: { date: "10 July 1997", location_name: "Delhi" },
    history: [{ role: "user", text: "Mujhe mera janm samay nahi pata." }], query }, {
    env: { ...env, ...overrides },
    makeTools: () => assert.fail("The fixture must not access exact timing"),
    remedyLookup: async (labels, { timeoutMs }) => {
      assert.equal(timeoutMs, 6500);
      queries.push(labels);
      if (lookup instanceof Error) throw lookup;
      return lookup;
    },
    fetchImpl: async (_url, options) => {
      writerInput = JSON.parse(options.body).messages;
      if (calculate && writerInput.at(-1).role !== "tool") {
        return Response.json({ choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{ id: "career", type: "function",
          function: { name: "calculate_event_timing", arguments: JSON.stringify({ subject: "self", topic: "career" }) } }] } }] });
      }
      const context = JSON.parse(writerInput[1].content);
      const evidence = writerInput.at(-1).role === "tool" ? JSON.parse(writerInput.at(-1).content) : {};
      const refs = evidence.remedy_references ?? context.requested_remedy_references;
      const content = refs?.status === "available"
        ? "Kaam par dhyaan rakhiye. Agar aapko theek lage, kaam se pehle ek chhoti prarthana kar sakte hain."
        : "Kaam ki taiyari par dhyaan rakhiye.";
      return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    },
  });
  return { queries, writerInput, reply };
}

test("date-only reading receives one topic-scoped Qdrant lookup and reuses the same reply model", async () => {
  const { queries, writerInput, reply } = await generate({ query: "Meri naukri kaisi rahegi?", calculate: true });
  assert.deepEqual(queries, ["Traditional astrology remedies career work"]);
  const evidence = JSON.parse(writerInput.at(-1).content);
  assert.ok(evidence.date_only_planet_signs.length);
  assert.equal(evidence.remedy_references.status, "available");
  assert.equal(reply.answer_remedy_sources, 1);
  assert.doesNotMatch(writerInput.at(-1).content, /sapphire/i);
  assert.match(reply.reply, /prarthana/);
});

test("an explicit remedy request gets references even without running a chart calculation", async () => {
  const { queries, writerInput, reply } = await generate({ query: "Naukri ke liye koi upay batao" });
  assert.deepEqual(queries, ["Traditional astrology remedies career work"]);
  assert.equal(JSON.parse(writerInput[1].content).requested_remedy_references.status, "available");
  assert.match(reply.reply, /prarthana/);
});

test("declines, practical chat and production scope leave the dev remedy search unused", async () => {
  for (const input of [
    { query: "Naukri ke baare mein batao, upay mat dena", calculate: true },
    { query: "How do I write a cover letter for a job?" },
    { query: "Naukri ke liye koi upay batao", overrides: { ASTROFRIEND_DIRECT_ENVIRONMENT: "production" } },
  ]) {
    const { queries, writerInput } = await generate(input);
    assert.deepEqual(queries, []);
    assert.doesNotMatch(JSON.stringify(writerInput), /remedy_references/);
  }
});

test("lookup failures leave the date-only chart evidence usable", async () => {
  const { queries, writerInput, reply } = await generate({ query: "Meri naukri kaisi rahegi?", calculate: true, lookup: new Error("offline") });
  assert.equal(queries.length, 1);
  assert.ok(JSON.parse(writerInput.at(-1).content).date_only_planet_signs.length);
  assert.equal(reply.answer_remedy_status, "unavailable");
  assert.doesNotMatch(reply.reply, /prarthana/);
});
