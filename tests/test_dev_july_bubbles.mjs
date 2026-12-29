import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../dev-july/" + path, import.meta.url), "utf8").replaceAll("\r", "");
const workspace = "app/whatsapp-support/workspace-astrologer/";

const bubbles = text => text.trim().split(/\n\s*\n/);
const words = text => text.trim().split(/\s+/).length;

test("the entire July reply shares one budget, even on detailed and repeated questions", () => {
  const guides = ["AGENTS", "SOUL", "GUARDRAILS", "WORKFLOW", "KUNDLI_RESPONSE"];
  for (const path of [".pi/prompts/astrologer.md", ...guides.map(name => workspace + name + ".md")]) {
    const text = read(path);
    assert.match(text, /at most 3 bubbles for the entire reply/i, path);
    assert.match(text, /25-35 words total/i, path);
    assert.doesNotMatch(text, /(?:3[-–]4|4[-–]7|[4-7]) (?:short )?bubbles|split long .*bubbles|give each complete thought its own bubble/i, path);
  }
});

test("workflow and persona examples keep dates, remedies and a question within three bubbles", () => {
  for (const name of ["WORKFLOW", "SOUL"]) {
    const text = read(workspace + name + ".md");
    const examples = [...text.matchAll(/\x60{3}\n([^\x60]+?)\n\x60{3}/g)].map(m => m[1]);
    const readings = examples.filter(s => /Bholenath|Surya Dev|Saraswati mantra/.test(s));
    assert.ok(readings.length >= 3, name);
    for (const reply of readings) {
      assert.ok(bubbles(reply).length <= 3, reply);
      assert.ok(words(reply) <= 36, reply);
    }
    if (name === "WORKFLOW") {
      const timing = readings.find(s => s.includes("Bholenath"));
      assert.match(bubbles(timing)[0], /March 2028 se May 2029 ke beech shaadi/);
      assert.match(bubbles(timing)[2], /\?$/);
    }
  }
});

test("reading examples keep complete short bubbles, chart details, remedies and forms", () => {
  const guide = read(workspace + "KUNDLI_RESPONSE.md");
  const examples = [...guide.matchAll(/\*\*Example[^\n]+\n```\n([\s\S]+?)\n```/g)].map(match => match[1]);
  assert.ok(examples.length >= 14);
  for (const example of examples) {
    const parts = bubbles(example);
    assert.ok(parts.length <= 3, example);
    assert.ok(words(example) <= 35, example);
    for (const bubble of parts) {
      assert.ok(words(bubble) <= 14, bubble);
    }
  }
  for (const token of ["[Moon Sign]", "[Lagna]", "[Nakshatra]", "[Planet]", "[House]", "[Mahadasha]"]) {
    assert.ok(examples.some(example => example.includes(token)), token);
  }
  const family = examples.find(s => s.includes("3 se 6 mahino"));
  assert.match(family, /tanaav kam ho sakta hai/);
  assert.match(family, /shaanti se baat/);
  assert.match(family, /Hanuman Chalisa.*kapoor/);
  assert.ok(examples.some(example => example.includes("Bholenath") && example.includes("daan")));
  assert.ok(examples.some(example => example.includes("Naam:\nJanam Tithi:\nSamay:")));
});
