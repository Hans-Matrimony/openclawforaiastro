import assert from "node:assert/strict";
import test from "node:test";
import { formatOpenCalculationBubbles } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { omitRedundantLocationDisclaimer } from "../extensions/reviewed-reading/direct/location-outlook.mjs";

const chart = ["get_horoscope_predictions"];

test("keeps the wedding location signal and the next paragraph", () => {
  const outlook = "Kundli ke sanket Delhi se alag, kisi doosre shehar ki taraf zyada hain";
  const family = "Ghar-parivaar ya pehchaani jagah ka sambandh bhi bana rahega.";
  const reply = `${outlook}; exact shehar chart se nahi bataya ja sakta.\n\n${family}`;
  assert.equal(formatOpenCalculationBubbles(reply, chart), `${outlook}.\n\n${family}`);
  assert.equal(omitRedundantLocationDisclaimer(`${outlook}. Shehar kundli se bataya nahi ja sakta.`), `${outlook}.`);
});

test("handles English and Hindi without changing the supported forecast", () => {
  assert.equal(omitRedundantLocationDisclaimer("The outlook points to another city. The exact city cannot be determined from the chart."),
    "The outlook points to another city.");
  assert.equal(omitRedundantLocationDisclaimer("दूसरे शहर के संकेत हैं। सटीक शहर कुंडली से नहीं बताया जा सकता।"),
    "दूसरे शहर के संकेत हैं।");
});

test("preserves actual lookup issues and replies without a supported location outlook", () => {
  const birthplace = "Aapke janm ka gaon nahi mil raha. Uska zila bata sakte hain?";
  const onlyLimit = "Exact shehar kundli se nahi bataya ja sakta.";
  assert.equal(formatOpenCalculationBubbles(birthplace, []), birthplace);
  assert.equal(omitRedundantLocationDisclaimer(onlyLimit), onlyLimit);
});
