import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createStandaloneReplyServer } from "../scripts/astrofriend-standalone-replies.mjs";
import { directReleaseEnabled } from "../extensions/reviewed-reading/direct/release.mjs";

test("standalone production requires matching release configuration and a strong service token", () => {
  const env = {
    ASTROFRIEND_DIRECT_MODE: "production",
    ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
    ASTROFRIEND_STANDALONE_REPLY_TOKEN: "fictional-production-service-token-only",
  };
  assert.throws(() => createStandaloneReplyServer({ env: {...env, ASTROFRIEND_STANDALONE_REPLY_TOKEN:"weak"} }));
  assert.throws(() => createStandaloneReplyServer({ env: {...env, ASTROFRIEND_DIRECT_MODE:"staging"} }));
  assert.ok(createStandaloneReplyServer({ env }));
});

test("staging serves new users and authenticated follow-up generation without OpenClaw", async (t) => {
  const env = {
    ASTROFRIEND_DIRECT_MODE: "staging",
    ASTROFRIEND_DIRECT_ENVIRONMENT: "staging",
    ASTROFRIEND_STANDALONE_REPLY_TOKEN: "fixture-only-service-token",
  };
  assert.equal(directReleaseEnabled({...env, ASTROFRIEND_DIRECT_ENVIRONMENT:"production"}, "fixture"), false);
  const calls = [];
  const server = createStandaloneReplyServer({
    env,
    calculate: async (value) => {
      calls.push(value.user_id);
      return { reply: "Fictional chat." };
    },
    generateFollowup: async (value, options) => {
      assert.equal(options.env, env);
      assert.equal(value.history[0].text, "How do I care for mint?");
      calls.push("follow-up");
      return { reply: "Did the mint get enough sunlight?" };
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const endpoint = `http://127.0.0.1:${server.address().port}/astrofriend/`;
  const headers = { Authorization: "Bearer " + env.ASTROFRIEND_STANDALONE_REPLY_TOKEN };
  const followup = { history:[{role:"user",text:"How do I care for mint?"}], memory:[], gender:"unknown", language:"english" };
  const post = (route, value, options = headers) => fetch(endpoint + route, { method:"POST", headers:options, body:JSON.stringify(value) });
  assert.equal((await post("proactive-followup", followup, {})).status, 401);
  assert.equal((await post("proactive-followup", {...followup, invalid:true})).status, 400);
  for (const surface of ["app", "web", "whatsapp"]) {
    const result = await post("direct-answer", { user_id:"fictional-" + surface, query:"Hello", history:[], language:"english", reply_surface:surface });
    assert.equal(result.status, 200);
  }
  const result = await post("proactive-followup", followup);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).reply, "Did the mint get enough sunlight?");
  assert.deepEqual(calls, ["fictional-app", "fictional-web", "fictional-whatsapp", "follow-up"]);
});

