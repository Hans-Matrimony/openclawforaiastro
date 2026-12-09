import assert from "node:assert/strict";
import test from "node:test";
import { profileOwnershipConflict } from "../extensions/reviewed-reading/direct/profile-ownership.mjs";
const value = {
  user_name: "Nisha",
  birth: { date: "1994-06-03", time: "10:10", location_name: "Mumbai" },
  query: "Meri shaadi kab hogi?",
  history: [
    { role: "user", text: "Mera name Rohan h mai jis larki se pyar krta hu uska name Nisha h" },
  ],
};
test("explicit self identity and a named related person expose the legacy profile conflict", () => {
  assert.deepEqual(profileOwnershipConflict(value), {
    claimed_self_name: "Rohan",
    stored_profile_name: "Nisha",
  });
  assert.deepEqual(
    profileOwnershipConflict({
      ...value,
      history: [{ role: "user", text: "My name is Rohan. My girlfriend is Nisha." }],
    }),
    { claimed_self_name: "Rohan", stored_profile_name: "Nisha" },
  );
});
test("matching identities, ordinary name changes, examples and assistant claims do not quarantine a chart", () => {
  for (const change of [
    { user_name: "Rohan Kumar" },
    { birth: null },
    { history: [{ role: "assistant", text: value.history[0].text }] },
    { history: [{ role: "user", text: "Example: " + value.history[0].text }] },
    { history: [{ role: "user", text: "My name is Rohan" }] },
    { history: [{ role: "user", text: "Nisha is my girlfriend" }] },
  ]) {
    assert.equal(profileOwnershipConflict({ ...value, ...change }), null);
  }
});
