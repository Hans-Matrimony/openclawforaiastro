import assert from "node:assert/strict";
import test from "node:test";
import { formatOpenCalculationBubbles } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { omitRedundantOutlookDisclaimers } from "../extensions/reviewed-reading/direct/location-outlook.mjs";

const chart = ["get_horoscope_predictions"];

test("keeps the wedding location signal and the next paragraph", () => {
  const outlook = "Kundli ke sanket Delhi se alag, kisi doosre shehar ki taraf zyada hain";
  const family = "Ghar-parivaar ya pehchaani jagah ka sambandh bhi bana rahega.";
  const reply = `${outlook}; exact shehar chart se nahi bataya ja sakta.\n\n${family}`;
  assert.equal(formatOpenCalculationBubbles(reply, chart), `${outlook}.\n\n${family}`);
  assert.equal(omitRedundantOutlookDisclaimers(`${outlook}. Shehar kundli se bataya nahi ja sakta.`), `${outlook}.`);
});

test("keeps both date bounds and the natural estimate when dropping the stock guarantee line", () => {
  const outlook = "May 2027 se March 2028 ke beech shaadi ki sambhavana behtar dikh rahi hai";
  assert.equal(omitRedundantOutlookDisclaimers(`${outlook}, lekin pakki guarantee nahi hai.`), `${outlook}.`);
  assert.equal(omitRedundantOutlookDisclaimers(`${outlook}.\n\nPakki guarantee nahi.`), `${outlook}.`);
});

test("handles English and Hindi without changing the supported forecast", () => {
  assert.equal(omitRedundantOutlookDisclaimers("The outlook points to another city. The exact city cannot be determined from the chart."),
    "The outlook points to another city.");
  assert.equal(omitRedundantOutlookDisclaimers("दूसरे शहर के संकेत हैं। सटीक शहर कुंडली से नहीं बताया जा सकता। पक्की गारंटी नहीं है।"),
    "दूसरे शहर के संकेत हैं।");
});

test("preserves actual lookup issues and does not make a definitive statement from an uncertain reply", () => {
  const birthplace = "Aapke janm ka gaon nahi mil raha. Uska zila bata sakte hain?";
  const onlyLimit = "Exact shehar kundli se nahi bataya ja sakta.";
  const onlyLimitWithoutSupport = "Your wedding will happen in May 2027. This is not guaranteed.";
  assert.equal(formatOpenCalculationBubbles(birthplace, []), birthplace);
  assert.equal(omitRedundantOutlookDisclaimers(onlyLimit), onlyLimit);
  assert.equal(omitRedundantOutlookDisclaimers(onlyLimitWithoutSupport), onlyLimitWithoutSupport);
});
