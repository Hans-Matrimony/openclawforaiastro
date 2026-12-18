import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import http from "node:http";
import { Readable } from "node:stream";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createStandaloneReplyServer } from "../scripts/astrofriend-standalone-replies.mjs";

const env = {
  ASTROFRIEND_DIRECT_MODE: "staging",
  ASTROFRIEND_DIRECT_ENVIRONMENT: "staging",
  ASTROFRIEND_STANDALONE_REPLY_TOKEN: "load-test-fixture",
};

function payload(index) {
  return {
    user_id: `synthetic_${index}`,
    query: `Question ${index}`,
    language: "english",
    reply_surface: ["web", "app", "whatsapp"][index % 3],
    birth: {
      date: `${1990 + index % 15}-08-15`,
      time: `${String(index % 24).padStart(2, "0")}:20`,
      location_name: `Fixture Place ${index}`,
    },
    history: [{ role: "user", text: `History for ${index}` }],
  };
}

function inProcessPost(server, index) {
  const request = Object.assign(Readable.from([JSON.stringify(payload(index))]), {
    method: "POST", url: "/astrofriend/direct-answer",
    headers: { authorization: "Bearer load-test-fixture" },
  });
  return new Promise((resolve) => {
    const response = new EventEmitter();
    response.headers = {};
    response.setHeader = (name, value) => { response.headers[name] = value; };
    response.writeHead = (status) => { response.status = status; };
    response.end = (data) => {
      response.writableEnded = true;
      response.emit("close");
      resolve({ status: response.status, retryAfter: response.headers["Retry-After"], body: JSON.parse(data) });
    };
    server.emit("request", request, response);
  });
}

async function setup(t, settings, calculate, connections) {
  const server = createStandaloneReplyServer({ env: { ...env, ...settings }, calculate });
  server.listen({ host: "127.0.0.1", port: 0, backlog: connections });
  await once(server, "listening");
  const agent = new http.Agent({ keepAlive: true, maxSockets: connections });
  t.after(async () => {
    agent.destroy();
    await new Promise((resolve) => server.close(resolve));
  });
  return {
    server,
    post(index) {
      const data = JSON.stringify(payload(index));
      return new Promise((resolve, reject) => {
        const req = http.request({
          host: "127.0.0.1", port: server.address().port, path: "/astrofriend/direct-answer",
          method: "POST", agent, signal: AbortSignal.timeout(45_000),
          headers: {
            Authorization: "Bearer load-test-fixture", "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(data),
          },
        }, (res) => {
          const chunks = [];
          res.on("error", reject);
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => {
            try {
              resolve({
                status: res.statusCode, retryAfter: res.headers["retry-after"],
                body: JSON.parse(Buffer.concat(chunks).toString()),
              });
            } catch (error) {
              reject(error);
            }
          });
        });
        req.on("error", reject);
        req.end(data);
      });
    },
  };
}

test("2,000 overlapping standalone requests keep birth details and replies isolated", { timeout: 60_000 }, async (t) => {
  const requests = 2000;
  const activeLimit = 16;
  const received = new Set();
  let active = 0;
  let peak = 0;
  const { server, post } = await setup(t, {
    ASTROFRIEND_STANDALONE_MAX_ACTIVE: String(activeLimit),
    ASTROFRIEND_STANDALONE_MAX_QUEUED: String(requests),
    ASTROFRIEND_STANDALONE_QUEUE_TIMEOUT_MS: "35000",
  }, async (request) => {
    const index = Number(request.user_id.slice("synthetic_".length));
    assert.deepEqual(request, payload(index));
    assert.ok(!received.has(index), "A request started twice");
    received.add(index);
    peak = Math.max(peak, ++active);
    try {
      await delay(20 + index % 15);
      return { reply: `${request.user_id} ${request.birth.location_name} ${request.history[0].text}` };
    } finally {
      active--;
    }
  }, 128);
  const started = performance.now();
  // Half use real sockets. The other half arrive directly at the HTTP
  // handler in the same tick, independent of the OS's TCP backlog.
  const responses = await Promise.all(Array.from({ length: requests }, (_, index) =>
    index % 2 === 0 ? inProcessPost(server, index) : post(index)));
  for (const { status, body } of responses) assert.equal(status, 200, JSON.stringify(body));
  for (const [index, { body }] of responses.entries()) {
    const own = payload(index);
    assert.equal(body.reply, `${own.user_id} ${own.birth.location_name} ${own.history[0].text}`);
  }
  assert.equal(received.size, requests);
  assert.equal(peak, activeLimit);
  t.diagnostic(JSON.stringify({ requests, peak, elapsedMs: Math.round(performance.now() - started) }));
});

test("overload refuses requests before generation and accepts new work after recovery", { timeout: 45_000 }, async (t) => {
  const started = new Set();
  let open;
  const held = new Promise((resolve) => { open = resolve; });
  let activeLimitReached;
  const firstFourStarted = new Promise((resolve) => { activeLimitReached = resolve; });
  const { server, post } = await setup(t, {
    ASTROFRIEND_STANDALONE_MAX_ACTIVE: "4",
    ASTROFRIEND_STANDALONE_MAX_QUEUED: "12",
  }, async ({ user_id }) => {
    assert.ok(!started.has(user_id));
    started.add(user_id);
    if (started.size === 4) activeLimitReached();
    await held;
    return { reply: user_id };
  }, 32);
  let arrived = 0;
  let saturated;
  const allArrived = new Promise((resolve) => { saturated = resolve; });
  server.prependListener("request", () => { if (++arrived === 1000) saturated(); });
  const batch = Promise.all(Array.from({ length: 1000 }, (_, index) => inProcessPost(server, index)));
  try {
    await Promise.all([allArrived, firstFourStarted]);
    assert.equal(started.size, 4);
  } finally {
    open();
  }
  const responses = await batch;
  let accepted = 0;
  let busy = 0;
  for (const [index, { status, retryAfter, body }] of responses.entries()) {
    if (status === 503) {
      assert.equal(retryAfter, "2");
      assert.deepEqual(body, { error: "reading_busy" });
      assert.ok(!started.has(payload(index).user_id));
      busy++;
    } else {
      assert.equal(status, 200);
      assert.equal(body.reply, payload(index).user_id);
      accepted++;
    }
  }
  assert.equal(accepted, 16);
  assert.equal(busy, 984);
  assert.equal((await post(1001)).status, 200);
  t.diagnostic(JSON.stringify({ requests: responses.length, accepted, busy, recovered: true }));
});

test("invalid standalone admission settings do not start a server", () => {
  for (const settings of [
    { ASTROFRIEND_STANDALONE_MAX_ACTIVE: "0" },
    { ASTROFRIEND_STANDALONE_MAX_QUEUED: "1000000" },
    { ASTROFRIEND_STANDALONE_QUEUE_TIMEOUT_MS: "0" },
  ]) assert.throws(() => createStandaloneReplyServer({ env: { ...env, ...settings } }), /Invalid standalone admission/);
});
