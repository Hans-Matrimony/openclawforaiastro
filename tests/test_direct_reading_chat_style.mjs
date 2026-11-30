import assert from "node:assert/strict";
import test from "node:test";
import { writeCoherentReading } from "../extensions/reviewed-reading/direct/pilot-coherent-reading.mjs";

void test("short Hinglish reading keeps dates, opposing evidence and a separate closing through review", async () => {
  const value = { query: "Meri shaadi kab hogi", language: "hinglish", history: [] };
  const parts = {
    answer:
      "Kundli mein shaadi ke yog dikhte hain, khaaskar November 2027 se February 2028 ke beech.",
    reason: "Guru aur Shukra ka sahara hai, lekin Shani aur Mangal se rukawat ke sanket bhi hain.",
    remedy: "",
    follow_up: "Kya aap abhi kisi rishte ko lekar baat kar rahe hain?",
  };
  const packet = {
    topic: "marriage",
    assessment: {
      trend: "MIXED",
      favorable: ["Jupiter and Venus support"],
      adverse: ["Saturn and Mars obstacles"],
    },
    event_windows: [{ area: "marriage", start: "2027-11", end: "2028-02" }],
  };
  const stages = [];
  const expected = [parts.answer, parts.reason, parts.follow_up].join("\n\n");
  const result = await writeCoherentReading({
    value,
    subject: value.query,
    packet,
    focused: true,
    continueConversation: true,
    timingRequested: true,
    fallback: "No checked answer",
    validate: () => null,
    generate: async (prompt, data, stage) => {
      stages.push(stage);
      assert.match(prompt, /45-65 words TOTAL/u);
      assert.match(prompt, /respectful aap/u);
      assert.match(prompt, /Combine natal and period support/u);
      assert.equal(JSON.parse(data).reading_plan.delivery.preferred_max_words, 65);
      if (stage === "write") {
        return JSON.stringify(parts);
      }
      assert.equal(JSON.parse(data).proposed, expected);
      return JSON.stringify({ evidence_ok: true, reason: "", presentation_issue: "" });
    },
  });
  assert.equal(result, expected);
  assert.deepEqual(stages, ["write", "review"]);
  assert.equal(result.split("\n\n").length, 3);
  assert.ok(result.split(/\s+/u).length <= 65);
});
