import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, copyFile, cp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { createReadingHandler } from "../extensions/reviewed-reading/direct-http.mjs";

void test("Docker's declared standalone reading files include their HTTP admission dependencies", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "reading-package-"));
  assert.equal(dirname(directory), tmpdir());
  assert.ok(basename(directory).startsWith("reading-package-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dockerfile = await readFile(new URL("../Dockerfile", import.meta.url), "utf8");
  for (const line of dockerfile.split(/\r?\n/u)) {
    const parts = line.trim().split(/\s+/u);
    if (parts[0] !== "COPY" || parts.at(-1) !== "/app/extensions/reviewed-reading/") {
      continue;
    }
    for (const source of parts.slice(1, -1)) {
      if (source === "extensions/reviewed-reading/") {
        await cp(new URL("../" + source, import.meta.url), directory, {
          recursive: true,
          filter: (path) => !path.split(/[\\/]/u).includes("node_modules"),
        });
        continue;
      }
      await copyFile(new URL("../" + source, import.meta.url), join(directory, basename(source)));
    }
  }
  const packaged = await import(pathToFileURL(join(directory, "direct-http.mjs")).href);
  assert.equal(typeof packaged.createReadingHandler, "function");
});
import { acquireReadingSlot } from "../extensions/reviewed-reading/reading-admission.mjs";

void test("admission transfers two slots in FIFO order and bounds excess waiting", async () => {
  const state = { active: 0 };
  const options = { maxQueued: 3 };
  const one = await acquireReadingSlot(state, options);
  const two = await acquireReadingSlot(state, options);
  const order = [];
  const queued = [0, 1, 2].map((id) =>
    acquireReadingSlot(state, options).then((release) => {
      order.push(id);
      assert.equal(state.active, 2);
      return release;
    }),
  );
  assert.equal(await acquireReadingSlot(state, options), null);
  one();
  const three = await queued[0];
  one(); // An old owner cannot release its replacement's slot.
  assert.equal(state.active, 2);
  two();
  const four = await queued[1];
  three();
  const five = await queued[2];
  four();
  five();
  assert.deepEqual(order, [0, 1, 2]);
  assert.equal(state.active, 0);
});

void test("cancelled and expired waiters never generate or consume a released slot", async () => {
  const state = { active: 0 };
  const one = await acquireReadingSlot(state);
  const two = await acquireReadingSlot(state);
  const controller = new AbortController();
  const aborted = acquireReadingSlot(state, { signal: controller.signal, maxQueued: 3 });
  controller.abort();
  assert.equal(await aborted, null);
  const expired = acquireReadingSlot(state, { maxQueued: 3, waitMs: 5 });
  // Keep the unit-test event loop alive; production HTTP sockets do this.
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(await expired, null);
  const remaining = acquireReadingSlot(state, { maxQueued: 3 });
  one();
  const release = await remaining;
  two();
  release();
  assert.equal(state.active, 0);
});

void test("real HTTP burst queues requests without cross-user replies or extra generations", async () => {
  const state = { active: 0 };
  let running = 0;
  let peak = 0;
  const generated = [];
  const handler = createReadingHandler(
    async (input) => {
      generated.push(input.user);
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return { reply: input.user };
    },
    { concurrency: state, maxQueued: 16, validate: (input) => input },
  );
  const server = createServer(handler).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const url = `http://127.0.0.1:${server.address().port}`;
    for (const size of [1, 2, 4, 8, 16]) {
      const results = await Promise.all(
        Array.from({ length: size }, async (_, id) => {
          const user = `burst ${size} person ${id}`;
          const response = await fetch(url, { method: "POST", body: JSON.stringify({ user }) });
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), { reply: user });
        }),
      );
      assert.equal(results.length, size);
      assert.equal(state.active, 0);
    }
    assert.equal(generated.length, 31);
    assert.equal(new Set(generated).size, 31);
    assert.equal(peak, 2);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
