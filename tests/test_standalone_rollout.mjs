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

test("auxiliary routes keep per-request input and reject model or tool escalation", async (t) => {
  const token = "fictional-auxiliary-token";
  const calls = [];
  const server = createStandaloneReplyServer({
    env: { ASTROFRIEND_DIRECT_MODE: "staging", ASTROFRIEND_DIRECT_ENVIRONMENT: "staging",
      ASTROFRIEND_STANDALONE_REPLY_TOKEN: token, OPENROUTER_API_KEY: "fixture-key",
      ASTROFRIEND_CONVERSATION_MODEL: "default-model", ASTROFRIEND_AUXILIARY_CLASSIFICATION_MODEL: "classifier" },
    fetchAuxiliary: async (url, request) => {
      assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
      const payload = JSON.parse(request.body);
      calls.push(payload);
      const content = payload.messages.at(-1).content;
      return Response.json({ choices: [{ finish_reason: content === "incomplete" ? "length" : "stop", message: { content } }] });
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const route = `http://127.0.0.1:${server.address().port}/astrofriend/completion/`;
  const post = (task, body, auth = token) => fetch(route + task, {
    method: "POST", headers: { Authorization: "Bearer " + auth }, body: JSON.stringify(body),
  });
  const input = text => ({ model: "ignored-caller-model", messages: [{ role: "user", content: text }], max_tokens: 10, temperature: 0 });
  assert.equal((await post("classification", input("fictional-a"), "wrong")).status, 401);
  assert.equal((await post("missing", input("fictional-a"))).status, 404);
  assert.equal((await post("classification", { ...input("fictional-a"), tools: [] })).status, 400);
  assert.equal((await post("classification", { ...input("fictional-a"), max_tokens: 65 })).status, 400);
  assert.equal(calls.length, 0);
  const tasks = ["classification", "extraction", "enforcement", "support", "preview", "nudge"];
  for (const group of [tasks.slice(0, 3), tasks.slice(3)]) {
    const results = await Promise.all(group.map(task => post(task, input(task))));
    for (const [index, result] of results.entries()) {
      assert.equal(result.status, 200);
      assert.equal((await result.json()).choices[0].message.content, group[index]);
    }
  }
  assert.equal(calls.find(body => body.messages[0].content === "classification").model, "classifier");
  assert.equal(calls.find(body => body.messages[0].content === "support").model, "default-model");
  const error = await post("support", input("incomplete"));
  assert.equal(error.status, 503);
  assert.deepEqual(await error.json(), { error: "auxiliary_completion_unavailable" });
});

test("standalone profile extraction uses its own phone-scoped enrollment without sending identity upstream", async (t) => {
  const token = "fixture-only-profile-token";
  const user = "+12025550123";
  const message = "I was born in Pune.";
  let calls = 0;
  const server = createStandaloneReplyServer({
    env: { ASTROFRIEND_DIRECT_MODE: "pilot", ASTROFRIEND_DIRECT_ENVIRONMENT: "staging",
      ASTROFRIEND_DIRECT_TEST_USERS: user, ASTROFRIEND_STANDALONE_REPLY_TOKEN: token,
      OPENROUTER_API_KEY: "fixture-key", ASTROFRIEND_CONVERSATION_MODEL: "default-model" },
    fetchProfile: async (_url, options) => {
      calls++;
      const data = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
      assert.equal(data.message, message);
      assert.equal(data.user_id, undefined);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"profiles":[]}' } }] });
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const endpoint = `http://127.0.0.1:${server.address().port}/astrofriend/profile-extract`;
  const post = (user_id, auth = token) => fetch(endpoint, { method: "POST", headers: { Authorization: `Bearer ${auth}` },
    body: JSON.stringify({ user_id, message, history: [], awaiting_birth_details: true }) });
  assert.equal((await post(user, "invalid")).status, 401);
  assert.equal((await post("+12025550124")).status, 400);
  assert.equal((await post("fictional-user")).status, 400);
  assert.equal(calls, 0);
  const accepted = await post(user);
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).schema, "profile-extraction-v1");
  assert.equal(calls, 1);
});

