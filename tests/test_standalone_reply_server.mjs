import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createStandaloneReplyServer } from "../scripts/astrofriend-standalone-replies.mjs";

const env = {
  VEDASTRO_DIRECT_DEV_ENABLED: "1",
  VEDASTRO_DIRECT_ENVIRONMENT: "development",
  ASTROFRIEND_STANDALONE_REPLY_TOKEN: "fictional-test-token",
};

test("standalone replies require a dev route and service credential", () => {
  assert.throws(() => createStandaloneReplyServer({ env: {} }));
  assert.throws(() =>
    createStandaloneReplyServer({
      env: {
        ...env,
        ASTROFRIEND_DIRECT_MODE: "production",
        ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
      },
    }),
  );
});

test("reuses the direct request and reply contract over authenticated HTTP", async (t) => {
  const calls = [];
  const server = createStandaloneReplyServer({
    env,
    calculate: async (payload) => {
      calls.push(payload);
      return {
        schema: "vedastro-direct-reply-v1",
        reply: "I can answer that.",
        answer_response_flow: "open_calculation",
        answer_reading_tools: ["get_horoscope_predictions"],
        answer_model_calls: 1,
      };
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const path = origin + "/astrofriend/direct-answer";
  const headers = {
    Authorization: "Bearer fictional-test-token",
    "Content-Type": "application/json",
  };
  const payload = {
    user_id: "+12025550123",
    query: "What does my chart say about this year?",
    language: "english",
    history: [{ role: "user", text: "I want to focus on work." }],
    birth: { date: "1995-08-10", time: "13:30", location_name: "Kanpur" },
    reply_surface: "whatsapp",
  };
  assert.equal((await fetch(origin + "/health")).status, 200);
  assert.equal((await fetch(origin + "/v1/responses", { headers })).status, 404);
  assert.equal((await fetch(path, { method: "POST", body: "{}" })).status, 401);
  assert.equal((await fetch(path, { method: "POST", headers, body: "{}" })).status, 400);
  assert.equal(calls.length, 0);
  const reply = await fetch(path, { method: "POST", headers, body: JSON.stringify(payload) });
  assert.equal(reply.status, 200);
  const body = await reply.json();
  assert.equal(body.schema, "vedastro-direct-reply-v1");
  assert.deepEqual(body.answer_reading_tools, ["get_horoscope_predictions"]);
  assert.deepEqual(calls, [payload]);
});
