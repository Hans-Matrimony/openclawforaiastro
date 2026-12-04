import assert from "node:assert/strict";
import test from "node:test";
import { matchingFormText } from "../extensions/reviewed-reading/direct/matching-text.mjs";
import { sourceDate, sourceTime } from "../extensions/reviewed-reading/direct/source-engine.mjs";

void test("spoken month and explicit morning formats reach the source engine", () => {
  for (const spelling of ["julay", "julai", "July"]) {
    assert.equal(sourceDate(`11 ${spelling} 1994`), "11/7/1994");
    assert.equal(
      matchingFormText(`11 ${spelling} 1994 sub 7 :45 Jaipur`),
      "11/7/1994\n7:45 AM\nJaipur",
    );
  }
  for (const clock of ["sub 7 :45", "subah 7:45", "subh 7 : 45", "7 :45 sub", "7:45 AM"]) {
    assert.equal(sourceTime(clock), "07:45");
  }
});

void test("format normalization preserves ambiguity and invalid or conflicting clocks", () => {
  for (const clock of [
    "sub 7 :45 PM",
    "sub 7 :65",
    "sub 7:45:30",
    "sub 12:00",
    "sub 7 :45 AM/PM",
  ]) {
    assert.throws(() => sourceTime(clock), clock);
  }
  for (const date of ["31 julay 1994", "11 julayt 1994", "11 julay 94"]) {
    if (date.startsWith("31 ")) {
      assert.equal(sourceDate(date), "31/7/1994");
    } else {
      assert.throws(() => sourceDate(date));
    }
  }
  assert.equal(sourceTime("19:45"), "19:45");
});
