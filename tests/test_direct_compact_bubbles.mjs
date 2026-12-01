import assert from "node:assert/strict";
import test from "node:test";
import { splitReadingBubbles } from "../extensions/reviewed-reading/direct/pilot-bubbles.mjs";

const tokens = (text) => text.trim().split(/\s+/u);
for (const text of [
  "Naukri ke liye January 2027 se June 2027 tak ka samay behtar dikh raha hai, is dauran mehnat ka fayda mil sakta hai aur kaam ki disha saaf ho sakti hai; lekin jaldi mein faisla lene se bachna aur apne kaam ki tayari ko dhyan se rakhna zaroori rahega.",
  "नौकरी के लिए जनवरी 2027 से जून 2027 तक का समय बेहतर दिख रहा है। इस दौरान मेहनत का फल मिल सकता है, लेकिन जल्दबाज़ी में फ़ैसला लेने से बचना और अपनी तैयारी पर ध्यान देना ज़रूरी रहेगा।",
  "வேலை கிடைப்பதற்கு ஜனவரி 2027 முதல் ஜூன் 2027 வரை சாதகமான வாய்ப்புகள் தெரிகின்றன. இந்த நேரத்தில் உங்கள் முயற்சிகளைத் தொடருங்கள், ஆனால் அவசரமாக முடிவெடுப்பதைத் தவிர்த்து கவனமாகச் செயல்படுங்கள்.",
]) {
  void test(`compact bubbles preserve source words and dates: ${text.slice(0, 18)}`, () => {
    const reply = splitReadingBubbles(text, 25, 180);
    assert.deepEqual(tokens(reply), tokens(text));
    const bubbles = reply.split("\n\n");
    assert.ok(bubbles.length > 1);
    for (const bubble of bubbles) {
      assert.ok(tokens(bubble).length <= 25);
      assert.ok(bubble.length <= 180);
    }
  });
}

void test("compact formatting keeps short warmth and meaningful limitations", () => {
  const reply =
    "Yeh dukhna samajh aata hai. Main sun rahi hoon.\n\nYeh samay unke lautne ki tareekh nahi batata.";
  assert.equal(splitReadingBubbles(reply, 25, 180), reply);
});

void test("legacy callers retain sentence-preserving defaults", () => {
  const sentence = Array.from({ length: 50 }, (_, i) => `word${i}`).join(" ") + ".";
  assert.equal(splitReadingBubbles(sentence), sentence);
});

void test("compact bubbles move a complete sentence rather than splitting it to fill space", () => {
  const first = "Aapki mehnat aur tayari se naye mauke banne ki sambhavana dikh rahi hai.";
  const second =
    "Faisla lete waqt apni zarooraton aur kaam ki sharton ko bhi dhyan se dekhna madadgar rahega.";
  assert.equal(splitReadingBubbles(first + " " + second, 25, 180), first + "\n\n" + second);
});

void test("short complete regional sentences can exceed the word target without dangling fragments", () => {
  const first =
    "Tamari kundalima careerma mehnat ane discipline sara paksh chhe; Shani majboot hovathi dheerajthi kaam karvani kshamata dekhay chhe.";
  const second =
    "Mushkel paksh e chhe ke Budh careerna kshetre nablo chhe, etle nirnay levama ke potani vaat spasht karvama munjavan thai shake; pragati ane faydana sanket mishrit chhe.";
  assert.ok(tokens(second).length > 25);
  assert.ok(second.length <= 180);
  assert.equal(splitReadingBubbles(first + " " + second, 25, 180), first + "\n\n" + second);
});

void test("structured and linked content is not split into prose bubbles", () => {
  for (const reply of [
    '{"reply":"preserve this payload"}',
    "```text\nkeep code\n```",
    "Read https://example.com/a/long/path for details.",
    "| Topic | Timing |\n|---|---|\n| Career | January 2027 |",
  ]) {
    assert.equal(splitReadingBubbles(reply, 25, 180), reply);
  }
});
