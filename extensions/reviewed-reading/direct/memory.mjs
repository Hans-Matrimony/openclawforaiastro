import { uniqueMemory } from "./compact-prompt.mjs";
import { directReleaseEnabled } from "./release.mjs";

export function createMemory(userId, { env = process.env, fetchImpl = fetch, signal, surface } = {}) {
  const url = new URL(env.MEM0_URL);
  const release =
    env.ASTROFRIEND_DIRECT_MODE !== undefined || env.ASTROFRIEND_DIRECT_ENVIRONMENT !== undefined;
  if (release && !directReleaseEnabled(env, userId)) {
    throw new Error("Caller outside direct-answer pilot");
  }
  const expectedHost = release
    ? env.ASTROFRIEND_DIRECT_MEM0_HOST
    : env.VEDASTRO_DIRECT_MEM0_DEV_HOST;
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !expectedHost ||
    url.hostname !== expectedHost ||
    (release && env.ASTROFRIEND_DIRECT_ENVIRONMENT === "production" && url.protocol !== "https:")
  ) {
    throw new Error("Verified memory target required");
  }
  const headers = { "Content-Type": "application/json" };
  if (env.MEM0_API_KEY) {
    headers.Authorization = "Token " + env.MEM0_API_KEY;
  }
  let cached;
  let pending;
  let revision = 0;
  async function request(route, body, timeout = 15000) {
    const response = await fetchImpl(new URL(route, url), {
      method: body ? "POST" : "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)].filter(Boolean)),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      throw new Error("Memory unavailable");
    }
    const text = await response.text();
    if (Buffer.byteLength(text) > 65536) {
      throw new Error("Memory response too large");
    }
    const result = JSON.parse(text);
    if (result?.success === false) {
      throw new Error("Memory unavailable");
    }
    return result;
  }
  return {
    async read(query = "") {
      if (cached) {
        return cached;
      }
      if (pending) {
        return pending;
      }
      const version = revision;
      const read = (async () => {
        const body = await request("/memory/" + encodeURIComponent(userId) + "?limit=50");
        const rows = Array.isArray(body) ? body : (body.memories ?? body.results);
        if (!Array.isArray(rows)) {
          throw new Error("Invalid memory response");
        }
        const selected = rows.slice(0, 50);
        // Only a full window can hide older facts. Bound semantic search and
        // keep the ordinary account snapshot if the search service is down.
        if (surface === "whatsapp" && selected.length === 50 && query) {
          try {
            const match = await request("/memory/search", { user_id: userId, query, limit: 8 }, 1800);
            const hits = match.results ?? match.memories;
            if (Array.isArray(hits)) selected.unshift(...hits.slice(0, 8));
          } catch {
            signal?.throwIfAborted();
          }
        }
        const facts = uniqueMemory(
          selected
            .filter((row) => !row?.user_id || row.user_id === userId)
            .map((row) => {
              const text = typeof row === "string" ? row : (row?.memory ?? row?.content ?? row?.text);
              // Mem0 may paraphrase the fact. Preserve its original scope and timestamp.
              const note = row?.metadata?.wa_note ?? text;
              if (typeof note === "string" && note.startsWith("[wa:")) {
                return surface === "whatsapp" ? note : null;
              }
              return text;
            }),
        ).map((text) => text.slice(0, 2000));
        // A read started before a write must never repopulate the newer cache.
        if (revision === version) {
          cached = facts;
        }
        return facts;
      })();
      pending = read;
      try {
        return await read;
      } finally {
        if (pending === read) {
          pending = undefined;
        }
      }
    },
    async write(content, { automatic = false } = {}) {
      if (typeof content !== "string" || !content.trim() || content.length > 12000) {
        throw new Error("Invalid memory content");
      }
      revision++;
      cached = undefined;
      pending = undefined;
      try {
        const receipt = await request("/memory/add", {
          user_id: userId,
          content,
          metadata: {
            source: "vedastro_direct",
            environment: release ? env.ASTROFRIEND_DIRECT_ENVIRONMENT : "development",
            ...(surface === "whatsapp" && content.startsWith("[wa:") ? { wa_note: content } : {}),
          },
        }, automatic ? 4000 : 15000);
        // Some older add responses return just the stored memory's ID.
        const legacyId = receipt?.success === undefined && (receipt?.id || receipt?.memory_id);
        if (receipt?.success !== true && !legacyId) {
          throw new Error("Memory unavailable");
        }
      } finally {
        revision++;
        cached = undefined;
        pending = undefined;
      }
      return { saved: true };
    },
  };
}
