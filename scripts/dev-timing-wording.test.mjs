import test from "node:test";
import assert from "node:assert/strict";
import { formatDisplayReply } from "../extensions/reviewed-reading/direct/format-reply.mjs";
import { timingAnswerInstruction, timingRepairEvidence } from "../extensions/reviewed-reading/direct/timing-repair.mjs";
import { readingPresentationInstruction } from "../extensions/reviewed-reading/direct/reading-presentation.mjs";

test("direct timing wording retains actual boundaries and companion bubble", () => {
  const reply = formatDisplayReply("Aapki shaadi 2027 se 2028 ke beech hone ki sambhavna hai.\n\nAapki kya preference hai?");
  assert.match(reply, /shaadi ka yog 2027 se 2028 ke beech hai/i);
  assert.match(reply, /\n\nAapki kya preference hai\?/);
});
test("adverse and mixed wording is not transformed into a positive prediction", () => {
  for (const reply of ["2027 se 2028 ke beech shaadi ka yog kamzor hai.", "Shaadi ka yog hai, lekin Shani deri ka sanket deta hai."]) {
    assert.equal(formatDisplayReply(reply), reply);
  }
});
test("timing instructions prefer one qualified conclusion with checked boundaries", () => {
  assert.match(timingAnswerInstruction, /BOTH start and end month-year boundaries/);
  assert.match(timingAnswerInstruction, /Preserve adverse and mixed meaning/);
  assert.match(readingPresentationInstruction, /never upgrade them or present the interpretation as a promised event/);
  assert.equal(timingRepairEvidence([]), "");
});

test("active event writer examples favor direct yog phrasing while preserving real uncertainty", async () => {
  const { readFileSync } = await import("node:fs");
  const prompt = readFileSync(new URL("../extensions/reviewed-reading/direct/open-calculation-flow.mjs", import.meta.url), "utf8");
  assert.match(prompt, /Kundli ke hisaab se shaadi ka yog \[start\] se \[end\] ke beech hai/);
  assert.match(prompt, /Favorable: Haan, iske yog hain/);
  assert.match(prompt, /Nahi, filhaal iske yog anukool nahi hain/);
  assert.match(prompt, /Haan, yog hain, lekin rukawatein bhi hain/);
  assert.match(prompt, /Never turn a missing window into impossibility, a favorable window into certainty/);
  assert.match(prompt, /Normally add ONE short, curiosity-driven question/);
});
