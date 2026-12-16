import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createDirectHandler,
  directEnabled,
} from "../extensions/reviewed-reading/direct-route.mjs";

const digest = (value) => createHash("sha256").update(value).digest();

function admissionSetting(env, name, defaultValue, min, max) {
  const raw = env[`ASTROFRIEND_STANDALONE_${name}`];
  if (raw === undefined) return defaultValue;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Invalid standalone admission setting: ${name}`);
  }
  return value;
}

export function createStandaloneReplyServer({ env = process.env, calculate } = {}) {
  const token = env.ASTROFRIEND_STANDALONE_REPLY_TOKEN;
  if (
    !token?.trim() ||
    !directEnabled(env) ||
    env.ASTROFRIEND_DIRECT_ENVIRONMENT === "production" ||
    env.VEDASTRO_DIRECT_ENVIRONMENT === "production"
  ) {
    throw new Error("Standalone replies require an enabled dev route and an access token");
  }

  const expectedAuthorization = digest(`Bearer ${token}`);
  const maxActive = admissionSetting(env, "MAX_ACTIVE", 2, 1, 64);
  const maxQueued = admissionSetting(env, "MAX_QUEUED", 16, 0, 4096);
  const queueTimeoutMs = admissionSetting(env, "QUEUE_TIMEOUT_MS", 20_000, 1, 60_000);
  const direct = createDirectHandler(calculate, {
    env, maxActive, maxQueued, queueTimeoutMs, retryAfterSeconds: 2,
  });
  return createServer((req, res) => {
    if (req.url === "/health" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: true, transport: "standalone" }));
      return;
    }
    if (req.url !== "/astrofriend/direct-answer") {
      res.writeHead(404).end();
      return;
    }
    if (!timingSafeEqual(expectedAuthorization, digest(req.headers.authorization ?? ""))) {
      res.writeHead(401, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    return direct(req, res);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.ASTROFRIEND_STANDALONE_REPLY_PORT ?? "8790");
  createStandaloneReplyServer().listen(
    port,
    process.env.ASTROFRIEND_STANDALONE_REPLY_HOST ?? "127.0.0.1",
  );
}
