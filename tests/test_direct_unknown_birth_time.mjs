import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { selectedBirthTimeUnknown, selfBirthTimeUnknown } from "../extensions/reviewed-reading/direct/unknown-birth-time.mjs";

const date = "10 July 1997";
const unknown = { role: "user", text: "Mujhe mera janm samay nahi pata." };
const env = { OPENROUTER_API_KEY: "fixture", ASTROFRIEND_READING_WRITER_MODEL: "fixture",
  ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" };

async function reading({ history = [unknown], birth = { date, location_name: "Delhi" }, review = false } = {}) {
  let evidence;
  const answer = await openCalculationAnswer({ user_id: "fixture", reply_surface: "web", language: "hinglish",
    birth, history, query: "Ab meri shaadi ke baare mein batao." }, {
    env: review ? { ...env, ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "1" } : env,
    makeTools: () => assert.fail("An unknown time must never reach the exact timing calculator"),
    fetchImpl: async (_url, options) => {
      const { messages, response_format } = JSON.parse(options.body);
      if (response_format?.type === "json_object") {
        return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
          ok: true, issues: [], outcome: "calculation_unavailable", response_language: "hinglish",
        }) } }] });
      }
      const latestTool = messages.findLast(row => row.role === "tool");
      if (!latestTool) return Response.json({ choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{
        id: "location", type: "function", function: { name: "calculate_event_timing",
          arguments: JSON.stringify({ subject: "self", topic: "marriage", event: "marriage" }) },
      }] } }] });
      evidence = JSON.parse(latestTool.content);
      const content = evidence.status === "needs_birth_details"
        ? "Aapka janm kis shehar ya gaon mein hua tha?"
        : "Rishton mein khulkar baat karna aapke liye khaas ahmiyat rakh sakta hai.";
      return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    },
  });
  return { evidence, answer };
}

test("unknown birth time uses midnight for date-only planet signs without exporting a birth time or timing tool", async () => {
  const { evidence, answer } = await reading();
  assert.equal(evidence.status, "precision_unavailable");
  assert.match(evidence.reference_time, /^00:00 local/);
  assert.deepEqual(evidence.unavailable_fields, ["time"]);
  assert.ok(evidence.date_only_planet_signs.some(({ planet }) => planet === "Sun"));
  assert.ok(evidence.date_only_planet_signs.every(row => Object.keys(row).sort().join(",") === "planet,sign"));
  assert.equal(answer.answer_outcome, "answered");
  assert.deepEqual(answer.answer_reading_tools, []);
  assert.equal(answer.answer_fresh_self_birth, undefined);
  assert.equal(answer.answer_self_birth_fields?.time, undefined);
});

test("explicitly unknown time stays closed when birthplace is still missing", async () => {
  const { evidence, answer } = await reading({ birth: { date } });
  assert.deepEqual(evidence.fields, ["place"]);
  assert.deepEqual(evidence.unavailable_fields, ["time"]);
  assert.equal(evidence.reference_time, undefined);
  assert.equal(answer.answer_outcome, "needs_details");
  assert.match(answer.reply, /kis shehar ya gaon/u);
});

test("optional review does not classify usable date-only evidence as a failed calculation", async () => {
  const { evidence, answer } = await reading({ review: true });
  assert.ok(evidence.date_only_planet_signs.length);
  assert.equal(answer.answer_outcome, "answered");
  assert.deepEqual(answer.answer_reading_tools, []);
  assert.equal(answer.answer_self_birth_fields?.time, undefined);
});

test("a silent user, unrelated answer or another person's unknown time never authorizes midnight for self", async () => {
  for (const text of ["Mujhe mere bete ka time nahi pata", "Nahi pata", "Mera time 12 AM hai"]) {
    assert.equal(selfBirthTimeUnknown([{ role: "user", text }]), false);
  }
  const { evidence } = await reading({ history: [] });
  assert.deepEqual(evidence.fields, ["time"]);
});

test("a short answer is recognized only in reply to a self birth-time question", () => {
  const history = text => [{ role: "assistant", text }, { role: "user", text: "Nahi pata" }];
  assert.equal(selfBirthTimeUnknown(history("What is your birth time?")), true);
  assert.equal(selfBirthTimeUnknown(history("What is her birth time?")), false);
  assert.equal(selfBirthTimeUnknown(history("What date is your appointment?")), false);
  assert.equal(selfBirthTimeUnknown(history("Janm ka samay kya tha?")), true);
  assert.equal(selfBirthTimeUnknown(history("Janam ki tareekh, samay aur jagah bata dijiye")), true);
  assert.equal(selectedBirthTimeUnknown("Time maloom nahi"), true);
  assert.equal(selectedBirthTimeUnknown("Sometime between 7 and 8 in the evening"), false);
});
