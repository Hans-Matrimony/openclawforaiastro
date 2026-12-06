import assert from "node:assert/strict";
import test from "node:test";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { spellingTownSource } from "../extensions/reviewed-reading/direct/spelling-town-source.mjs";
import { selfPlaceSource } from "../extensions/reviewed-reading/direct/self-place-source.mjs";
import { userSourceText } from "../extensions/reviewed-reading/direct/user-source-text.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

const u = text => ({ role: "user", text }), a = text => ({ role: "assistant", text });
const value = { user_id: "fictional-town-spelling", user_gender: "male", language: "hinglish", reply_surface: "whatsapp",
  profile_update_status: "saved", query: "Aur kuch mere bare me bata sakte ho?",
  birth: { date: "18 October 1998", time: "03:55 AM", location_name: "मुहम्मदाबाद शैव टोला" }, history: [
    u("Date of birth - 18 Oct 1998\nTime - 3:55 am\nTown - Mohammadabad"),
    a("Town ka district bata dijiye."),
    u("Town - mohammadabad\nTehsil - Mohammadabad\nDistrict - ghazipur\nPin - 233227"),
    a("Mohammadabad ki sthaniya bhasha wali spelling bata sakte hain?"), u("मुहम्मदाबाद शैव टोला"),
  ] };
const selection = { message_index: 2, text: "mohammadabad", qualifier_sources: [{ message_index: 2, text: "ghazipur" }] };

void test("local-spelling answers retain the explicitly supplied matching birth town and district", () => {
  assert.deepEqual(spellingTownSource(value, value.birth.location_name, geocode), selection);
  assert.deepEqual(selfPlaceSource(value, value.birth.location_name, geocode), selection);
});

void test("town reuse rejects another person, an unmatched birth form, corrections and missing district", () => {
  const changed = (index, text, role = "user") => ({ ...value, history: value.history.map((r, i) => i === index ? { role, text } : r) });
  for (const candidate of [
    changed(0, "My husband's\nDate of birth - 18 Oct 1998\nTime - 3:55 am\nTown - Mohammadabad"),
    changed(0, "Date of birth - 19 Oct 1998\nTime - 3:55 am\nTown - Mohammadabad"),
    changed(0, "Date of birth - 18 Oct 1998\nTime - 4:55 am\nTown - Mohammadabad"),
    changed(0, value.history[0].text, "assistant"),
    changed(2, "Town - mohammadabad\nDistrict - ghazipur", "assistant"),
    changed(2, "Town - mohammadabad\nTehsil - Mohammadabad"),
    changed(2, "Town - mohammadabad\nDistrict - ghazipur\nState - Bihar"),
    changed(3, "Your husband's local spelling?", "assistant"),
    changed(3, "Your new birthplace?", "assistant"),
    { ...value, query: "Actually my town is wrong" },
    { ...value, query: "Town - Jaipur" },
    { ...value, history: [...value.history, u("Meri beti ki details dekhna")] },
  ]) {
    assert.equal(spellingTownSource(candidate, value.birth.location_name, geocode), null);
  }
});

void test("literal source copying preserves user casing without accepting a different word", () => {
  assert.equal(userSourceText("District - ghazipur", "Ghazipur"), "ghazipur");
  assert.equal(userSourceText("time 3:55 am", "3:55 AM"), "3:55 am");
  assert.equal(userSourceText("District - ghazipur", "Ghazipur Uttar Pradesh"), null);
  assert.equal(userSourceText("District - ghazipur", "Gazipur"), null);
  assert.equal(userSourceText(null, "Ghazipur"), null);
});

for (const explicit of [false, true]) {
  void test(`the real adapter calculates the retained town in one tool round: explicit=${explicit}`, async () => {
    const before = structuredClone(value); let calls = 0;
    const result = await openCalculationAnswer(value, { env: { OPENROUTER_API_KEY: "test", ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0" },
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        if (++calls === 1) {
          const args = { subject: "self", ...(explicit ? { birth_fields: {
            date: { message_index: 0, text: "18 Oct 1998" }, time: { message_index: 0, text: "3:55 AM" },
            place: { message_index: 4, text: value.birth.location_name,
              qualifier_sources: [{ message_index: 2, text: "Ghazipur" }] },
          } } : {}) };
          return Response.json({ choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{ id: "town", type: "function",
            function: { name: "mcp__VedAstro__get_horoscope_predictions", arguments: JSON.stringify(args) } }] } }] });
        }
        const packet = JSON.parse(body.messages.findLast(row => row.role === "tool").content);
        assert.ok(packet.chart_factors, JSON.stringify(packet));
        return Response.json({ choices: [{ finish_reason: "stop", message: { content: "Aapke chart ke sanket mil gaye hain." } }] });
      } });
    assert.equal(calls, 2); assert.deepEqual(result.answer_reading_tools, ["get_horoscope_predictions"]);
    assert.deepEqual(value, before, "Never overwrite the stored neighborhood or source messages");
  });
}
