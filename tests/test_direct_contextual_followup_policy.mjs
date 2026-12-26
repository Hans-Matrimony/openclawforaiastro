import assert from "node:assert/strict";
import test from "node:test";
import { formatOpenCalculationBubbles } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { splitReadingBubbles } from "../extensions/reviewed-reading/direct/pilot-bubbles.mjs";
import { openCalculationFlow } from "../extensions/reviewed-reading/direct/open-calculation-flow.mjs";

void test("same writer receives contextual closing and exception rules without an extra call", async () => {
  const reply = "Your experience can help you decide which roles fit.\n\nWhat kind of work would you like to explore next?";
  let calls = 0;
  const result = await openCalculationFlow({ query: "How should I explore a new career?", language: "english", history: [] }, {
    reviewEnabled: false,
    execute: () => assert.fail("Practical advice requires no chart"),
    generate: async ({ messages }) => {
      calls++;
      const prompt = messages[0].content;
      assert.match(prompt, /ONE brief, context-specific follow-up question in its own final chat paragraph/);
      assert.match(prompt, /date bounds and any verdict before this question/);
      assert.match(prompt, /Make the follow-up genuinely curiosity-driven/);
      assert.match(prompt, /Avoid stock closing questions/);
      assert.match(prompt, /connect a specific concern, meaningful contrast, or practical implication/);
      assert.match(prompt, /roughly 6-12 words/);
      assert.match(prompt, /illustrative approaches, not canned questions/);
      assert.match(prompt, /Never tease a secret, promise a surprising revelation/);
      assert.match(prompt, /respond to the answer first; ask another question only if it advances that thread/);
      assert.match(prompt, /withhold an answer, imply a hidden prediction, or pressure the user to reply/);
      assert.match(prompt, /payment or access replies, birth intake/);
      assert.match(prompt, /explicit requests for no questions or listening only/);
      assert.match(prompt, /Never repeat a question already answered or just asked/);
      assert.match(prompt, /Do not repeat the last assistant question, even with different words/);
      assert.match(prompt, /Do not run a fresh chart or timing calculation unless/);
      assert.match(prompt, /this yes is an acknowledgment, not a new astrology question: do not recalculate or restate that reading/);
      assert.match(prompt, /never tum, tumhara, tumhari, tu, tera or tujhe/);
      assert.match(prompt, /No qualifying window by itself is not unfavorable evidence/);
      assert.match(prompt, /named running or upcoming antardasha\/mahadasha/);
      assert.match(prompt, /never invent a period lord, placement, date or association/);
      assert.match(prompt, /ONE short separate reason paragraph immediately after the timing bubble/);
      assert.match(prompt, /one compact sentence of about 15-22 words/);
      assert.match(prompt, /Preserve material opposing evidence/);
      assert.match(prompt, /Select AT MOST TWO factors total/);
      assert.match(prompt, /Do not choose two supportive factors while omitting a material opposing factor/);
      assert.match(prompt, /never merge the reason into the opening/);
      assert.match(prompt, /only when an adult explicitly welcomes it/);
      assert.match(prompt, /Stay platonic when age is unknown or the user is a minor/);
      assert.match(prompt, /For a direct yes[/]no personal astrology question without a requested timing window/);
      assert.match(prompt, /begin the answer with the explicit equivalent of Yes or No/);
      assert.match(prompt, /A negative direction describes weaker or challenging traditional indications/);
      assert.match(prompt, /factor_balance opposing_only and no other relevant supporting evidence, answer No/);
      assert.match(prompt, /do not switch to Yes just because the event remains possible/);
      assert.match(prompt, /their count is not a severity score/);
      assert.match(prompt, /do not prefix Yes or No to a different proposition/);
      assert.match(prompt, /Do not add a verdict to greetings, acknowledgments, emotional support, payment, birth intake/);
      return { finish_reason: "stop", message: { content: reply } };
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.reply, reply);
  assert.deepEqual(result.tools, []);
});

void test("timing display keeps explicit verdict and natural closing after the full evidence", () => {
  const first = "December 2026 se March 2027 tak ka samay behtar dikh raha hai kyunki sthir pragati ke sanket milte hain, lekin kuch rukawatein bhi hain. Is dauran prayas jaari rakhna upyogi ho sakta hai aur nayi sambhavana mil sakti hai.";
  const followup = "Aap abhi kis tarah ki naukri dekh rahe hain?";
  for (const verdict of [
    "Haan, is dauran sambhavana achhi dikh rahi hai.",
    "Haan, sambhavana hai, lekin rukawatein bhi hain.",
    "Nahi, is dauran anukool sanket kam dikh rahe hain.",
    "Koi khaas samay saamne nahi aaya."
  ]) {
    const draft = [first, verdict, followup].join("\n\n");
    assert.deepEqual(formatOpenCalculationBubbles(draft, ["calculate_event_timing"]).split("\n\n"), [first, verdict, followup]);
    assert.equal(formatOpenCalculationBubbles(draft, []), splitReadingBubbles(draft));
  }
});

void test("formatting cannot invent a directional answer or modify non-timing responses", () => {
  for (const reply of ["Koi khaas samay nahi dikh raha.", "I hear how difficult this has been.\n\nTake your time.", "Thanks!", "Name:\nDate of Birth:", "Here is the link https://example.com\n\nRead it when ready."]) {
    assert.equal(formatOpenCalculationBubbles(reply, []), splitReadingBubbles(reply));
    assert.equal(formatOpenCalculationBubbles(reply, ["calculate_event_timing"]), reply);
  }
});

void test("four-bubble reading preserves the verified reason before the verdict and companion", () => {
  const bubbles = [
    "March se June 2027 ke beech naukri ke liye behtar avsar dikh rahe hain.",
    "Is fictional example me Budh ki antardasha aur career bhav ke supportive sanket hain, lekin Shani ki sthiti der ka sanket deti hai.",
    "Haan, sambhavana hai, lekin prayas aur dhairya zaroori hain.",
    "Aap abhi kis tarah ki role ke liye apply kar rahe hain?"
  ];
  assert.deepEqual(formatOpenCalculationBubbles(bubbles.join("\n\n"), ["calculate_event_timing"]).split("\n\n"), bubbles);
});

void test("actual merged verdict and question are separated without changing any wording", () => {
  const opening = "January se June 2027 tak naukri ke avsar dikh rahe hain.";
  const verdict = "**Haan, is avadhi mein naukri milne ke sanket achhe hain.**";
  const question = "Kya aap abhi naukri dhoondh rahe hain ya interview de rahe hain?";
  const draft = opening + "\n\n" + verdict + " " + question;
  assert.deepEqual(formatOpenCalculationBubbles(draft, ["calculate_event_timing"]).split("\n\n"), [opening, verdict, question]);
  assert.equal(formatOpenCalculationBubbles(draft, []), splitReadingBubbles(draft));
});

void test("WhatsApp timing removes only the standalone third verdict", () => {
  const timing = ["March se June 2027 tak shaadi ke yog anukool dikh rahe hain.",
    "Guru ki antardasha is samay rishte mein pragati ka sanket deti hai."];
  const question = "Aap dono ne shaadi ke baare mein baat ki hai?";
  const tools = ["calculate_event_timing"];
  const expected = [...timing, question].join("\n\n");
  for (const verdict of [
    "Haan, is dauran shaadi ke yog anukool dikh rahe hain, par yeh tay nahi hota ki shaadi aapki girlfriend se hi hogi.",
    "Nahi, yeh nahi hoga.",
    "Haan, yeh cheez ho payegi.",
  ]) {
    const draft = [...timing, verdict, question].join("\n\n");
    assert.equal(formatOpenCalculationBubbles(draft, tools, "whatsapp"), expected);
    assert.equal(formatOpenCalculationBubbles(draft, tools, "app"), draft);
    assert.equal(formatOpenCalculationBubbles(draft, tools, "web"), draft);
    assert.equal(formatOpenCalculationBubbles(draft, [], "whatsapp"), draft);
  }
  const standalone = ["Nahi, yeh nahi hoga.", timing[1], question].join("\n\n");
  assert.equal(formatOpenCalculationBubbles(standalone, tools, "whatsapp"), standalone);
  assert.equal(formatOpenCalculationBubbles(expected, tools, "whatsapp"), expected);
  const beginsWithHaan = "Haan, march se June 2027 tak ka samay behtar dikh raha hai.";
  const alreadyThree = [beginsWithHaan, timing[1], question].join("\n\n");
  assert.equal(formatOpenCalculationBubbles(alreadyThree, tools, "whatsapp"), alreadyThree);
});

void test("a favorable opening with Haan and no verdict is separated conservatively", () => {
  const first = "Haan, naukri ke liye January se June 2027 tak ka samay behtar dikh raha hai.";
  const reason = "Guru career se jude kshetra ko sahara deta hai; Rahu ki kathin sthiti rukavat la sakti hai.";
  const question = "Aap kis tarah ki naukri ke liye apply kar rahe hain?";
  const draft = [first, reason, question].join("\n\n");
  assert.deepEqual(formatOpenCalculationBubbles(draft, ["calculate_event_timing"]).split("\n\n"), [first.replace("Haan, naukri", "Naukri"), reason, "Haan, is dauran sambhavana behtar dikh rahi hai.", question]);
  const negative = ["Agle mahine koi khaas samay nahi dikh raha.",reason,question].join("\n\n");
  assert.equal(formatOpenCalculationBubbles(negative,["calculate_event_timing"]),negative);
  const complete = [first,reason,"Haan, sambhavana hai.",question].join("\n\n");
  assert.equal(formatOpenCalculationBubbles(complete,["calculate_event_timing"]),complete);
  assert.equal(formatOpenCalculationBubbles(draft,[]),splitReadingBubbles(draft));
});
