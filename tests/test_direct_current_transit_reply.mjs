import assert from "node:assert/strict";
import test from "node:test";
import { currentTransitReply } from "../extensions/reviewed-reading/direct/current-transit-reply.mjs";

const value = {
  query: "Toh aaj ka din acha rahega ya bura",
  language: "hinglish",
  history: [{ role: "assistant", text: "Earlier irrelevant career overview" }],
};
const evidence = {
  as_of_utc: "2026-11-30T04:30:00Z",
  gochara: [{ planet: "Moon", over_natal_house: 3, bindu_verdict: "mixed" }],
};
test("a rejected repeated closing gets one reviewed correction, never an unreviewed release", async () => {
  let writes = 0,
    reviews = 0;
  const result = await currentTransitReply(value, evidence, async (_, raw, stage) => {
    if (stage === "write") {
      writes++;
      if (writes === 2) assert.match(JSON.parse(raw).review_feedback, /repeated/);
      return writes === 1
        ? "Aaj ke sanket mixed hain. Aaj kya plan hai?"
        : "Aaj ke sanket mixed hain.";
    }
    reviews++;
    return JSON.stringify({
      pass: reviews === 2,
      reason: reviews === 1 ? "repeated question" : "",
    });
  });
  assert.equal(result, "Aaj ke sanket mixed hain.");
  assert.equal(writes, 2);
  assert.equal(reviews, 2);
});
test("daily answer reviews dated evidence and the original correction, including a contextual closing", async () => {
  const stages = [];
  const reply = await currentTransitReply(
    value,
    { content: [{ type: "text", text: JSON.stringify(evidence) }] },
    async (instruction, raw, stage) => {
      stages.push(stage);
      const data = JSON.parse(raw);
      assert.equal(data.question, value.query);
      assert.deepEqual(data.evidence.gochara, evidence.gochara);
      assert.deepEqual(data.history, value.history);
      assert.equal(data.followup_allowed, true);
      return stage === "write"
        ? "Aaj ke sanket mile-jule hain.\n\nAaj aapki kya yojana hai?"
        : JSON.stringify({ pass: true, reason: "" });
    },
  );
  assert.match(reply, /yojana/);
  assert.deepEqual(stages, ["write", "review"]);
});
test("an unsupported daily claim is never released on review rejection", async () => {
  await assert.rejects(
    currentTransitReply(value, evidence, async (_, __, stage) =>
      stage === "write"
        ? "Aaj aapko naukri milegi."
        : JSON.stringify({ pass: false, reason: "Unsupported event" }),
    ),
    /Current transit review failed/,
  );
});
test("missing current evidence cannot silently become a natal overview", async () => {
  await assert.rejects(
    currentTransitReply(value, { gochara: [] }, () =>
      assert.fail("No generation without dated evidence"),
    ),
    /evidence unavailable/,
  );
});
test("an explicit no-question request disables the closing", async () => {
  await currentTransitReply(
    { ...value, query: "Aaj ka din? No follow-up questions." },
    evidence,
    async (_, raw, stage) => {
      assert.equal(JSON.parse(raw).followup_allowed, false);
      return stage === "write"
        ? "Aaj ke sanket mile-jule hain."
        : JSON.stringify({ pass: true, reason: "" });
    },
  );
});
test("a daily clarification answers instead of repeating the outstanding question", async () => {
  await currentTransitReply(
    { ...value, history: [{ role: "assistant", text: "Aaj aapka kya plan hai?" }] },
    evidence,
    async (_, raw, stage) => {
      assert.equal(JSON.parse(raw).followup_allowed, false);
      return stage === "write"
        ? "Aaj ke sanket mile-jule hain."
        : JSON.stringify({ pass: true, reason: "" });
    },
    { context_mode: "follow_up", response_mode: "open" },
  );
});
