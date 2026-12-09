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
