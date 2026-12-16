import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createDirectHandler,
  directEnabled,
} from "../extensions/reviewed-reading/direct-route.mjs";

const digest = (value) => createHash("sha256").update(value).digest();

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
  const direct = createDirectHandler(calculate, { env });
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
