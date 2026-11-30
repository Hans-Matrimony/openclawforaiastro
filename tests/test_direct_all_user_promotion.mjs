import assert from "node:assert/strict";
import test from "node:test";
import { conversationProgressEnabled } from "../extensions/reviewed-reading/direct/conversation-progress.mjs";
import { profileExtractionEnabled } from "../extensions/reviewed-reading/profile-extraction.mjs";

void test("all-user routing and extraction require an explicit production promotion and valid phone", () => {
  const env = {
    ASTROFRIEND_CONVERSATION_PROGRESS_ENABLED: "1",
    ASTROFRIEND_PILOT_FOCUSED_READING_ENABLED: "1",
    ASTROFRIEND_DIRECT_MODE: "production",
    ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
  };
  const phone = "+12025550123";
  for (const enabled of [conversationProgressEnabled, profileExtractionEnabled]) {
    const check = enabled === profileExtractionEnabled ? (e, u) => enabled(u, e) : enabled;
    assert.equal(check(env, phone), false);
    assert.equal(check({ ...env, ASTROFRIEND_REVIEWED_REPLIES_ALL_USERS: "1" }, phone), true);
    for (const flag of ["0", "true", "yes", ""]) {
      assert.equal(check({ ...env, ASTROFRIEND_REVIEWED_REPLIES_ALL_USERS: flag }, phone), false);
    }
    for (const key of ["ASTROFRIEND_DIRECT_MODE", "ASTROFRIEND_DIRECT_ENVIRONMENT"]) {
      assert.equal(
        check({ ...env, ASTROFRIEND_REVIEWED_REPLIES_ALL_USERS: "1", [key]: "staging" }, phone),
        false,
      );
    }
    for (const invalid of ["", "arbitrary-user", "+100", "+00000000000"]) {
      assert.equal(check({ ...env, ASTROFRIEND_REVIEWED_REPLIES_ALL_USERS: "1" }, invalid), false);
    }
  }
});
