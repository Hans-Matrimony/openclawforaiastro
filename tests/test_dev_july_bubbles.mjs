import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../dev-july/" + path, import.meta.url), "utf8").replaceAll("\r", "");
const workspace = "app/whatsapp-support/workspace-astrologer/";

test("the July dev prompts agree about chat length without mandating a minimum", () => {
  for (const path of [".pi/prompts/astrologer.md", ...["AGENTS", "SOUL", "GUARDRAILS"].map(name => workspace + name + ".md")]) {
    const text = read(path);
    assert.match(text, /10-14 words per bubble/i, path);
    assert.doesNotMatch(text, /15[-–]20 words/i, path);
  }
});

test("reading examples keep complete short bubbles, chart details, remedies and forms", () => {
  const guide = read(workspace + "KUNDLI_RESPONSE.md");
  const examples = [...guide.matchAll(/\*\*Example[^\n]+\n```\n([\s\S]+?)\n```/g)].map(match => match[1]);
  assert.ok(examples.length >= 14);
  for (const example of examples) {
    for (const bubble of example.split("\n\n")) {
      assert.ok(bubble.trim().split(/\s+/).length <= 14, bubble);
    }
  }
  for (const token of ["[Moon Sign]", "[Lagna]", "[Nakshatra]", "[Planet]", "[House]", "[Mahadasha]"]) {
    assert.ok(examples.some(example => example.includes(token)), token);
  }
  assert.ok(examples.some(example => example.includes("3 se 6 mahino")));
  assert.ok(examples.some(example => example.includes("Bholenath") && example.includes("daan")));
  assert.ok(examples.some(example => example.includes("Naam:\nJanam Tithi:\nSamay:")));
});
