import { acquireReadingSlot } from "./reading-admission.mjs";

const MAX_BODY = 196608;
export function createReadingHandler(
  calculate,
  {
    validate,
    maxBody = MAX_BODY,
    concurrency = { active: 0 },
    maxActive = 2,
    maxQueued = 0,
    queueTimeoutMs = 20_000,
    retryAfterSeconds,
    failureStatus = 422,
    failureCode = "birth_details_unresolved",
    failureCategory,
  } = {},
) {
  return async (req, res) => {
    const send = (status, body) => {
      if (res.destroyed || res.writableEnded) {
        return;
      }
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      send(405, { error: "method_not_allowed" });
      return;
    }
    const controller = new AbortController();
    const disconnected = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    req.on?.("aborted", disconnected);
    res.on?.("close", disconnected);
    let release;
    let timer;
    try {
      release = await acquireReadingSlot(concurrency, {
        signal: controller.signal,
        maxActive,
        maxQueued,
        waitMs: queueTimeoutMs,
      });
      if (!release) {
        if (retryAfterSeconds !== undefined && !res.destroyed && !res.writableEnded) {
          res.setHeader("Retry-After", String(retryAfterSeconds));
        }
        send(503, { error: "reading_busy" });
        return;
      }
      controller.signal.throwIfAborted();
      timer = setTimeout(() => {
        send(408, { error: "request_timeout" });
        controller.abort();
        req.destroy();
      }, 10_000);
      timer.unref();
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += Buffer.byteLength(chunk);
        if (size > maxBody) {
          send(413, { error: "request_too_large" });
          return;
        }
        chunks.push(Buffer.from(chunk));
      }
      clearTimeout(timer);
      let value;
      const header = req.headers?.["x-astro-reading-contract"];
      const contractVersion = header === "2" ? 2 : 1;
      try {
        if (header !== undefined && !["1", "2"].includes(header)) {
          throw new Error("Unsupported reading contract");
        }
        value = validate(JSON.parse(Buffer.concat(chunks).toString("utf8")), contractVersion);
      } catch {
        send(400, { error: "invalid_reading_request" });
        return;
      }
      try {
        controller.signal.throwIfAborted();
        send(200, await calculate(value, { signal: controller.signal }, contractVersion));
      } catch (error) {
        // Never expose child output, birth details or filesystem information.
        send(failureStatus, {
          error: failureCode,
          ...(failureCategory ? { category: failureCategory(error) } : {}),
        });
      }
    } catch {
      send(400, { error: "invalid_reading_request" });
    } finally {
      clearTimeout(timer);
      req.off?.("aborted", disconnected);
      res.off?.("close", disconnected);
      release?.();
    }
  };
}
